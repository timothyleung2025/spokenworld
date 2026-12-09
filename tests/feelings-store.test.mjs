import assert from 'node:assert/strict';
import test from 'node:test';
import { createFeelingStore, feelingLifetime, feelingLimit } from '../feelings-store.js';

test('optional initials accept at most three letters and survive a reload', () => {
  const values = new Map();
  const browser = { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) };
  const store = createFeelingStore(() => browser);
  assert.equal(store.submit('happy', 1000).entry.initials, undefined);
  assert.equal(store.submit('happy', 4000, 'ABCD').field, 'initials');
  assert.equal(store.submit('happy', 4000, 'A1').field, 'initials');
  assert.equal(store.submit('happy', 4000, ' ÉJL ').entry.initials, 'ÉJL');
  assert.deepEqual(createFeelingStore(() => browser).read(4000).map(entry => entry.initials), [undefined, 'ÉJL']);
});

test('validates length and whitespace and rate-limits rapid additions', () => {
  const store = createFeelingStore(() => { throw Error('storage unavailable'); });
  assert.ok(store.submit('   ', 1000).error);
  assert.ok(store.submit('x'.repeat(36), 1000).error);
  assert.equal(store.submit('  a deep   breath ', 1000).entry.text, 'a deep breath');
  assert.ok(store.submit('hopeful', 2400).error);
  assert.equal(store.submit('hopeful', 4000).entry.text, 'hopeful');
  assert.equal(store.read(1000 + feelingLifetime).length, 1);
});

test('fresh local stores can read recent entries from the same storage, capped at nine', () => {
  const values = new Map();
  const browser = { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) };
  const store = createFeelingStore(() => browser);
  browser.setItem(store.key, JSON.stringify(Array.from({ length: 12 }, (_, i) => ({
    id: String(i), text: `word ${i}`, createdAt: 30000 + i * 300
  }))));
  const restored = createFeelingStore(() => browser);
  assert.equal(restored.read(36000).length, feelingLimit);
  assert.equal(restored.read(36000).at(-1).text, 'word 11');
  assert.deepEqual(restored.read(33300 + feelingLifetime), []);
});
