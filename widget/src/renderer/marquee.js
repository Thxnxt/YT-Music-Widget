(function () {
  function marqueeParams(textWidth, boxWidth, opts) {
    const { gapPx = 48, pxPerSec = 40, pauseMs = 2000 } = opts || {};
    if (![textWidth, boxWidth].every(Number.isFinite) || textWidth <= 0 || boxWidth <= 0) return null;
    if (textWidth <= boxWidth) return null;
    const distance = textWidth + gapPx;
    const scrollMs = (distance / pxPerSec) * 1000;
    const durationMs = scrollMs + pauseMs;
    return { distance, durationMs, pauseFraction: pauseMs / durationMs, gapPx };
  }

  function marqueeKeyframes(p) {
    return [
      { transform: 'translateX(0px)', offset: 0 },
      { transform: 'translateX(0px)', offset: p.pauseFraction },
      { transform: `translateX(-${p.distance}px)`, offset: 1 },
    ];
  }

  // boxEl clips; trackEl is the inline-block no-wrap span inside it.
  function createMarquee({ boxEl, trackEl, gapText = ' '.repeat(10) }) {
    let anim = null;
    let current = null;
    let paused = false;

    function stop() {
      if (anim) anim.cancel();
      anim = null;
    }

    function layout(text) {
      stop();
      trackEl.textContent = text;
      if (!text) return;
      const textWidth = trackEl.scrollWidth;
      const boxWidth = boxEl.clientWidth;
      if (!marqueeParams(textWidth, boxWidth)) return;
      trackEl.textContent = text + gapText + text;
      const gapPx = trackEl.scrollWidth - 2 * textWidth;
      const p = marqueeParams(textWidth, boxWidth, { gapPx: gapPx > 0 ? gapPx : undefined });
      anim = trackEl.animate(marqueeKeyframes(p), { duration: p.durationMs, iterations: Infinity });
      if (paused) anim.pause();
    }

    function setText(text) {
      if (text === current) return;
      current = text;
      layout(text);
    }

    // A paused card has nothing to scroll for; stopping the animation lets the GPU rest.
    function setPaused(on) {
      paused = Boolean(on);
      if (anim) paused ? anim.pause() : anim.play();
    }

    // Re-measure the current text, e.g. once the web fonts have loaded and widths changed.
    function remeasure() {
      if (current) layout(current);
    }

    return { setText, setPaused, remeasure };
  }

  const api = { marqueeParams, marqueeKeyframes, createMarquee };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.Marquee = api;
})();
