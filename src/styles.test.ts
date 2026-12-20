import { describe, expect, it } from 'vitest';

import { BIT_THRESHOLD, digitsOf, layBits, scanRing, type RingLayout } from './index.js';
import { drawRing, sizeDots, toneDots, type DrawOptions } from './testkit/draw.js';
import { BAND, BYTES, hexDigits, ONE_WORD, TONE_BYTES, TONE_ONE_WORD } from './testkit/layouts.js';

const PICTURES: DrawOptions[] = [
  { turn: 0.4 },
  { turn: 1.2, blur: 1, noise: 20, seed: 1 },
  { turn: 2.5, blur: 2, noise: 30, seed: 2 },
  { turn: 4, tilt: 0.5, tiltAxis: 1, blur: 1, noise: 20 },
  { turn: 3, blur: 3, noise: 40, seed: 5 },
  { turn: 5.6, R: 80, blur: 2, noise: 30, seed: 3 },
];

function readsEvery(lay: RingLayout, data: number[], draw: (bits: number[]) => ReturnType<typeof sizeDots>) {
  const bits = layBits(lay, data);
  for (const o of PICTURES) {
    const px = drawRing(lay, BAND, draw(bits), o);
    for (const quick of [false, true]) {
      const read = scanRing(px, lay, BAND, hexDigits, { quick }).read;
      expect(read?.value, JSON.stringify({ ...o, quick })).toBe(hexDigits(data));
    }
  }
}

describe('bit styles', () => {
  it('keeps 0.1 thresholds for the size style', () => {
    expect(BIT_THRESHOLD.size).toBe(0.42);
    expect(BIT_THRESHOLD.tone).toBeLessThan(BIT_THRESHOLD.size);
  });

  it('size: big and small bubbles, at any turn, blurred and noisy', () => {
    readsEvery(ONE_WORD, digitsOf(0x5eed1, 5), (b) => sizeDots(ONE_WORD, b));
    readsEvery(BYTES, [0xde, 0xad, 0xbe, 0xef, 0x01, 0x7f], (b) => sizeDots(BYTES, b));
  });

  it('tone: dark dots for 1 and nothing for 0', () => {
    readsEvery(TONE_ONE_WORD, digitsOf(0x5eed1, 5), (b) => toneDots(TONE_ONE_WORD, b));
    readsEvery(TONE_BYTES, [0xde, 0xad, 0xbe, 0xef, 0x01, 0x7f], (b) => toneDots(TONE_BYTES, b));
  });

  it('tone: dark dots for 1 and light dots for 0', () => {
    readsEvery(TONE_ONE_WORD, digitsOf(0x0a1b2, 5), (b) => toneDots(TONE_ONE_WORD, b, 190));
    readsEvery(TONE_BYTES, [1, 2, 3, 250, 251, 252], (b) => toneDots(TONE_BYTES, b, 190));
  });
});
