import { describe, expect, it } from 'vitest';

import {
  BASE32,
  bigintPayload,
  bitsToDigits,
  bytesPayload,
  bytesToDigits,
  crcBits,
  digitsToBits,
  digitsToBytes,
  layBits,
  layRead,
  numberPayload,
  scanRing,
  textPayload,
} from './index.js';
import { drawRing, sizeDots } from './testkit/draw.js';
import { BAND, BYTES, ONE_WORD } from './testkit/layouts.js';

const asciiBits = (s: string) => digitsToBits(Array.from(s, (c) => c.charCodeAt(0)), 8);
const bitsHex = (bits: number[]) => bitsToDigits(bits, 4).map((v) => v.toString(16)).join('');

describe('payload pieces', () => {
  it('turns digits, bits and bytes into each other', () => {
    expect(digitsToBits([0xa, 0x3], 4)).toEqual([1, 0, 1, 0, 0, 0, 1, 1]);
    expect(bitsToDigits([1, 0, 1, 0, 0, 0, 1, 1, 1], 4)).toEqual([0xa, 0x3, 0x8]);
    expect(bytesToDigits([0xa3, 0x0f], 4)).toEqual([0xa, 0x3, 0x0, 0xf]);
    expect(bytesToDigits([0xa3, 0x0f], 8)).toEqual([0xa3, 0x0f]);
    expect(digitsToBytes([0xa, 0x3, 0x0, 0xf], 4)).toEqual(Uint8Array.from([0xa3, 0x0f]));
  });

  it('computes CRCs that match their published check values', () => {
    expect(bitsHex(crcBits(asciiBits('123456789'), 16))).toBe('29b1');
    expect(bitsHex(crcBits(asciiBits('123456789'), 32))).toBe('0376e6e7');
    expect(crcBits([], 4)).toEqual([1, 1, 1, 1]);
    expect(() => crcBits([1], 5 as 4)).toThrow(RangeError);
  });
});

describe('payloads', () => {
  it('numbers fill the layout and round-trip', () => {
    const p = numberPayload(ONE_WORD);
    expect(p.bits).toBe(20);
    for (const v of [0, 1, 0x12345, 0xfffff]) expect(p.accept(p.encode(v))).toBe(v);
    expect(p.encode(0x12345)).toEqual([1, 2, 3, 4, 5]);
    expect(() => p.encode(0x100000)).toThrow(RangeError);
    expect(() => p.encode(-1)).toThrow(RangeError);
    expect(() => p.encode(1.5)).toThrow(RangeError);
  });

  it('a check costs bits and turns away digits that are not a real value', () => {
    const p = numberPayload(BYTES, { check: 8 });
    expect(p.bits).toBe(40);
    const d = p.encode(0xcafe12345);
    expect(p.accept(d)).toBe(0xcafe12345);
    // Any one changed digit fails the check.
    for (let i = 0; i < d.length; i++) {
      const bad = d.slice();
      bad[i] ^= 0x10;
      expect(p.accept(bad)).toBeNull();
    }
    expect(p.accept(d.slice(1))).toBeNull();
    expect(() => numberPayload(ONE_WORD, { check: 24 })).toThrow(RangeError);
    expect(() => numberPayload(ONE_WORD, { check: 6 as 4 })).toThrow(RangeError);
  });

  it('bigints take every bit', () => {
    const p = bigintPayload(BYTES);
    for (const v of [0n, 0xffffffffffffn, 0x123456789abcn]) expect(p.accept(p.encode(v))).toBe(v);
    expect(() => p.encode(1n << 48n)).toThrow(RangeError);
  });

  it('bytes: whole bytes, on four-bit and byte layouts alike', () => {
    const b = bytesPayload(BYTES, { check: 4 });
    expect(b.length).toBe(5);
    const v = Uint8Array.from([1, 2, 250, 0, 77]);
    expect(b.accept(b.encode(v))).toEqual(v);
    expect(() => b.encode(Uint8Array.from([1]))).toThrow(RangeError);
    const nib = bytesPayload(ONE_WORD);
    expect(nib.length).toBe(2);
    expect(nib.encode(Uint8Array.from([0xab, 0xcd]))).toEqual([0xa, 0xb, 0xc, 0xd, 0]);
    expect(nib.accept([0xa, 0xb, 0xc, 0xd, 0])).toEqual(Uint8Array.from([0xab, 0xcd]));
    // The four leftover bits must be zero.
    expect(nib.accept([0xa, 0xb, 0xc, 0xd, 1])).toBeNull();
  });

  it('text of any length up to the most the layout holds', () => {
    const t = textPayload(BYTES, BASE32);
    expect(t.maxLength).toBe(9);
    for (const s of ['', 'A', 'AA', 'B', 'HELLO', 'SIGIL2345', '777777777']) expect(t.accept(t.encode(s))).toBe(s);
    expect(() => t.encode('TOOLONGTEXT')).toThrow(RangeError);
    expect(() => t.encode('hello')).toThrow(RangeError);
    expect(textPayload(BYTES, BASE32, { check: 8 }).maxLength).toBe(7);
    const digits = textPayload(ONE_WORD, '0123456789');
    expect(digits.maxLength).toBe(5);
    expect(digits.accept(digits.encode('00420'))).toBe('00420');
    expect(() => textPayload(ONE_WORD, 'AA')).toThrow(RangeError);
  });

  it('text past the longest that fits reads as nothing', () => {
    const t = textPayload(ONE_WORD, '0123456789');
    // 20 bits of all ones: past 10 + 100 + … + 100000.
    expect(t.accept([15, 15, 15, 15, 15])).toBeNull();
  });

  it('is what the scanner accepts', () => {
    const t = textPayload(BYTES, BASE32, { check: 8 });
    const px = drawRing(BYTES, BAND, sizeDots(BYTES, layBits(BYTES, t.encode('KAYAK'))), { turn: 2, blur: 1 });
    expect(scanRing(px, BYTES, BAND, t.accept).read).toEqual({ value: 'KAYAK', err: 0 });
    expect(layRead(BYTES, layBits(BYTES, t.encode('ZZ')), 0)?.data).toEqual(t.encode('ZZ'));
  });
});
