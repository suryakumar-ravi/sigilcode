// Layouts the tests share. Test-only; not part of the package.

import { hash01, type RingLayout } from '../layout.js';
import type { RingAnchor } from '../scan.js';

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

export const hexDigits = (d: number[]): string => d.map((v) => v.toString(16)).join('');
