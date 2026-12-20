import { describe, expect, it } from 'vitest';

import { BASE32, EVERYDAY, numberPayload, rasterize, render, scanDesign, shoot, textPayload, type Design, type Pixels, type Shot, type SquareAnchor } from './index.js';
import { BAND, BYTES, ONE_WORD, SQUARE, TONE_BYTES } from './testkit/layouts.js';

const words: Design<number> = { layout: ONE_WORD, anchor: SQUARE, payload: numberPayload(ONE_WORD) };
const bytes: Design<number> = { layout: BYTES, anchor: SQUARE, payload: numberPayload(BYTES) };
const text: Design<string> = { layout: TONE_BYTES, anchor: SQUARE, payload: textPayload(TONE_BYTES, BASE32, { check: 8 }) };

const picture = <T>(d: Design<T>, v: T): Pixels => rasterize(render(d, v), { size: 600 });
const wordsPage = picture(words, 0x5eed1);
const bytesPage = picture(bytes, 987654321);
const textPage = picture(text, 'SQUARE');
const extent = render(words, 0x5eed1).extent;
/** A shot's `size` for the band's outer edge to span `band` of the frame (side to side, not corner to corner). */
const framed = (band: number) => (band * extent) / SQUARE.outer;
const scan = <T>(img: Pixels, d: Design<T>, shot: Partial<Shot>, seed = 1, quick = true) => scanDesign(shoot(img, { ...EVERYDAY, size: framed(0.7), ...shot }, { seed }), d, { quick });

describe('scanning square codes', { timeout: 60_000 }, () => {
  it('reads them drawn flat, at any turn, for both bit styles and through payloads', () => {
    for (const turn of [0, 0.3, Math.PI / 4, 2, 4.5]) {
      expect(scanDesign(rasterize(render(words, 0xc0ffe), { turn }), words).read).toEqual({ value: 0xc0ffe, err: 0 });
      expect(scanDesign(rasterize(render(text, 'RING'), { turn }), text).read).toEqual({ value: 'RING', err: 0 });
    }
  });

  it('reads an everyday shot at any spin, for many seeds', () => {
    for (let seed = 1; seed <= 6; seed++) {
      expect(scan(wordsPage, words, { spin: seed * 1.1 }, seed).read).toMatchObject({ value: 0x5eed1 });
      expect(scan(bytesPage, bytes, { spin: seed * 0.9 }, seed).read).toMatchObject({ value: 987654321 });
      expect(scan(textPage, text, { spin: seed * 0.7 }, seed).read).toMatchObject({ value: 'SQUARE' });
    }
  });

  it('reads at a slant, blurred, small in the frame, grainy and flat, as round codes do', () => {
    for (const [tilt, turn] of [[0.25, 0.4], [0.45, 2.2], [0.6, 4.1], [0.75, 5.3]]) {
      expect(scan(wordsPage, words, { tilt, turn, spin: turn }).read?.value).toBe(0x5eed1);
      expect(scan(bytesPage, bytes, { tilt, turn, spin: 1 - turn }).read?.value).toBe(987654321);
    }
    for (const blur of [1.5, 2.2, 3.2]) expect(scan(bytesPage, bytes, { blur, spin: blur }).read?.value).toBe(987654321);
    for (const band of [0.5, 0.38, 0.27, 0.95]) expect(scan(bytesPage, bytes, { size: framed(band), spin: band * 5 }).read?.value).toBe(987654321);
    expect(scan(bytesPage, bytes, { tilt: 0.3, turn: 1.3, blur: 1.8, contrast: 0.45, noise: 24, light: 0.5 }).read?.value).toBe(987654321);
  });

  it('finds the square where the shot put it: its middle, and its inner half-width in pixels', () => {
    for (const band of [0.45, 0.7, 0.9]) {
      const s = scan(wordsPage, words, { size: framed(band), spin: 0.3, tilt: 0, light: 0 });
      expect(s.ring!.x).toBeCloseTo(200, -0.5);
      expect(s.ring!.y).toBeCloseTo(200, -0.5);
      expect(s.ring!.r / ((band * 400) / 2 / SQUARE.outer)).toBeCloseTo(1, 1);
      expect(s.read?.value).toBe(0x5eed1);
    }
  });

  it('reads sharp corners and the roundest allowed', () => {
    for (const corner of [0, 0.6]) {
      const d: Design<number> = { ...bytes, anchor: { ...SQUARE, corner } as SquareAnchor };
      const page = picture(d, 424242);
      for (const [tilt, spin] of [[0, 0.5], [0.45, 2]]) expect(scan(page, d, { tilt, spin, turn: spin }).read?.value).toBe(424242);
    }
  });

  it('never reads a round code as a square one, or the other way round', () => {
    const round = <T>(d: Design<T>): Design<T> => ({ ...d, anchor: BAND });
    // A round band never fits as a square, whatever its layout. A square code seen by the round
    // scanner is any other code to it: its second mask keeps it from reading, as a strong code or
    // a payload check keeps any other design's code from reading. (A 20-bit word with no check can
    // misread any code that isn't its own, round or square, once in a while; ONE_WORD is one.)
    const pairs: [Pixels, Design<number> | Design<string>][] = [
      [picture(round(words), 0x5eed1), words],
      [picture(round(bytes), 987654321), bytes],
      [picture(round(text), 'SQUARE'), text],
      [bytesPage, round(bytes)],
      [textPage, round(text)],
    ];
    for (const [img, d] of pairs) {
      // Flat, and shot at a few slants, quick and with the full search.
      expect(scanDesign(img, d as Design<number>).read).toBeNull();
      for (let seed = 1; seed <= 3; seed++) {
        for (const quick of [true, false]) {
          const s = scan(img, d as Design<number>, { spin: seed, tilt: 0.2 * seed, turn: seed * 2 }, seed, quick);
          expect(s.read).toBeNull();
        }
      }
    }
  });
});
