// 0.1's codes, pinned: the bits each layout lays down and what the scanner
// reads from drawn pictures. Codes already printed must keep reading the
// same, so these values never change.

import { describe, expect, it } from 'vitest';

import { digitsOf, hash01, layBits, layRead, numberOf, reedSolomon, scanRing, type RingAnchor, type RingLayout } from './index.js';
import { drawRing, sizeDots, type DrawOptions } from './testkit/draw.js';

const mask = (n: number, seed: number) => Array.from({ length: n }, (_, i) => (hash01(seed + i) < 0.5 ? 1 : 0));

const ONE_WORD: RingLayout = {
  rings: [
    { r: 0.45, n: 17 },
    { r: 0.62, n: 19 },
    { r: 0.79, n: 24 },
  ],
  big: 0.06,
  small: 0.026,
  words: 1,
  k: 5,
  mask: mask(60, 500),
};

const TWO_WORDS: RingLayout = {
  rings: [
    { r: 0.42, n: 23 },
    { r: 0.56, n: 29 },
    { r: 0.7, n: 31 },
    { r: 0.84, n: 37 },
  ],
  big: 0.045,
  small: 0.02,
  words: 2,
  k: 7,
  mask: mask(120, 900),
};

const NINE: RingLayout = {
  rings: [
    { r: 0.45, n: 13 },
    { r: 0.62, n: 21 },
    { r: 0.79, n: 26 },
  ],
  big: 0.06,
  small: 0.026,
  words: 1,
  k: 9,
  mask: mask(60, 77),
};

const BAND: RingAnchor = { outer: 1.25, clear: 0.3 };

const hex = (bits: number[]) => {
  let s = '';
  for (let i = 0; i < bits.length; i += 4) s += ((bits[i] << 3) | (bits[i + 1] << 2) | (bits[i + 2] << 1) | (bits[i + 3] ?? 0)).toString(16);
  return s;
};
const hexDigits = (d: number[]) => d.map((v) => v.toString(16)).join('');
const decoded = (r: { data: number[]; err: number } | null) => (r ? `${hexDigits(r.data)} err ${r.err}` : 'null');
const round = (v: number) => (Math.round(v * 100) / 100).toFixed(2);

function scanOf(lay: RingLayout, data: number[], o: DrawOptions, flip: number[] = [], quick = false) {
  const bits = layBits(lay, data);
  for (const i of flip) bits[i] ^= 1;
  const px = drawRing(lay, BAND, sizeDots(lay, bits), o);
  const s = scanRing(px, lay, BAND, hexDigits, { quick });
  const at = s.ring ? `${round(s.ring.x)},${round(s.ring.y)} r${round(s.ring.r)}` : 'no ring';
  return s.read ? `${s.read.value} err ${s.read.err} at ${at}` : `no read at ${at}`;
}

describe('0.1 fingerprint', () => {
  it('Reed-Solomon words', () => {
    const out = [3, 5, 7, 9, 11, 14].map((K) => {
      const d = Array.from({ length: K }, (_, i) => (i * 11 + K * 3) & 15);
      return `${K}:${hexDigits(reedSolomon(K).enc(d))}`;
    });
    expect(out).toMatchInlineSnapshot(`
      [
        "3:94fdc99eef7621e",
        "5:fa50bf9a4b3123b",
        "7:50b61c7a40e3450",
        "9:b61c72d8318088a",
        "11:1c72d83e94f4226",
        "14:a50b61c72d83e9b",
      ]
    `);
    const w = reedSolomon(5).enc([1, 2, 3, 4, 5]);
    w[0] ^= 3;
    w[9] ^= 12;
    expect(decoded(reedSolomon(5).dec(w, 5))).toMatchInlineSnapshot(`"12345 err 2"`);
    w[13] ^= 1;
    w[4] ^= 1;
    w[2] ^= 7;
    expect(decoded(reedSolomon(5).dec(w, 5))).toMatchInlineSnapshot(`"12345 err 5"`);
  });

  it('bits each layout lays down', () => {
    const out: string[] = [];
    for (const v of [0, 0x12345, 0xfedcb, 0x80001]) out.push(hex(layBits(ONE_WORD, digitsOf(v, 5))));
    for (const d of [[0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], Array.from({ length: 14 }, (_, i) => (i * 5 + 3) & 15)]) out.push(hex(layBits(TWO_WORDS, d)));
    out.push(hex(layBits(NINE, [9, 8, 7, 6, 5, 4, 3, 2, 1])));
    expect(out).toMatchInlineSnapshot(`
      [
        "4aeed2cecd0b58e",
        "58da8bf5449578a",
        "b4326f7991d4398",
        "caeec8d12118718",
        "53dcb21b052d6d40097502eb0127e3",
        "6557623e7fe27925f7697415c99c76",
        "b4489bb260745f0",
      ]
    `);
  });

  it('reads laid bits back through flips', () => {
    const d = Array.from({ length: 14 }, (_, i) => (i * 5 + 3) & 15);
    const bits = layBits(TWO_WORDS, d);
    for (const i of [0, 5, 17, 33, 70, 101]) bits[i] ^= 1;
    expect(decoded(layRead(TWO_WORDS, bits, 3))).toMatchInlineSnapshot(`"38d27c16b05af4 err 6"`);
    for (const i of [2, 9, 13, 21, 25]) bits[i] ^= 1;
    expect(decoded(layRead(TWO_WORDS, bits, 3))).toMatchInlineSnapshot(`"null"`);
    expect(numberOf(digitsOf(0xfedcba98, 8))).toBe(0xfedcba98);
  });

  it('what the scanner reads from drawn codes', () => {
    const v = (n: number) => digitsOf(n, 5);
    const out = [
      scanOf(ONE_WORD, v(0x12345), {}),
      scanOf(ONE_WORD, v(0xfedcb), { turn: 1.1 }),
      scanOf(ONE_WORD, v(0x00007), { turn: 4, R: 100 }),
      scanOf(ONE_WORD, v(0x5a5a5), { turn: 0.3, tilt: 0.5, tiltAxis: 0.7 }),
      scanOf(ONE_WORD, v(0x31415), { turn: 2.2, blur: 2, noise: 30, seed: 4 }),
      scanOf(ONE_WORD, v(0x27182), { turn: 5 }, [1, 22, 41]),
      scanOf(ONE_WORD, v(0x27182), { turn: 5, tilt: 0.35, tiltAxis: 2 }, [], true),
      scanOf(TWO_WORDS, Array.from({ length: 14 }, (_, i) => (i * 5 + 3) & 15), { turn: 0.9, size: 420, R: 150 }),
      scanOf(NINE, [9, 8, 7, 6, 5, 4, 3, 2, 1], { turn: 3.3, blur: 1 }),
      // Near the edge of what reads: small, blurred, noisy and slanted, so some digits come back wrong.
      scanOf(ONE_WORD, v(0x9abcd), { turn: 1.3, R: 80, blur: 3, noise: 30, seed: 101, tilt: 0.5, tiltAxis: 1 }),
      scanOf(ONE_WORD, v(0x9abcd), { turn: 1.3, R: 80, blur: 3, noise: 60, seed: 101, tilt: 0.5, tiltAxis: 1 }),
    ];
    expect(out).toMatchInlineSnapshot(`
      [
        "12345 err 0 at 179.50,179.49 r120.24",
        "fedcb err 0 at 179.51,179.53 r120.23",
        "00007 err 0 at 179.46,179.52 r100.04",
        "5a5a5 err 0 at 184.97,173.05 r113.04",
        "31415 err 0 at 179.41,179.35 r120.85",
        "27182 err 3 at 179.50,179.49 r120.25",
        "27182 err 0 at 185.41,182.16 r116.69",
        "38d27c16b05af4 err 0 at 209.54,209.48 r150.25",
        "987654321 err 0 at 179.56,179.53 r120.24",
        "9abcd err 1 at 184.60,176.36 r75.38",
        "9abcd err 2 at 184.41,176.75 r75.47",
      ]
    `);
  });
});
