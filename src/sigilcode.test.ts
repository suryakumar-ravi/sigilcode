import { describe, expect, it } from 'vitest';

import { dataDigits, digitsOf, hash01, layBits, layRead, numberOf, reedSolomon, ringSlots, scanRing, slotCount, type Pixels, type RingAnchor, type RingLayout } from './index.js';

// A plain code: three rings, RS(15,5), and black-on-white art.

const PLAIN: RingLayout = {
  rings: [
    { r: 0.45, n: 17 },
    { r: 0.62, n: 19 },
    { r: 0.79, n: 24 },
  ],
  big: 0.06,
  small: 0.026,
  words: 1,
  k: 5,
  mask: Array.from({ length: 60 }, (_, i) => (hash01(500 + i) < 0.5 ? 1 : 0)),
};
const BAND: RingAnchor = { outer: 1.25, clear: 0.3 };

/** The plain code drawn on white: a black band and black bubbles, `turn` radians round, R px to the band. */
function draw(value: number, turn: number, S = 360, R = 120): Pixels {
  const bits = layBits(PLAIN, digitsOf(value, 5));
  const dots = ringSlots(PLAIN).map((s, i) => {
    const c = Math.cos(turn);
    const n = Math.sin(turn);
    return { x: S / 2 + (s.x * c - s.y * n) * R, y: S / 2 + (s.x * n + s.y * c) * R, r: (bits[i] ? PLAIN.big : PLAIN.small) * R };
  });
  const data = new Uint8ClampedArray(S * S * 4);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const d = Math.hypot(x - S / 2, y - S / 2) / R;
      const dark = (d >= 1 && d <= BAND.outer) || dots.some((b) => Math.hypot(x - b.x, y - b.y) <= b.r);
      const k = (y * S + x) * 4;
      data[k] = data[k + 1] = data[k + 2] = dark ? 20 : 245;
      data[k + 3] = 255;
    }
  }
  return { width: S, height: S, data };
}

describe('sigilcode', () => {
  it('Reed-Solomon fixes up to (15 - K) / 2 bad digits, for any K', () => {
    for (const K of [3, 5, 6, 7, 9, 11]) {
      const rs = reedSolomon(K);
      const data = Array.from({ length: K }, (_, i) => (i * 7 + K) & 15);
      const word = rs.enc(data);
      expect(word).toHaveLength(15);
      const t = Math.floor((15 - K) / 2);
      const bad = word.slice();
      for (let i = 0; i < t; i++) bad[i * 2] ^= 9;
      expect(rs.dec(bad, t)).toEqual({ data, err: t });
    }
    expect(() => reedSolomon(15)).toThrow(RangeError);
  });

  it('lays digits onto slots and reads them back through a few flipped bits', () => {
    expect(slotCount(PLAIN)).toBe(60);
    expect(dataDigits(PLAIN)).toBe(5);
    const d = digitsOf(0xabcde, 5);
    expect(numberOf(d)).toBe(0xabcde);
    const bits = layBits(PLAIN, d);
    bits[3] ^= 1;
    bits[40] ^= 1;
    expect(layRead(PLAIN, bits, 3)).toEqual({ data: d, err: 2 });
  });

  it('scans a code drawn in another style, at any turn', () => {
    for (const [value, turn] of [[0x12345, 0], [0xfedcb, 1.1], [0x00007, 4]] as const) {
      const s = scanRing(draw(value, turn), PLAIN, BAND, numberOf);
      expect(s.read).toEqual({ value, err: 0 });
      expect(s.ring!.r).toBeGreaterThan(115);
      expect(s.ring!.r).toBeLessThan(125);
    }
  });

  it('keeps looking when the caller rejects what the digits say', () => {
    const s = scanRing(draw(0x12345, 0.5), PLAIN, BAND, () => null);
    expect(s.read).toBeNull();
    expect(s.ring).not.toBeNull();
  });
});
