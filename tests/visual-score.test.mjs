import assert from 'node:assert/strict';
import test from 'node:test';
import { buildVisualScore, visualEventAt, visualPlans } from '../visual-scenes.js';

const poem = rows => rows.map(([textContent, visualAnchor]) => ({
  textContent,
  closest: () => visualAnchor ? { dataset: { visualAnchor } } : null
}));

test('scored poems retain their authored turns and attach the sliver by phrase', () => {
  const score = buildVisualScore(poem([
    ['To pull the metal splinter from my palm', 'splinter'],
    ['I watched his face'],
    ['the iron sliver I thought I’d die from.'],
    ['but hear his voice still, a well', 'well']
  ]), visualPlans.gift);
  assert.deepEqual(score.scenes.map(scene => scene.line), [0, 3]);
  assert.equal(score.events[0].line, 2);
  assert.equal(score.events[0].motif.type, 'metal');
});

test('drafts pick distinct, spaced motifs from whole words and phrases', () => {
  const lines = poem([
    ['In the terrain'], ['flowers and blossoms'], ['petals, petals'], ['a quiet bridge'],
    ['rain over the field'], ['more rain'], ['no one came'], ['night sky again'],
    ['the room empties'], ['a memory lingers']
  ]);
  const score = buildVisualScore(lines);
  assert.deepEqual(score.scenes.map(scene => [scene.line, scene.motifs[0].type]),
    [[1, 'nature'], [4, 'rain'], [7, 'stars'], [9, 'memory']]);
  assert.deepEqual(buildVisualScore(lines), score);
  assert.deepEqual(buildVisualScore(poem([['Terrain over rooftops']])), { scenes: [], events: [] });
});

test('a short catch-up can carry a cue, a large skip stays quiet, and played events do not replay', () => {
  const cue = { line: 4 };
  const played = new Set();
  assert.equal(visualEventAt([cue], 6, 2, played), cue);
  assert.equal(visualEventAt([cue], 9, 2, played), undefined);
  assert.equal(visualEventAt([cue], 5, 9, played), undefined);
  assert.equal(visualEventAt([cue], 4, 9, played), cue);
  played.add(cue);
  assert.equal(visualEventAt([cue], 4, 3, played), undefined);
});
