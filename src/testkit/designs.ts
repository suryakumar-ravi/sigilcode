// Designs the check tests share: plain ones, and poor ones each with a flaw.
// Test-only; not part of the package.

import type { Art, Design } from '../design.js';
import type { RingLayout } from '../layout.js';
import { numberPayload } from '../payload.js';
import { BAND, BYTES, maskOf, ONE_WORD, SQUARE } from './layouts.js';

const star = (cx: number, cy: number, r: number): string =>
  Array.from({ length: 10 }, (_, i) => {
    const t = (Math.PI * i) / 5;
    const q = i % 2 ? r * 0.45 : r;
    return `${i ? 'L' : 'M'}${cx + q * Math.cos(t)} ${cy + q * Math.sin(t)}`;
  }).join('') + 'Z';

/** BYTES with dots too small: a third smaller, and 0s barely smaller than 1s. */
export const TINY_DOTS: RingLayout = { ...BYTES, big: 0.03, small: 0.016, mask: maskOf(128, 3100) };

/** Grey-brown ink on cream: just dark enough to be allowed. */
export const DULL: Art = { paper: '#e8e0d0', ink: '#7a7068' };

/** A ring of black stars pressed up against the band, and a dark disc filling the middle. */
export const BUSY: Art = {
  margin: 0.5,
  outside: (c) =>
    Array.from({ length: 14 }, (_, i) => {
      const t = (2 * Math.PI * i) / 14;
      const r = c.outsideFrom + 0.1;
      return { kind: 'path' as const, d: star(r * Math.cos(t), r * Math.sin(t), 0.14), fill: '#000000', role: 'decoration' as const };
    }),
  middle: () => [{ kind: 'circle', x: 0, y: 0, r: 0.3, fill: '#000000', role: 'decoration' }],
};

export const PLAIN_WORD: Design<number> = { layout: ONE_WORD, anchor: BAND, payload: numberPayload(ONE_WORD) };
export const PLAIN: Design<number> = { layout: BYTES, anchor: BAND, payload: numberPayload(BYTES) };
export const TINY: Design<number> = { layout: TINY_DOTS, anchor: BAND, payload: numberPayload(TINY_DOTS) };
export const DULL_INK: Design<number> = { ...PLAIN, art: DULL };
export const BUSY_ART: Design<number> = { ...PLAIN, art: BUSY };
/** All three flaws at once. */
export const POOR: Design<number> = { ...TINY, art: { ...BUSY, ...DULL } };

/** The same designs round a rounded-square band. */
export const PLAIN_SQUARE: Design<number> = { ...PLAIN, anchor: SQUARE };
export const PLAIN_WORD_SQUARE: Design<number> = { ...PLAIN_WORD, anchor: SQUARE };
export const POOR_SQUARE: Design<number> = { ...POOR, anchor: SQUARE };
