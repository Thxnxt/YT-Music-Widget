const test = require('node:test');
const assert = require('node:assert/strict');
const { validateMessage } = require('../src/main/protocol');

const T = 't';
const track = (over = {}) => ({
  type: 'track',
  token: T,
  title: ' Love Me ',
  artist: 'JMSN',
  cover: 'https://lh3.googleusercontent.com/a=w512',
  position: 12,
  duration: 273,
  playing: true,
  ...over,
});
const v = (obj, token = T) => validateMessage(typeof obj === 'string' ? obj : JSON.stringify(obj), token);

test('valid track is normalized and token removed', () => {
  assert.deepEqual(v(track()), {
    type: 'track',
    title: 'Love Me',
    artist: 'JMSN',
    cover: 'https://lh3.googleusercontent.com/a=w512',
    position: 12,
    duration: 273,
    playing: true,
  });
});

test('clear and ping with the right token are accepted', () => {
  assert.deepEqual(v({ type: 'clear', token: T }), { type: 'clear' });
  assert.deepEqual(v({ type: 'ping', token: T }), { type: 'ping' });
});

test('wrong token is rejected', () => {
  assert.equal(v(track({ token: 'x' })), null);
});

test('missing token is rejected', () => {
  const m = track();
  delete m.token;
  assert.equal(v(m), null);
});

test('non-JSON, JSON array and unknown type are rejected', () => {
  assert.equal(v('not json {'), null);
  assert.equal(v('[1,2,3]'), null);
  assert.equal(v({ type: 'explode', token: T }), null);
});

test('raw message over 4096 bytes is rejected', () => {
  assert.equal(v(track({ title: 'a'.repeat(5000) })), null);
});

test('empty or whitespace-only title is rejected', () => {
  assert.equal(v(track({ title: '' })), null);
  assert.equal(v(track({ title: '   ' })), null);
});

test('400-character title is truncated to 300', () => {
  const out = v(track({ title: 'a'.repeat(400) }));
  assert.equal(out.title.length, 300);
});

test('artist may be empty', () => {
  assert.equal(v(track({ artist: '' })).artist, '');
});

test('non-https or oversized cover becomes empty but track is kept', () => {
  assert.equal(v(track({ cover: 'http://x/a' })).cover, '');
  assert.equal(v(track({ cover: 'javascript:alert(1)' })).cover, '');
  assert.equal(v(track({ cover: 'https://x/' + 'a'.repeat(3000) })).cover, '');
});

test('negative position becomes 0', () => {
  assert.equal(v(track({ position: -5 })).position, 0);
});

test('null, string or negative position/duration become 0', () => {
  for (const bad of [null, 'abc', -1]) {
    const out = v(track({ position: bad, duration: bad }));
    assert.equal(out.position, 0);
    assert.equal(out.duration, 0);
  }
});

test('duration 0 is kept as 0', () => {
  assert.equal(v(track({ duration: 0 })).duration, 0);
});

test('playing that is not a boolean is rejected', () => {
  assert.equal(v(track({ playing: 'yes' })), null);
  assert.equal(v(track({ playing: undefined })), null);
});

test('position is clamped to duration when duration is known', () => {
  assert.equal(v(track({ duration: 200, position: 250 })).position, 200);
  assert.equal(v(track({ duration: 0, position: 250 })).position, 250);
});

test('track videoId is kept only when it is a valid 11-character id', () => {
  const base = { type: 'track', token: 't', title: 'A', playing: true };
  assert.equal(validateMessage(JSON.stringify({ ...base, videoId: 'dQw4w9WgXcQ' }), 't').videoId, 'dQw4w9WgXcQ');
  for (const bad of ['short', 'https://evil.example/x', 'a'.repeat(12), 5, null, '']) {
    assert.equal('videoId' in validateMessage(JSON.stringify({ ...base, videoId: bad }), 't'), false);
  }
  assert.equal('videoId' in validateMessage(JSON.stringify(base), 't'), false);
});
