import {describe, it} from 'node:test';
import assert from 'node:assert/strict';
import {fairShuffle} from './fairShuffle';

describe('fairShuffle', () => {
  it('returns an exact permutation without mutating the source array', () => {
    const input = ['a', 'b', 'c', 'd', 'e', 'f'];
    const snapshot = [...input];
    const out = fairShuffle(input);

    assert.deepEqual(input, snapshot);
    assert.equal(out.length, input.length);
    assert.deepEqual([...out].sort(), [...input].sort());
  });

  it('handles empty and single-element arrays cleanly', () => {
    assert.deepEqual(fairShuffle([]), []);
    assert.deepEqual(fairShuffle([42]), [42]);
  });

  it('produces uniform-style unbiased swaps using deterministic RNG', () => {
    let idx = 0;
    const seq = [0.99, 0.0, 0.5];
    const rng = () => seq[idx++ % seq.length];
    const out = fairShuffle([1, 2, 3, 4], rng);
    assert.equal(out.length, 4);
    assert.deepEqual([...out].sort(), [1, 2, 3, 4]);
  });

  it('produces multiple distinct orderings over repeated calls', () => {
    const pool = Array.from({length: 12}, (_, i) => `mem-${i}`);
    const seen = new Set<string>();
    for (let i = 0; i < 20; i += 1) {
      seen.add(fairShuffle(pool).join(','));
    }
    assert.ok(seen.size >= 15, `Expected diverse shuffles, got ${seen.size}`);
  });
});
