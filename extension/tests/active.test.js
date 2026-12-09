const test = require('node:test');
const assert = require('node:assert/strict');
const { pickActive, pickActiveTabId } = require('../lib/active');

const s = (title, playing) => ({ title, artist: 'a', cover: '', position: 0, duration: 100, playing });

test('a playing tab beats a paused one regardless of updatedAt', () => {
  const entries = [
    { tabId: 1, snapshot: s('paused', false), updatedAt: 100 },
    { tabId: 2, snapshot: s('playing', true), updatedAt: 50 },
  ];
  assert.equal(pickActive(entries).title, 'playing');
});

test('among playing tabs the most recently updated wins', () => {
  const entries = [
    { tabId: 1, snapshot: s('old', true), updatedAt: 10 },
    { tabId: 2, snapshot: s('new', true), updatedAt: 20 },
  ];
  assert.equal(pickActive(entries).title, 'new');
});

test('with none playing the most recently updated paused tab wins', () => {
  const entries = [
    { tabId: 1, snapshot: s('older', false), updatedAt: 10 },
    { tabId: 2, snapshot: s('newer', false), updatedAt: 20 },
  ];
  assert.equal(pickActive(entries).title, 'newer');
});

test('no tabs gives null', () => {
  assert.equal(pickActive([]), null);
});

test('pickActiveTabId drives the same tab pickActive reports', () => {
  const entries = [
    { tabId: 1, snapshot: s('paused', false), updatedAt: 100 },
    { tabId: 2, snapshot: s('playing', true), updatedAt: 50 },
  ];
  assert.equal(pickActiveTabId(entries), 2);
  assert.equal(pickActiveTabId([]), null);
});
