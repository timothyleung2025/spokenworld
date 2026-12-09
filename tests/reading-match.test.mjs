import assert from 'node:assert/strict';
import test from 'node:test';
import { indexReadingLines, matchReadingWindow, readingWords } from '../reading-match.js';

const poem = indexReadingLines([
  'The empty station is sleeping',
  'Past the copper lanterns winter waits',
  'Paper boats circle slowly',
  'A dog lies near the road',
  'I have nothing else to say',
  'We walk under the rain',
  'Amber windows cradle silence',
  'Blue herons cross the estuary',
  'Remember the golden hour',
  'A final spark falls quietly',
  'Blue herons cross the estuary',
  'The door closes'
].map(readingWords));

test('nearby match tolerates omitted words, filler noise, and a transcription error', () => {
  const match = matchReadingWindow('uh coper lanterns um winter', poem, 0);
  assert.equal(match.forward.line, 1);
  assert.equal(match.recovery, undefined);
});

test('recovery finds an ordered phrase across two farther lines', () => {
  const match = matchReadingWindow('amber windows silence blue herons cross estuary', poem, 0);
  assert.equal(match.recovery.line, 7);
  assert.ok(match.recovery.margin > 1.65);
  assert.ok(match.recovery.distinct >= 4);
});

test('recent results can give context to a short final fragment', () => {
  const match = matchReadingWindow('cross estuary', poem, 0, -1, -1,
    readingWords('amber windows silence blue herons'));
  assert.equal(match.recovery.line, 7);
  assert.ok(match.recovery.margin > 1.65);
});

test('a repeated phrase alone has no winning margin', () => {
  const match = matchReadingWindow('blue herons cross estuary', poem, 0);
  assert.equal(match.recovery.margin, 0);
});

test('generic fragments and speech before the active line provide no forward evidence', () => {
  for (const [text, index] of [['the the and uh', 0], ['empty station sleeping', 6], ['still', 0]]) {
    const match = matchReadingWindow(text, poem, index);
    assert.equal(match.forward, undefined);
    assert.equal(match.recovery, undefined);
    assert.equal(match.precise, undefined);
  }
});

test('one distinctive exact word can catch up several lines', () => {
  assert.equal(matchReadingWindow('uh cradle', poem, 0).precise.line, 6);
});

test('two ordered exact words can catch up despite missing words and noise', () => {
  const later = matchReadingWindow('uh windows static silence', poem, 0);
  assert.equal(later.precise.line, 6);
  assert.equal(later.precise.exact, 2);
});

test('an exact repeated fragment does not choose an arbitrary occurrence', () => {
  assert.equal(matchReadingWindow('blue herons', poem, 0).precise, undefined);
});

test('a later distinctive fragment can win after earlier speech remains in the result', () => {
  const result = matchReadingWindow('empty station sleeping uh windows static silence', poem, 0);
  assert.equal(result.precise.line, 6);
  const single = matchReadingWindow('empty station sleeping uh cradle', poem, 0);
  assert.equal(single.precise.line, 6);
  assert.equal(single.precise.exact, 1);
});
