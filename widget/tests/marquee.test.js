const test = require('node:test');
const assert = require('node:assert/strict');
const { marqueeParams, marqueeKeyframes, createMarquee } = require('../src/renderer/marquee');

test('marqueeParams computes distance, duration and pause fraction', () => {
  assert.deepEqual(marqueeParams(500, 200), {
    distance: 548,
    durationMs: 15700,
    pauseFraction: 2000 / 15700,
    gapPx: 48,
  });
});

test('marqueeParams returns null when text fits or input is unusable', () => {
  for (const [t, b] of [[200, 200], [150, 200], [500, 0], [NaN, 200], [0, 200]]) {
    assert.equal(marqueeParams(t, b), null, `${t},${b}`);
  }
});

test('marqueeKeyframes holds at start then scrolls by the distance', () => {
  const p = marqueeParams(500, 200);
  const k = marqueeKeyframes(p);
  assert.equal(k.length, 3);
  assert.deepEqual(k[0], { transform: 'translateX(0px)', offset: 0 });
  assert.deepEqual(k[1], { transform: 'translateX(0px)', offset: p.pauseFraction });
  assert.deepEqual(k[2], { transform: 'translateX(-548px)', offset: 1 });
});

function fakes(textWidth, boxWidth) {
  const anims = [];
  const trackEl = {
    _text: '',
    get textContent() { return this._text; },
    set textContent(v) { this._text = v; },
    get scrollWidth() { return this._text === '' ? 0 : this._text.includes('  ') ? textWidth * 2 + 48 : textWidth; },
    animate(keyframes, opts) {
      const a = { keyframes, opts, cancelled: false, paused: false, cancel() { this.cancelled = true; }, pause() { this.paused = true; }, play() { this.paused = false; } };
      anims.push(a);
      return a;
    },
  };
  const boxEl = { clientWidth: boxWidth };
  return { trackEl, boxEl, anims };
}

test('createMarquee leaves fitting text alone', () => {
  const { trackEl, boxEl, anims } = fakes(100, 200);
  const m = createMarquee({ boxEl, trackEl, gapText: '  ' });
  m.setText('Short');
  assert.equal(trackEl.textContent, 'Short');
  assert.equal(anims.length, 0);
});

test('createMarquee animates overflowing text with the text duplicated around the gap', () => {
  const { trackEl, boxEl, anims } = fakes(500, 200);
  const m = createMarquee({ boxEl, trackEl, gapText: '  ' });
  m.setText('Long long');
  assert.equal(anims.length, 1);
  assert.equal(anims[0].opts.iterations, Infinity);
  assert.equal(anims[0].opts.duration, 15700);
  assert.equal(trackEl.textContent, 'Long long  Long long');
});

test('createMarquee cancels the previous animation on new text', () => {
  const { trackEl, boxEl, anims } = fakes(500, 200);
  const m = createMarquee({ boxEl, trackEl, gapText: '  ' });
  m.setText('One');
  m.setText('Two');
  assert.equal(anims.length, 2);
  assert.equal(anims[0].cancelled, true);
  assert.equal(anims[1].cancelled, false);
});

test('createMarquee empty text cancels and clears', () => {
  const { trackEl, boxEl, anims } = fakes(500, 200);
  const m = createMarquee({ boxEl, trackEl, gapText: '  ' });
  m.setText('One');
  m.setText('');
  assert.equal(anims[0].cancelled, true);
  assert.equal(trackEl.textContent, '');
});

test('createMarquee same text does not restart a running animation', () => {
  const { trackEl, boxEl, anims } = fakes(500, 200);
  const m = createMarquee({ boxEl, trackEl, gapText: '  ' });
  m.setText('One');
  m.setText('One');
  assert.equal(anims.length, 1);
  assert.equal(anims[0].cancelled, false);
});

test('createMarquee remeasure re-lays out the current text (e.g. after web fonts load)', () => {
  let width = 100;
  const anims = [];
  const trackEl = {
    _text: '',
    get textContent() { return this._text; },
    set textContent(v) { this._text = v; },
    get scrollWidth() { return this._text.includes(' ') ? width * 2 + 48 : width; },
    animate(k, o) { const a = { o, cancelled: false, cancel() { this.cancelled = true; } }; anims.push(a); return a; },
  };
  const m = createMarquee({ boxEl: { clientWidth: 200 }, trackEl, gapText: ' ' });
  m.setText('Song');
  assert.equal(anims.length, 0);
  width = 500; // Inter loaded, text is now wider than the box
  m.remeasure();
  assert.equal(anims.length, 1);
  width = 100; // and narrower again: animation stops, plain text restored
  m.remeasure();
  assert.equal(anims[0].cancelled, true);
  assert.equal(trackEl.textContent, 'Song');
});

test('createMarquee setPaused stops the scrolling and resumes it, also for text set while paused', () => {
  const { trackEl, boxEl, anims } = fakes(500, 200);
  const m = createMarquee({ boxEl, trackEl, gapText: '  ' });
  m.setText('One');
  m.setPaused(true);
  assert.equal(anims[0].paused, true);
  m.setPaused(false);
  assert.equal(anims[0].paused, false);
  m.setPaused(true);
  m.setText('Two');
  assert.equal(anims[1].paused, true, 'a new text keeps the paused state');
});
