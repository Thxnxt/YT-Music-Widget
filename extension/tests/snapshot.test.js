const test = require('node:test');
const assert = require('node:assert/strict');
const { buildSnapshot, needsSend } = require('../lib/snapshot');

const session = (over = {}) => ({
  metadata: {
    title: 'Love Me',
    artist: 'JMSN',
    artwork: [
      { src: 'https://x/a=w60', sizes: '60x60' },
      { src: 'https://x/a=w512', sizes: '512x512' },
    ],
  },
  playbackState: 'playing',
  ...over,
});
const video = (over = {}) => ({ currentTime: 12.4, duration: 273.1, paused: false, ...over });

test('buildSnapshot reads metadata, the largest artwork and the video timeline', () => {
  assert.deepEqual(buildSnapshot(session(), video()), {
    title: 'Love Me',
    artist: 'JMSN',
    cover: 'https://x/a=w512',
    position: 12.4,
    duration: 273.1,
    playing: true,
  });
});

test('buildSnapshot reports paused when the video is paused', () => {
  assert.equal(buildSnapshot(session(), video({ paused: true })).playing, false);
});

test('buildSnapshot returns null without metadata or with an empty title', () => {
  assert.equal(buildSnapshot(session({ metadata: null }), video()), null);
  assert.equal(buildSnapshot(session({ metadata: { title: '', artist: 'x', artwork: [] } }), video()), null);
});

test('buildSnapshot without a video uses zero timeline and playbackState', () => {
  const s = buildSnapshot(session(), null);
  assert.equal(s.position, 0);
  assert.equal(s.duration, 0);
  assert.equal(s.playing, true);
  assert.equal(buildSnapshot(session({ playbackState: 'paused' }), null).playing, false);
});

test('buildSnapshot turns Infinity or NaN duration into 0', () => {
  assert.equal(buildSnapshot(session(), video({ duration: Infinity })).duration, 0);
  assert.equal(buildSnapshot(session(), video({ duration: NaN })).duration, 0);
});

test('buildSnapshot turns negative or NaN position into 0', () => {
  assert.equal(buildSnapshot(session(), video({ currentTime: -2 })).position, 0);
  assert.equal(buildSnapshot(session(), video({ currentTime: NaN })).position, 0);
});

test('buildSnapshot gives empty cover when there is no artwork', () => {
  assert.equal(buildSnapshot(session({ metadata: { title: 'T', artist: 'A', artwork: [] } }), video()).cover, '');
});

const snap = (over = {}) => ({
  title: 'Love Me',
  artist: 'JMSN',
  cover: 'https://x/a',
  position: 12,
  duration: 273,
  playing: true,
  ...over,
});

test('needsSend: first snapshot and disappearance are sent', () => {
  assert.equal(needsSend(null, snap(), 0, 100), true);
  assert.equal(needsSend(snap(), null, 0, 100), true);
  assert.equal(needsSend(null, null, 0, 100), false);
});

test('needsSend: same snapshot at the expected position is not re-sent', () => {
  assert.equal(needsSend(snap(), snap({ position: 14 }), 0, 2000), false);
});

test('needsSend: any changed field is sent', () => {
  for (const change of [{ title: 'x' }, { artist: 'x' }, { cover: 'x' }, { playing: false }, { duration: 100 }]) {
    assert.equal(needsSend(snap(), snap({ position: 14, ...change }), 0, 2000), true, JSON.stringify(change));
  }
});

test('needsSend: a seek (position off by more than 1.5 s) is sent', () => {
  assert.equal(needsSend(snap(), snap({ position: 60 }), 0, 2000), true);
});

test('needsSend: paused snapshot with the same position is not re-sent', () => {
  assert.equal(needsSend(snap({ playing: false }), snap({ playing: false }), 0, 5000), false);
});

test('needsSend: a resync is sent after 10 seconds', () => {
  assert.equal(needsSend(snap(), snap({ position: 22 }), 0, 10000), true);
});

// --- final-review fixes: frames from the extension must always fit the widget's 4096-byte limit ---
const { validateMessage } = require('../../widget/src/main/protocol');

test('buildSnapshot caps title and artist at 200 code points without splitting emoji', () => {
  const out = buildSnapshot(session({ metadata: { title: '😀'.repeat(500), artist: 'a'.repeat(5000), artwork: [] } }), video());
  assert.equal(out.title, '😀'.repeat(200));
  assert.equal(out.artist, 'a'.repeat(200));
});

test('buildSnapshot drops a cover URL longer than 1024 characters', () => {
  const art = [{ src: 'https://x/' + 'a'.repeat(2000), sizes: '512x512' }];
  assert.equal(buildSnapshot(session({ metadata: { title: 'T', artist: 'A', artwork: art } }), video()).cover, '');
});

test('worst-case snapshots still pass the widget validator (frame under 4096 bytes)', () => {
  const token = 'a'.repeat(32);
  const worst = [
    { title: '😀'.repeat(500), artist: '😀'.repeat(500) },
    { title: '\u0001'.repeat(500), artist: '\u0001'.repeat(500) },
    { title: '漢'.repeat(500), artist: 'ไ'.repeat(500) },
  ];
  for (const w of worst) {
    const art = [{ src: 'https://x/' + 'a'.repeat(1010), sizes: '512x512' }];
    const snap = buildSnapshot(session({ metadata: { ...w, artwork: art } }), video());
    const frame = JSON.stringify({ type: 'track', token, ...snap });
    assert.ok(Buffer.byteLength(frame) < 4096, `frame is ${Buffer.byteLength(frame)} bytes`);
    assert.notEqual(validateMessage(frame, token), null);
  }
});

const { titleChangeSettled } = require('../lib/snapshot');

test('titleChangeSettled: new title at a stale late position is held, then released', () => {
  const a = { title: 'A', position: 100 };
  const b = { title: 'B', position: 199 };
  assert.equal(titleChangeSettled(a, b, 0), false);
  assert.equal(titleChangeSettled(a, b, 2000), true);
});

test('titleChangeSettled: new title near the start, no previous, or same title is sent at once', () => {
  const a = { title: 'A', position: 100 };
  assert.equal(titleChangeSettled(a, { title: 'B', position: 0.4 }, 0), true);
  assert.equal(titleChangeSettled(null, { title: 'B', position: 199 }, 0), true);
  assert.equal(titleChangeSettled(a, { title: 'A', position: 199 }, 0), true);
});

const { pickVideo } = require('../lib/snapshot');

const vid = (o) => ({ paused: true, ended: false, readyState: 0, duration: NaN, ...o });

test('pickVideo: none gives null', () => {
  assert.equal(pickVideo([], null), null);
});

test('pickVideo: the element that last reported activity wins over a stale first one', () => {
  const stale = vid({ readyState: 4, duration: 672 });
  const live = vid({ readyState: 4, duration: 280 });
  assert.equal(pickVideo([stale, live], live), live);
});

test('pickVideo: a lastActive element that left the page is ignored', () => {
  const gone = vid({});
  const live = vid({ paused: false, readyState: 4, duration: 280 });
  assert.equal(pickVideo([live], gone), live);
});

test('pickVideo: without history prefers a playing element, then one with loaded metadata, then the first', () => {
  const idle = vid({});
  const loaded = vid({ readyState: 1, duration: 100 });
  const playing = vid({ paused: false, readyState: 4, duration: 200 });
  assert.equal(pickVideo([idle, loaded, playing], null), playing);
  assert.equal(pickVideo([idle, loaded], null), loaded);
  assert.equal(pickVideo([idle], null), idle);
});

// --- the <video> clock runs across songs; the song's own time comes from the player bar ---
const { parseTimeInfo, timelineFromDom } = require('../lib/snapshot');

test('parseTimeInfo reads "m:ss / m:ss" with stray whitespace and hours', () => {
  assert.deepEqual(parseTimeInfo('0:45 / 4:40'), { position: 45, duration: 280 });
  assert.deepEqual(parseTimeInfo('\n   1:02:03  /  1:30:00 \n'), { position: 3723, duration: 5400 });
});

test('parseTimeInfo rejects anything else', () => {
  for (const t of ['', null, undefined, '0:45', 'abc / def', '0:45 / 0:00', '1:75 / 4:40']) {
    assert.equal(parseTimeInfo(t), null, String(t));
  }
});

test('timelineFromDom prefers the time text, falls back to the slider, else null', () => {
  assert.deepEqual(timelineFromDom({ timeInfoText: '0:45 / 4:40', sliderValue: 99, sliderMax: 999 }), { position: 45, duration: 280 });
  assert.deepEqual(timelineFromDom({ timeInfoText: '', sliderValue: 45, sliderMax: 280 }), { position: 45, duration: 280 });
  assert.equal(timelineFromDom({ timeInfoText: '', sliderValue: NaN, sliderMax: 280 }), null);
  assert.equal(timelineFromDom({ timeInfoText: '', sliderValue: 5, sliderMax: 0 }), null);
});

test('buildSnapshot uses the page timeline instead of the video element when given', () => {
  // the video element's clock runs on across gapless tracks (9:37 of 11:12) while the song is at 0:45 of 4:40
  const s = buildSnapshot(session(), video({ currentTime: 577, duration: 672 }), { position: 45, duration: 280 });
  assert.equal(s.position, 45);
  assert.equal(s.duration, 280);
  assert.equal(s.playing, true);
});

test('titleChangeSettled: a new title that still carries the previous song length is held until the length changes (or the wait ends)', () => {
  const a = { title: 'A', position: 100, duration: 200 };
  assert.equal(titleChangeSettled(a, { title: 'B', position: 0.4, duration: 200 }, 0), false, 'stale duration held');
  assert.equal(titleChangeSettled(a, { title: 'B', position: 0.4, duration: 187 }, 0), true, 'new duration released');
  assert.equal(titleChangeSettled(a, { title: 'B', position: 0.4, duration: 200 }, 2000), true, 'same length is legitimate, released after the wait');
});

test('buildSnapshot adds the video id only when valid, and a changed id counts as a new track', () => {
  assert.equal(buildSnapshot(session(), video(), null, 'dQw4w9WgXcQ').videoId, 'dQw4w9WgXcQ');
  assert.equal('videoId' in buildSnapshot(session(), video(), null, 'nope'), false);
  assert.equal('videoId' in buildSnapshot(session(), video(), null, null), false);
  const a = buildSnapshot(session(), video(), null, 'dQw4w9WgXcQ');
  const b = { ...a, videoId: 'abcdefghijk' };
  assert.equal(needsSend(a, b, 0, 1), true);
});
