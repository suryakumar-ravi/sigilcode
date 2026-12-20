// Where a ring code's bits sit: rings of slots round a middle, each
// slot one bit. Ring slot counts that share no common turn let the pattern
// alone say which way is up, so the code needs no orientation mark.

import { reedSolomon, RS_N, type ReedSolomon, type SymbolBits } from './rs.js';

/**
 * How a slot shows its bit. `size`: a big bubble is 1 and a small one 0.
 * `tone`: every dot is the big size; a dark dot is 1, and a light dot or
 * none at all is 0.
 */
export type BitStyle = 'size' | 'tone';

/**
 * The share of a slot's sampled patch that must be dark for a 1, by style.
 * Blur shrinks a dark dot's dark area, so a tone dot counts as dark from a
 * quarter of its patch: in tests that read better than an even split, and
 * better than a cut set afresh from each read's own samples.
 */
export const BIT_THRESHOLD: Readonly<Record<BitStyle, number>> = { size: 0.42, tone: 0.25 };

/**
 * A ring code: rings of slots, the two bubble sizes, and the Reed-Solomon
 * words they hold. Distances are in units of the anchor's inner edge (1).
 * Each digit takes `symbol` slots in a row (four unless given), ring by ring.
 * With more than one word, digit j of the slots is word j % words's, so a
 * smudge spoils one digit of each word rather than many of one.
 */
export interface RingLayout {
  rings: readonly { r: number; n: number }[];
  /** A 1-bit's bubble radius (every dot's, in the tone style). */
  big: number;
  /** A 0-bit's bubble radius in the size style. */
  small: number;
  /** How slots show their bits: `size` unless given. */
  style?: BitStyle;
  words: number;
  /** Data digits in each word. */
  k: number;
  /** Digits in each word: 15 unless given; at most 15 for four-bit digits, 255 for bytes. */
  n?: number;
  /** Bits in each digit: 4 (the default) or 8, for Reed-Solomon over bytes. */
  symbol?: SymbolBits;
  /** XORed over the bits, one per slot, so no code looks too regular. */
  mask: readonly number[];
}

/** Slots in a layout: its rings' slot counts, which must add up to n × words × symbol. */
export const slotCount = (lay: RingLayout): number => lay.rings.reduce((s, g) => s + g.n, 0);

/** Data digits a layout holds. */
export const dataDigits = (lay: RingLayout): number => lay.k * lay.words;

/** Data bits a layout holds. */
export const dataBits = (lay: RingLayout): number => dataDigits(lay) * (lay.symbol ?? 4);

const codeFor = new WeakMap<RingLayout, ReedSolomon>();

/** The layout's Reed-Solomon code, after checking its rings hold its words exactly. */
export function layoutCode(lay: RingLayout): ReedSolomon {
  let rs = codeFor.get(lay);
  if (rs) return rs;
  rs = reedSolomon(lay.k, { n: lay.n ?? RS_N, symbol: lay.symbol ?? 4 });
  const want = rs.n * lay.words * rs.symbol;
  if (slotCount(lay) !== want) throw new RangeError(`the layout's rings hold ${slotCount(lay)} slots, not the ${want} its words need`);
  codeFor.set(lay, rs);
  return rs;
}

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
  const rs = layoutCode(lay);
  if (data.length !== lay.k * lay.words) throw new RangeError(`this layout holds ${lay.k * lay.words} data digits, not ${data.length}`);
  const per = rs.symbol;
  const words: number[][] = [];
  for (let w = 0; w < lay.words; w++) words.push(rs.enc(data.slice(w * lay.k, (w + 1) * lay.k)));
  const b: number[] = [];
  for (let j = 0; j < rs.n * lay.words; j++) {
    const v = words[j % lay.words][Math.floor(j / lay.words)];
    for (let i = per - 1; i >= 0; i--) b.push((v >> i) & 1);
  }
  return b.map((v, i) => v ^ lay.mask[i]);
}

/** How a layout's slots are read back. */
export interface LayReadOptions {
  /**
   * How sure each slot's bit is: how far its sample sat from the threshold,
   * slot by slot. With it, a word that won't decode is tried again with its
   * unsure digits marked as erasures, when they are few enough.
   */
  sure?: ArrayLike<number>;
  /** A slot less sure than this makes its digit unsure; 0.12 unless given. */
  unsure?: number;
}

/**
 * Check bits a word keeps unused when it decodes with erasures, so a wrong
 * read is still caught: erasures and errors together leave at least this
 * many bits of checks spare.
 */
export const SPARE_CHECK_BITS = 20;

/**
 * Slots read as 1 or 0 back to the data digits, each word fixing at most
 * `maxErr` bad digits. `erased` (only there when used) counts the digits
 * decoded as erasures.
 */
export function layRead(
  lay: RingLayout,
  bits: number[],
  maxErr: number,
  opt: LayReadOptions = {},
): { data: number[]; err: number; erased?: number } | null {
  const rs = layoutCode(lay);
  const per = rs.symbol;
  const words: number[][] = Array.from({ length: lay.words }, () => []);
  const sure: number[][] = Array.from({ length: lay.words }, () => []);
  for (let j = 0; j < rs.n * lay.words; j++) {
    let v = 0;
    let s = Infinity;
    for (let b = 0; b < per; b++) {
      v = (v << 1) | (bits[j * per + b] ^ lay.mask[j * per + b]);
      if (opt.sure) s = Math.min(s, opt.sure[j * per + b]);
    }
    words[j % lay.words].push(v);
    sure[j % lay.words].push(s);
  }
  const ns = rs.n - lay.k;
  const spare = Math.ceil(SPARE_CHECK_BITS / per);
  const unsure = opt.unsure ?? 0.12;
  const data: number[] = [];
  let err = 0;
  let erased = 0;
  for (let w = 0; w < words.length; w++) {
    let d = rs.dec(words[w], maxErr);
    if (!d && opt.sure) {
      // The unsure digits, when there are few enough to leave the spare checks.
      const order: number[] = [];
      for (let p = 0; p < sure[w].length; p++) if (sure[w][p] < unsure) order.push(p);
      if (order.length && order.length <= ns - spare) {
        d = rs.dec(words[w], Math.min(maxErr, Math.floor((ns - spare - order.length) / 2)), order);
        if (d) erased += order.length;
      }
    }
    if (!d) return null;
    data.push(...d.data);
    err += d.err;
  }
  return erased ? { data, err, erased } : { data, err };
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
