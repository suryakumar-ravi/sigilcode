import { describe, expect, it } from 'vitest';

import { BASE32, layBits, rasterize, reedSolomon, render, scanDesign, seeded, shoot, textPayload, type Design, type Pixels } from './index.js';
import { PLAIN, PLAIN_SQUARE, PLAIN_WORD } from './testkit/designs.js';
import { BYTES, ONE_WORD, SQUARE } from './testkit/layouts.js';

const picture = (w: number, h: number, grey: (x: number, y: number) => number): Pixels => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = grey(x, y);
      data[i + 3] = 255;
    }
  return { width: w, height: h, data };
};

describe('junk pictures never throw and never read', { timeout: 60_000 }, () => {
  const rnd = seeded(5);
  // Dark rings and squares of random sizes with random specks inside: band-like, but no code.
  const decoys = Array.from({ length: 4 }, () => {
    const cx = 100 + rnd() * 100;
    const cy = 100 + rnd() * 100;
    const r = 40 + rnd() * 50;
    const w = r * (0.15 + rnd() * 0.3);
    const square = rnd() < 0.5;
    const specks = Array.from({ length: 80 }, () => [cx + (rnd() - 0.5) * 1.6 * r, cy + (rnd() - 0.5) * 1.6 * r, 2 + rnd() * 4]);
    return picture(300, 300, (x, y) => {
      const d = square ? Math.max(Math.abs(x - cx), Math.abs(y - cy)) : Math.hypot(x - cx, y - cy);
      if (d > r && d < r + w) return 20;
      return specks.some(([sx, sy, sr]) => Math.hypot(x - sx, y - sy) < sr) ? 30 : 235;
    });
  });
  const pictures: [string, Pixels][] = [
    ['empty', picture(0, 0, () => 0)],
    ['one pixel', picture(1, 1, () => 0)],
    ['a sliver', picture(7, 2, () => 0)],
    ['white', picture(200, 150, () => 255)],
    ['black', picture(200, 150, () => 0)],
    ['noise', picture(300, 300, () => rnd() * 255)],
    ['checkerboard', picture(300, 300, (x, y) => ((x >> 2) + (y >> 2)) % 2 ? 255 : 0)],
    ...decoys.map((p, i): [string, Pixels] => [`decoy ${i + 1}`, p]),
  ];
  const text: Design<string> = { layout: BYTES, anchor: SQUARE, payload: textPayload(BYTES, BASE32, { check: 8 }) };
  for (const [name, img] of pictures) {
    it(name, () => {
      for (const d of [PLAIN, PLAIN_SQUARE, text] as Design<unknown>[])
        for (const quick of [true, false]) expect(scanDesign(img, d, { quick }).read).toBeNull();
    });
  }
});

describe('misuse fails with a clear RangeError', () => {
  it('pictures that are not well formed', () => {
    const bad = [
      { width: -5, height: 10, data: new Uint8Array(400) },
      { width: 10.5, height: 10, data: new Uint8Array(420) },
      { width: Number.NaN, height: 10, data: new Uint8Array(400) },
      { width: 100, height: 100, data: new Uint8Array(100) },
    ];
    for (const img of bad) {
      expect(() => scanDesign(img, PLAIN)).toThrow(RangeError);
      expect(() => shoot(img, {})).toThrow(RangeError);
    }
  });

  it('data digits that do not fit the layout', () => {
    expect(() => render({ layout: ONE_WORD, anchor: PLAIN.anchor }, [1, 2])).toThrow(/holds 5 data digits, not 2/);
    expect(() => render({ layout: ONE_WORD, anchor: PLAIN.anchor }, [99, 2, 3, 4, 5])).toThrow(/99 is not a 4-bit digit/);
    expect(() => layBits(ONE_WORD, [1, 2, 3, 4, 5, 6])).toThrow(RangeError);
    expect(() => reedSolomon(5).enc([1, 2])).toThrow(RangeError);
    expect(() => reedSolomon(5).enc([1, 2, 3, 4, 1.5])).toThrow(RangeError);
  });

  it('anchors that cannot be drawn or found', () => {
    for (const anchor of [{ outer: 0.5, clear: 0.3 }, { outer: 1.25, clear: 1.2 }, { shape: 'hexagon', outer: 1.25, clear: 0.3 }])
      expect(() => render({ ...PLAIN_WORD, anchor } as Design<number>, 1)).toThrow(RangeError);
    expect(() => scanDesign(picture(10, 10, () => 255), { ...PLAIN_WORD, anchor: { outer: 0.5, clear: 0.3 } })).toThrow(RangeError);
  });

  it('picture and frame sizes', () => {
    const drawing = render(PLAIN_WORD, 1);
    for (const size of [0, -3, Number.NaN]) {
      expect(() => rasterize(drawing, { size })).toThrow(RangeError);
      expect(() => shoot(picture(10, 10, () => 255), {}, { size })).toThrow(RangeError);
    }
  });

  it('a received word with digits that cannot be in one decodes to nothing', () => {
    const rs = reedSolomon(5);
    expect(rs.dec(new Array(15).fill(Number.NaN), 3)).toBeNull();
    expect(rs.dec(new Array(15).fill(16), 3)).toBeNull();
    expect(rs.dec(new Array(15).fill(-1), 3)).toBeNull();
  });
});
