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

describe('Reed-Solomon over bytes', () => {
  it('RS(n, k) for any n ≤ 255 fixes errors and erasures within 2e + f ≤ n - k', () => {
    const r = rng(11);
    for (const [n, k] of [[255, 223], [16, 6], [30, 12], [12, 4], [3, 1], [255, 1]]) {
      const rs = reedSolomon(k, { n, symbol: 8 });
      expect(rs.symbol).toBe(8);
      const ns = n - k;
      for (const f of [0, 1, Math.floor(ns / 3), ns - 1, ns]) {
        if (f < 0) continue;
        const e = Math.floor((ns - f) / 2);
        const data = Array.from({ length: k }, () => Math.floor(r() * 256));
        const word = rs.enc(data);
        expect(word).toHaveLength(n);
        const order = Array.from({ length: n }, (_, i) => i).sort(() => r() - 0.5);
        const erased = order.slice(0, f);
        for (const p of erased) word[p] ^= 1 + Math.floor(r() * 255);
        for (const p of order.slice(f, f + e)) word[p] ^= 1 + Math.floor(r() * 255);
        expect(rs.dec(word, n, erased)).toEqual({ data, err: e + f });
      }
    }
  });

  it('shortened four-bit words work too, and bad sizes are refused', () => {
    const rs = reedSolomon(4, { n: 10 });
    const word = rs.enc([1, 2, 3, 4]);
    word[0] ^= 15;
    word[8] ^= 1;
    word[5] ^= 2;
    expect(rs.dec(word, 3)).toEqual({ data: [1, 2, 3, 4], err: 3 });
    expect(reedSolomon(5)).toBe(reedSolomon(5, { n: 15, symbol: 4 }));
    expect(() => reedSolomon(5, { n: 16 })).toThrow(RangeError);
    expect(() => reedSolomon(5, { n: 256, symbol: 8 })).toThrow(RangeError);
    expect(() => reedSolomon(16, { n: 16, symbol: 8 })).toThrow(RangeError);
    expect(() => reedSolomon(5, { symbol: 6 as 4 })).toThrow(RangeError);
  });
});
