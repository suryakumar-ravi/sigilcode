import { describe, expect, it } from 'vitest';

import { digitsOf, layBits, layRead, scanRing } from './index.js';
import { drawRing, sizeDots } from './testkit/draw.js';
import { BAND, hexDigits, ONE_WORD } from './testkit/layouts.js';

describe('reading unsure slots as erasures', () => {
  it('a word too damaged to read blind reads when its unsure digits are known', () => {
    const d = digitsOf(0x2468a, 5);
    const bits = layBits(ONE_WORD, d);
    const sure = bits.map(() => 0.5);
    // One wrong, barely-decided slot in each of five digits.
    for (const i of [1, 6, 9, 30, 57]) {
      bits[i] ^= 1;
      sure[i] = 0.03;
    }
    expect(layRead(ONE_WORD, bits, 3)).toBeNull();
    expect(layRead(ONE_WORD, bits, 3, { sure })).toEqual({ data: d, err: 5, erased: 5 });
    // Without being told which, or with too many unsure to leave checks spare, it doesn't.
    expect(layRead(ONE_WORD, bits, 3, { sure: bits.map(() => 0.5) })).toBeNull();
    sure[13] = 0.05;
    expect(layRead(ONE_WORD, bits, 3, { sure })).toBeNull();
  });

  it('plain reads come back unchanged, without an erased count', () => {
    const d = digitsOf(0x13579, 5);
    const bits = layBits(ONE_WORD, d);
    bits[2] ^= 1;
    expect(layRead(ONE_WORD, bits, 3, { sure: bits.map((_, i) => (i === 2 ? 0.01 : 0.4)) })).toEqual({ data: d, err: 1 });
  });

  it('scans a code with faint bubbles that only reads with erasures', () => {
    const value = 0x2468a;
    const bits = layBits(ONE_WORD, digitsOf(value, 5));
    // Faint, noisy bubbles in different digits: some sample close to the threshold.
    const faint = [1, 4, 8, 13, 17, 22];
    for (const [turn, seed, count] of [[0.7, 3, 5], [3.9, 2, 6]]) {
      const dots = sizeDots(ONE_WORD, bits).map((d, i) => (faint.slice(0, count).includes(i) ? { ...d, grey: 182 } : d));
      const px = drawRing(ONE_WORD, BAND, dots, { turn, noise: 70, seed });
      expect(scanRing(px, ONE_WORD, BAND, hexDigits, { erasures: false }).read).toBeNull();
      const s = scanRing(px, ONE_WORD, BAND, hexDigits);
      expect(s.read?.value).toBe('2468a');
      expect(s.read?.erased).toBeGreaterThan(0);
    }
  });
});
