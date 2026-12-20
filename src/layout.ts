// Where a ring code's bits sit: rings of slots round a middle, each
// slot one bit. Ring slot counts that share no common turn let the pattern
// alone say which way is up, so the code needs no orientation mark.

import { reedSolomon, RS_N } from './rs.js';

/**
 * A ring code: rings of slots, the two bubble sizes, and the Reed-Solomon
 * words they hold. Distances are in units of the anchor's inner edge (1).
 * With more than one word, digit j of the slots (four slots each, ring by
 * ring) is word j % words's, so a smudge spoils one digit of each word rather
 * than many of one.
 */
export interface RingLayout {
  rings: readonly { r: number; n: number }[];
  /** A 1-bit's bubble radius. */
  big: number;
  /** A 0-bit's bubble radius. */
  small: number;
  words: number;
  /** Data digits in each 15-digit word. */
  k: number;
  /** XORed over the bits, one per slot, so no code looks too regular. */
  mask: readonly number[];
}

/** Slots in a layout; must be 60 × words. */
export const slotCount = (lay: RingLayout): number => lay.rings.reduce((s, g) => s + g.n, 0);

/** Data digits a layout holds. */
export const dataDigits = (lay: RingLayout): number => lay.k * lay.words;

/** A steady pseudo-random number in [0, 1) for each integer: jitter, masks and decoration that must come out the same everywhere. */
export function hash01(i: number): number {
  let h = ((i + 1) * 2654435761) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 2246822519) >>> 0;
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

/** The layout's slots, 1 (big) or 0 (small), ring by ring, for its data digits. */
export function layBits(lay: RingLayout, data: number[]): number[] {
  const rs = reedSolomon(lay.k);
  const words: number[][] = [];
  for (let w = 0; w < lay.words; w++) words.push(rs.enc(data.slice(w * lay.k, (w + 1) * lay.k)));
  const b: number[] = [];
  for (let j = 0; j < RS_N * lay.words; j++) {
    const v = words[j % lay.words][Math.floor(j / lay.words)];
    for (let i = 3; i >= 0; i--) b.push((v >> i) & 1);
  }
  return b.map((v, i) => v ^ lay.mask[i]);
}

/** Slots read as 1 or 0 back to the data digits, each word fixing at most `maxErr` bad digits. */
export function layRead(lay: RingLayout, bits: number[], maxErr: number): { data: number[]; err: number } | null {
  const rs = reedSolomon(lay.k);
  const words: number[][] = Array.from({ length: lay.words }, () => []);
  for (let j = 0; j < RS_N * lay.words; j++) {
    let v = 0;
    for (let b = 0; b < 4; b++) v = (v << 1) | (bits[j * 4 + b] ^ lay.mask[j * 4 + b]);
    words[j % lay.words].push(v);
  }
  const data: number[] = [];
  let err = 0;
  for (const w of words) {
    const d = rs.dec(w, maxErr);
    if (!d) return null;
    data.push(...d.data);
    err += d.err;
  }
  return { data, err };
}

const slotsFor = new Map<RingLayout, { x: number; y: number }[]>();

/** Each slot's centre, ring by ring, starting half a slot past 3 o'clock and going the way angles grow. */
export function ringSlots(lay: RingLayout): { x: number; y: number }[] {
  let o = slotsFor.get(lay);
  if (!o) {
    o = [];
    for (const g of lay.rings) {
      for (let j = 0; j < g.n; j++) {
        const t = (2 * Math.PI * (j + 0.5)) / g.n;
        o.push({ x: g.r * Math.cos(t), y: g.r * Math.sin(t) });
      }
    }
    slotsFor.set(lay, o);
  }
  return o;
}

/** A number as `count` four-bit digits, most significant first. */
export function digitsOf(n: number, count: number): number[] {
  const d: number[] = [];
  for (let i = count - 1; i >= 0; i--) d.push((n >>> (i * 4)) & 15);
  return d;
}

/** Four-bit digits back to a number (up to 8 of them). */
export function numberOf(d: number[]): number {
  let n = 0;
  d.forEach((v) => {
    n = (n * 16 + v) >>> 0;
  });
  return n;
}
