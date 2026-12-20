import { describe, expect, it } from 'vitest';

import { dataBits, dataDigits, layBits, layoutCode, layRead, scanRing, slotCount, type RingLayout } from './index.js';
import { drawRing, sizeDots } from './testkit/draw.js';
import { BAND, BYTES, ONE_WORD } from './testkit/layouts.js';

const DATA = [0xde, 0xad, 0xbe, 0xef, 0x01, 0x7f];
const join = (d: number[]) => d.join(',');

describe('layouts of bytes', () => {
  it('holds 48 bits in 128 slots', () => {
    expect(slotCount(BYTES)).toBe(128);
    expect(dataDigits(BYTES)).toBe(6);
    expect(dataBits(BYTES)).toBe(48);
    expect(dataBits(ONE_WORD)).toBe(20);
    expect(layoutCode(BYTES)).toMatchObject({ n: 16, k: 6, symbol: 8 });
  });

  it('refuses rings that do not hold its words exactly', () => {
    const short: RingLayout = { ...BYTES, rings: BYTES.rings.slice(1) };
    expect(() => layBits(short, DATA)).toThrow(RangeError);
  });

  it('lays bytes eight slots each and reads them back through five bad bytes', () => {
    const bits = layBits(BYTES, DATA);
    expect(bits).toHaveLength(128);
    for (const i of [0, 9, 18, 27, 36]) bits[i] ^= 1;
    expect(layRead(BYTES, bits, 5)).toEqual({ data: DATA, err: 5 });
    bits[45] ^= 1;
    expect(layRead(BYTES, bits, 5)).toBeNull();
    // Six bad bytes read once their slots are known to be unsure.
    const sure = bits.map((_, i) => ([0, 9, 18, 27, 36, 45].includes(i) ? 0.02 : 0.4));
    expect(layRead(BYTES, bits, 5, { sure })).toEqual({ data: DATA, err: 6, erased: 6 });
  });

  it('scans at any turn, slanted, small, blurred and noisy', () => {
    const bits = layBits(BYTES, DATA);
    for (const o of [{ turn: 1.2 }, { turn: 2.5, blur: 2, noise: 30, seed: 2 }, { turn: 4, tilt: 0.5, tiltAxis: 1 }, { turn: 5, R: 80, blur: 2, noise: 30 }]) {
      const px = drawRing(BYTES, BAND, sizeDots(BYTES, bits), o);
      expect(scanRing(px, BYTES, BAND, join).read).toEqual({ value: join(DATA), err: 0 });
      expect(scanRing(px, BYTES, BAND, join, { quick: true }).read).toEqual({ value: join(DATA), err: 0 });
    }
  });
});
