// Square codes made with 0.4 must encode, draw and read the same in every
// later 1.x: these pin their bits, SVG and pixels, and where the scanner
// finds one and what it reads. (Round codes: fingerprint.test.ts and
// round-pins.test.ts.)

import { describe, expect, it } from 'vitest';

import { rasterize, render, scanDesign, shoot, toSvg, type Design } from './index.js';
import { BUSY_ART, PLAIN_SQUARE, PLAIN_WORD_SQUARE } from './testkit/designs.js';
import { hash } from './testkit/hash.js';
import { SQUARE } from './testkit/layouts.js';

const pinned: [string, Design<number>, number, string, number, string, string][] = [
  ['plain bytes', PLAIN_SQUARE, 123456789, '01101101011101101110010111010001010101100111100111010011110111010011111110101000010000110101001111110100111111100010000001010000', 8260, '1uao9consm0', 's22z9d2sja'],
  ['plain word', PLAIN_WORD_SQUARE, 0x5eed1, '010000001000010110011111111011011001101010000100001111110001', 4313, '2cjmfle4ltc', 'vvyv90ksz5'],
  ['busy art', { ...BUSY_ART, anchor: SQUARE }, 987654321, '01101101011101101101100001010100111100111101110111000010110100100001010011110010000001110100111011000110001001111010111010111010', 14952, '1id6a6bqbrz', '10cijel94fc'],
  ['sharp corners', { ...PLAIN_SQUARE, anchor: { ...SQUARE, corner: 0 } }, 42, '01101101011101101110001010001010100110110100011000011010000000001001101010100101011101001001111010110011101011000011011010111011', 7958, '2303twhrq0g', '2bay4053gyb'],
  ['roundest corners', { ...PLAIN_SQUARE, anchor: { ...SQUARE, corner: 0.6 } }, 42, '01101101011101101110001010001010100110110100011000011010000000001001101010100101011101001001111010110011101011000011011010111011', 8254, '1xcq363zhco', 'p9ylhdmvm4'],
];

describe('square codes encode and draw as they did in 0.4', () => {
  for (const [name, design, value, bits, svgLength, svgHash, pixelHash] of pinned) {
    it(name, () => {
      const drawing = render(design, value);
      expect(drawing.shapes.filter((s) => s.role === 'dot').map((s) => ('bit' in s ? s.bit : '?')).join('')).toBe(bits);
      const svg = toSvg(drawing);
      expect([svg.length, hash(svg), hash(rasterize(drawing, { size: 300, turn: 0.7 }).data)]).toEqual([svgLength, svgHash, pixelHash]);
    });
  }
});

describe('square codes read as they did in 0.4', () => {
  it('found in the same place, with the same read, quick and full', () => {
    const pic = rasterize(render(PLAIN_SQUARE, 987654321), { size: 600 });
    const got = [
      { size: 0.6, tilt: 0.4, turn: 1, spin: 0.3, blur: 1.5 },
      { size: 0.4, tilt: 0.2, turn: 4, spin: 2, noise: 10 },
    ].flatMap((shot) =>
      [true, false].map((quick) => {
        const s = scanDesign(shoot(pic, shot, { size: 400, seed: 7 }), PLAIN_SQUARE, { quick });
        return { ring: s.ring && [s.ring.x, s.ring.y, s.ring.r].map((v) => +v.toFixed(6)), read: s.read };
      }),
    );
    const read = { value: 987654321, err: 0 };
    expect(got).toEqual([
      { ring: [199.21402, 199.65625, 79.412118], read },
      { ring: [199.21402, 199.65625, 79.412118], read },
      { ring: [199.701963, 199.574058, 54.554672], read },
      { ring: [199.701963, 199.574058, 54.554672], read },
    ]);
  });
});
