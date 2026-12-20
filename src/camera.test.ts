import { describe, expect, it } from 'vitest';

import { EVERYDAY, numberPayload, rasterize, render, scanDesign, shoot, STILL, type Design, type Pixels, type Shot } from './index.js';
import { BAND, BYTES, ONE_WORD } from './testkit/layouts.js';

const words: Design<number> = { layout: ONE_WORD, anchor: BAND, payload: numberPayload(ONE_WORD) };
const bytes: Design<number> = { layout: BYTES, anchor: BAND, payload: numberPayload(BYTES) };
const drawn = render(words, 0x5eed1);
const page = rasterize(drawn, { size: 600 });
const bytePage = rasterize(render(bytes, 987654321), { size: 600 });
/** A shot's `size` for the band's outer edge to span `band` of the frame. */
const framed = (band: number) => (band * drawn.extent) / BAND.outer;
const reads = (shot: Partial<Shot>, seed = 1, img = page, d = words) => scanDesign(shoot(img, { ...EVERYDAY, ...shot }, { seed }), d, { quick: true });

const grey = (p: Pixels, x: number, y: number) => {
  const k = (Math.round(y) * p.width + Math.round(x)) * 4;
  return 0.299 * p.data[k] + 0.587 * p.data[k + 1] + 0.114 * p.data[k + 2];
};
const stats = (p: Pixels, x0: number, y0: number, w: number, h: number) => {
  const v: number[] = [];
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) v.push(grey(p, x, y));
  const mean = v.reduce((s, a) => s + a, 0) / v.length;
  return { mean, sd: Math.sqrt(v.reduce((s, a) => s + (a - mean) ** 2, 0) / v.length) };
};

describe('shooting a code with a simulated phone camera', () => {
  it('a still shot is the picture, scaled into the frame', () => {
    const p = shoot(page, { ...STILL, size: 1 }, { size: 300 });
    expect([p.width, p.height]).toEqual([300, 300]);
    // The centre, the band and the paper outside, where the source has them.
    expect(grey(p, 150, 150)).toBeGreaterThan(250);
    expect(grey(p, 150 + 1.12 * (150 / drawn.extent), 150)).toBeLessThan(5);
    expect(grey(p, 2, 2)).toBeGreaterThan(250);
    // Smaller in the frame, the page carries on round it.
    expect(grey(shoot(page, { size: 0.5 }, { size: 300 }), 10, 150)).toBeGreaterThan(250);
  });

  it('is the same for the same seed, and grain differs between seeds', () => {
    const a = shoot(page, { ...EVERYDAY, glare: 0.6 }, { seed: 7 });
    const b = shoot(page, { ...EVERYDAY, glare: 0.6 }, { seed: 7 });
    const c = shoot(page, { ...EVERYDAY, glare: 0.6 }, { seed: 8 });
    expect(Array.from(a.data)).toEqual(Array.from(b.data));
    expect(Array.from(a.data)).not.toEqual(Array.from(c.data));
  });

  it('reads an everyday shot of a plain design, at any spin, for many seeds', () => {
    for (let seed = 1; seed <= 6; seed++) {
      expect(reads({ spin: seed * 1.1, size: framed(0.7) }, seed).read).toMatchObject({ value: 0x5eed1 });
      expect(reads({ spin: seed * 0.9, size: framed(0.7) }, seed, bytePage, bytes).read).toMatchObject({ value: 987654321 });
    }
  });

  it('finds the ring where the shot put it', () => {
    for (const band of [0.45, 0.7, 0.9]) {
      const s = reads({ size: framed(band), spin: 0.3 });
      // Inner radius: the band's outer edge spans band × 400 px, and is BAND.outer inner radii.
      expect(s.ring!.x).toBeCloseTo(200, -0.5);
      expect(s.ring!.y).toBeCloseTo(200, -0.5);
      expect(s.ring!.r / ((band * 400) / 2 / BAND.outer)).toBeCloseTo(1, 1);
      expect(s.read?.value).toBe(0x5eed1);
    }
  });

  it('reads at the levels real phone cameras read at', () => {
    for (const [tilt, turn] of [[0.25, 0.4], [0.35, 2.2], [0.45, 4.1]]) expect(reads({ tilt, turn, size: framed(0.7) }).read?.value).toBe(0x5eed1);
    expect(reads({ tilt: 0.3, turn: 1.3, blur: 1.8, contrast: 0.6, noise: 10, light: 0.35, size: framed(0.7) }).read?.value).toBe(0x5eed1);
    for (const band of [0.4, 0.95]) expect(reads({ size: framed(band) }).read?.value).toBe(0x5eed1);
  });

  it('sees the ring when it is too blurred to read', () => {
    const s = reads({ size: framed(0.35), blur: 4 });
    expect(s.read).toBeNull();
    expect(s.ring).not.toBeNull();
    expect(s.ring!.x).toBeCloseTo(200, -1);
  });

  it('each fault does what it says', () => {
    const at = (shot: Partial<Shot>, seed = 1) => shoot(page, { size: 1, ...shot }, { size: 300, seed });
    const plain = at({});
    // Contrast pulls paper and ink towards grey.
    const washed = at({ contrast: 0.5 });
    expect(grey(washed, 2, 2) - grey(washed, 150 + 1.12 * (150 / drawn.extent), 150)).toBeCloseTo(127.5, -1);
    // Uneven light: brighter on one side.
    const lit = at({ light: 0.4, contrast: 0.5 });
    expect(grey(lit, 298, 2)).toBeGreaterThan(grey(lit, 2, 2) + 40);
    // Grain: each channel's standard deviation about half the level (grey mixes three, so less).
    expect(stats(at({ noise: 20, contrast: 0.5 }), 0, 0, 30, 30).sd).toBeCloseTo(10 * Math.hypot(0.299, 0.587, 0.114), 0);
    // Blur softens the band's edge.
    const edge = (p: Pixels) => Math.max(...Array.from({ length: 40 }, (_, i) => Math.abs(grey(p, 150 + 100 + i, 150) - grey(p, 151 + 100 + i, 150))));
    expect(edge(at({ blur: 2 }))).toBeLessThan(edge(plain) / 2);
    // Dim: darker paper, more grain.
    const dim = stats(at({ dim: 0.75 }), 0, 0, 30, 30);
    expect(dim.mean).toBeLessThan(255 * 0.5);
    expect(dim.sd).toBeGreaterThan(stats(plain, 0, 0, 30, 30).sd + 3);
    // Glare: a washed-out spot over the code, so the band is lighter somewhere.
    const band = (p: Pixels) => Math.max(...Array.from({ length: 64 }, (_, i) => grey(p, 150 + 112 * (150 / 145) * Math.cos(i / 10.2), 150 + 112 * (150 / 145) * Math.sin(i / 10.2))));
    expect(band(plain)).toBeLessThan(10);
    expect(band(at({ glare: 0.9 }))).toBeGreaterThan(60);
    // Spin turns the code clockwise in the frame: a dot moves with it.
    const dot = drawn.shapes.find((s) => s.kind === 'circle' && s.role === 'dot' && s.bit === 1)!;
    if (dot.kind !== 'circle') throw new Error('a dot');
    const k = 150 / drawn.extent;
    expect(grey(plain, 150 + dot.x * k, 150 + dot.y * k)).toBeLessThan(60);
    const spun = at({ spin: Math.PI / 2 });
    expect(grey(spun, 150 - dot.y * k, 150 + dot.x * k)).toBeLessThan(60);
  });
});
