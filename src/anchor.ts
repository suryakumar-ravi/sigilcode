// The anchor: the dark band round a light middle that the scanner looks for
// first. It is round (a ring) or a rounded square; either way its inner edge
// is the unit the layout is measured in, radius 1 or half-width 1, and the
// layout's rings of slots sit inside it.

import { hash01, type RingLayout } from './layout.js';

/** A round band, in units of its inner edge. */
export interface RingAnchor {
  /** Round: 'circle', or left out. */
  shape?: 'circle';
  /** The band's outer edge. */
  outer: number;
  /** The middle inside this is kept clear of the code's bubbles (and may hold a face or logo). */
  clear: number;
}

/** A rounded-square band, in units of its inner edge's half-width. */
export interface SquareAnchor {
  shape: 'square';
  /** The band's outer edge's half-width. */
  outer: number;
  /** The clear middle's half-width: a rounded square of the inner edge's shape, kept clear of the bubbles. */
  clear: number;
  /** The inner edge's corner radius, as a share of its half-width: 0 (sharp) to SQUARE_CORNER_MAX; SQUARE_CORNER unless given. */
  corner?: number;
}

/** The band a code is found by: round or a rounded square. */
export type Anchor = RingAnchor | SquareAnchor;

/** A square anchor's corner when none is given, as a share of the inner edge's half-width. */
export const SQUARE_CORNER = 0.3;
/** The roundest corner a square anchor may have: the sides must stay straight enough to fit. */
export const SQUARE_CORNER_MAX = 0.6;

/** A rounded square round the centre: half-width h, corner radius c. */
export interface RoundedSquare {
  h: number;
  c: number;
}

/**
 * A square anchor's outlines: the band's inner edge, its outer edge (the
 * inner one grown evenly, so the band is as wide at the corners as along the
 * sides) and the clear middle (the inner edge shrunk to `clear`).
 */
export function squareOutlines(a: SquareAnchor): { inner: RoundedSquare; outer: RoundedSquare; clear: RoundedSquare } {
  const k = a.corner ?? SQUARE_CORNER;
  if (!(k >= 0 && k <= SQUARE_CORNER_MAX)) throw new RangeError(`a square anchor's corner must be 0 to ${SQUARE_CORNER_MAX}, not ${k}`);
  if (!(a.outer > 1)) throw new RangeError(`a square anchor's outer edge must be past its inner edge (1), not ${a.outer}`);
  if (!(a.clear >= 0 && a.clear < 1)) throw new RangeError(`a square anchor's clear middle must be 0 to 1, not ${a.clear}`);
  return { inner: { h: 1, c: k }, outer: { h: a.outer, c: k + a.outer - 1 }, clear: { h: a.clear, c: k * a.clear } };
}

/** Checks an anchor's sizes, throwing a RangeError for one that can't be drawn or found. */
export function checkAnchor(a: Anchor): void {
  if (a.shape === 'square') {
    squareOutlines(a);
    return;
  }
  if (a.shape !== undefined && a.shape !== 'circle') throw new RangeError(`"${String(a.shape)}" is not an anchor shape: use 'circle' or 'square'`);
  if (!(a.outer > 1)) throw new RangeError(`a round anchor's outer edge must be past its inner edge (1), not ${a.outer}`);
  if (!(a.clear >= 0 && a.clear < 1)) throw new RangeError(`a round anchor's clear middle must be 0 to 1, not ${a.clear}`);
}

/** How far a rounded square reaches from its centre: to the middle of a corner. */
export const squareReach = ({ h, c }: RoundedSquare): number => (h - c) * Math.SQRT2 + c;

/** Seeds the second mask square codes carry. */
const SQUARE_MASK = 0x51c0de;
const squareLayouts = new WeakMap<RingLayout, RingLayout>();

/**
 * The layout as an anchor lays it out: a ring's unchanged; a square's with its
 * mask XORed with a second, fixed one. The slots are the same, but a square
 * code's bits never read as a round code's, or the other way round.
 */
export function anchoredLayout(lay: RingLayout, anchor: Anchor): RingLayout {
  if (anchor.shape !== 'square') return lay;
  let out = squareLayouts.get(lay);
  if (!out) {
    out = { ...lay, mask: lay.mask.map((m, i) => m ^ (hash01(SQUARE_MASK + i) < 0.5 ? 1 : 0)) };
    squareLayouts.set(lay, out);
  }
  return out;
}
