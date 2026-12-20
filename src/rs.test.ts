import { describe, expect, it } from 'vitest';

import { reedSolomon } from './rs.js';

/** A steady sequence of numbers in [0, 1). */
const rng = (seed: number) => () => {
  seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
  return seed / 4294967296;
};

describe('Reed-Solomon erasures', () => {
  it('fixes e errors and f erasures whenever 2e + f ≤ n - k', () => {
    const r = rng(7);
    for (let K = 1; K <= 14; K++) {
      const rs = reedSolomon(K);
      const ns = 15 - K;
      for (let f = 0; f <= ns; f++) {
        const e = Math.floor((ns - f) / 2);
        const data = Array.from({ length: K }, () => Math.floor(r() * 16));
        const word = rs.enc(data);
        const order = Array.from({ length: 15 }, (_, i) => i).sort(() => r() - 0.5);
        const erased = order.slice(0, f);
        for (const p of erased) word[p] ^= 1 + Math.floor(r() * 15);
        for (const p of order.slice(f, f + e)) word[p] ^= 1 + Math.floor(r() * 15);
        expect(rs.dec(word, 15, erased)).toEqual({ data, err: e + f });
      }
    }
  });

  it('counts only the erased digits that were really wrong', () => {
    const rs = reedSolomon(5);
    const word = rs.enc([1, 2, 3, 4, 5]);
    word[3] ^= 6;
    expect(rs.dec(word, 0, [3, 7, 11])).toEqual({ data: [1, 2, 3, 4, 5], err: 1 });
  });

  it('erasures stretch a word past what it fixes blind', () => {
    const rs = reedSolomon(5);
    const word = rs.enc([9, 0, 9, 0, 9]);
    for (const p of [0, 2, 4, 6, 8, 10]) word[p] ^= 5;
    expect(rs.dec(word, 5)).toBeNull();
    expect(rs.dec(word, 0, [0, 2, 4, 6, 8, 10])).toEqual({ data: [9, 0, 9, 0, 9], err: 6 });
    // Too many errors for what's left after the erasures.
    expect(rs.dec(word, 5, [0])).toBeNull();
  });

  it('keeps maxErr for the errors it finds itself', () => {
    const rs = reedSolomon(5);
    const word = rs.enc([1, 1, 2, 3, 5]);
    word[1] ^= 1;
    word[5] ^= 2;
    word[9] ^= 3;
    expect(rs.dec(word, 1, [9])).toBeNull();
    expect(rs.dec(word, 2, [9])).toEqual({ data: [1, 1, 2, 3, 5], err: 3 });
  });
});
