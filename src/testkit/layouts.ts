// Layouts the tests share. Test-only; not part of the package.

import { hash01, type RingLayout } from '../layout.js';
import type { RingAnchor, SquareAnchor } from '../anchor.js';

export const maskOf = (n: number, seed: number): number[] => Array.from({ length: n }, (_, i) => (hash01(seed + i) < 0.5 ? 1 : 0));

/** Three rings, 60 slots, one RS(15,5) word: 20 bits. */
export const ONE_WORD: RingLayout = {
  rings: [
    { r: 0.45, n: 17 },
    { r: 0.62, n: 19 },
    { r: 0.79, n: 24 },
  ],
  big: 0.06,
  small: 0.026,
  words: 1,
  k: 5,
  mask: maskOf(60, 500),
};

export const BAND: RingAnchor = { outer: 1.25, clear: 0.3 };

/** A rounded-square band as wide as BAND, its clear middle's corners short of BYTES's inner ring. */
export const SQUARE: SquareAnchor = { shape: 'square', outer: 1.25, clear: 0.25 };

export const hexDigits = (d: number[]): string => d.map((v) => v.toString(16)).join('');

/** Four rings, 128 slots, one RS(16,6) word of bytes: 48 bits, fixing up to 5 bad bytes. */
export const BYTES: RingLayout = {
  rings: [
    { r: 0.4, n: 23 },
    { r: 0.54, n: 29 },
    { r: 0.68, n: 35 },
    { r: 0.82, n: 41 },
  ],
  big: 0.045,
  small: 0.02,
  words: 1,
  k: 6,
  n: 16,
  symbol: 8,
  mask: maskOf(128, 3100),
};

/** BYTES with tone bits: dark dot 1, light dot or none 0. */
export const TONE_BYTES: RingLayout = { ...BYTES, style: 'tone', mask: maskOf(128, 3300) };

/** ONE_WORD with tone bits. */
export const TONE_ONE_WORD: RingLayout = { ...ONE_WORD, style: 'tone' };
