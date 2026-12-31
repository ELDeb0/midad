/**
 * Unbiased Fisher-Yates shuffle using crypto.getRandomValues (safe Math.random fallback).
 * Never mutates the input array; guarantees every element appears exactly once.
 */
function nextRandomUnit(): number {
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
    const buf = new Uint32Array(1);
    globalThis.crypto.getRandomValues(buf);
    return buf[0] / 0x1_0000_0000;
  }
  return Math.random();
}

export function fairShuffle<T>(items: readonly T[], rng: () => number = nextRandomUnit): T[] {
  const result = items.slice();
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = result[i];
    result[i] = result[j];
    result[j] = tmp;
  }
  return result;
}
