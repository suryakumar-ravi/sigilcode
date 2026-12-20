import { describe, expect, it } from 'vitest';

import { circlePath, rasterize, render, type Drawing, type Pixels, type Shape } from './index.js';
import { BAND, BYTES, ONE_WORD } from './testkit/layouts.js';

const BLACK = '#000000';
const page = (shapes: Shape[], extent = 1): Drawing => ({ extent, shapes: [{ kind: 'rect', x: -extent, y: -extent, w: 2 * extent, h: 2 * extent, fill: '#ffffff', role: 'paper' }, ...shapes] });
/** Darkness 0–1 at a pixel. */
const dark = (p: Pixels, x: number, y: number) => 1 - p.data[(Math.round(y) * p.width + Math.round(x)) * 4] / 255;
/** How many pixels' worth of ink: the darkness summed. */
const ink = (p: Pixels) => {
  let s = 0;
  for (let i = 0; i < p.width * p.height; i++) s += 1 - p.data[i * 4] / 255;
  return s;
};
type Bare<S> = S extends Shape ? Omit<S, 'role' | 'fill'> & { fill?: string } : never;
const deco = (s: Bare<Shape>): Shape => ({ fill: BLACK, role: 'decoration', ...s }) as Shape;

describe('rasterize', () => {
  it('fills the frame with the extent, centre in the middle, alpha opaque', () => {
    const p = rasterize(page([deco({ kind: 'circle', x: 0, y: 0, r: 0.5 })]), { size: 100 });
    expect([p.width, p.height, p.data.length]).toEqual([100, 100, 40000]);
    expect(dark(p, 50, 50)).toBe(1);
    expect(dark(p, 50, 23)).toBe(0);
    expect(dark(p, 50, 26.5)).toBe(1);
    expect(p.data[3]).toBe(255);
    // A disc of radius 25 px: its area to within a pixel's worth or two.
    expect(ink(p)).toBeCloseTo(Math.PI * 625, -1);
  });

  it('smooths edges: a pixel half covered is half dark', () => {
    const p = rasterize(page([deco({ kind: 'rect', x: -1, y: -1, w: 1.01, h: 2 })]), { size: 100 });
    expect(dark(p, 50, 30)).toBeCloseTo(0.5, 1);
    expect(dark(p, 49, 30)).toBe(1);
    expect(dark(p, 51, 30)).toBe(0);
  });

  it('draws annuli, rects and every kind of clip', () => {
    const p = rasterize(
      page([
        deco({ kind: 'annulus', r0: 0.5, r1: 0.8 }),
        deco({ kind: 'rect', x: -1, y: -1, w: 2, h: 0.2, clip: { r: 0.9, inside: false } }),
        deco({ kind: 'circle', x: 0, y: 0, r: 0.4, clip: { x: 0.4, y: 0, r: 0.4, inside: true } }),
      ]),
      { size: 200 },
    );
    expect(dark(p, 100, 100 - 65)).toBe(1); // the band
    expect(dark(p, 100 + 30, 100)).toBe(1); // where the two discs meet
    expect(dark(p, 100 - 30, 100)).toBe(0); // the disc outside its clip
    expect(dark(p, 2, 5)).toBe(1); // the strip, outside its clip circle
    expect(dark(p, 100, 15)).toBe(0); // the strip, inside it
  });

  it('fills paths non-zero: a star crossing itself is solid, a hole drawn the other way is a hole', () => {
    const star = Array.from({ length: 5 }, (_, i) => {
      const t = -Math.PI / 2 + (i * 4 * Math.PI) / 5;
      return `${i ? 'L' : 'M'}${0.9 * Math.cos(t)} ${0.9 * Math.sin(t)}`;
    }).join('') + 'Z';
    const p = rasterize(page([deco({ kind: 'path', d: star })]), { size: 200 });
    expect(dark(p, 100, 100)).toBe(1);
    // Two squares the same way round both fill; the inner one the other way round cuts a hole.
    const same = rasterize(page([deco({ kind: 'path', d: 'M-.8-.8H.8V.8H-.8ZM-.3-.3H.3V.3H-.3Z' })]), { size: 200 });
    const hole = rasterize(page([deco({ kind: 'path', d: 'M-.8-.8H.8V.8H-.8ZM-.3-.3V.3H.3V-.3Z' })]), { size: 200 });
    expect(dark(same, 100, 100)).toBe(1);
    expect(dark(hole, 100, 100)).toBe(0);
    expect(dark(hole, 100, 40)).toBe(1);
    // Arcs in paths: the same disc as a circle shape.
    const arcs = rasterize(page([deco({ kind: 'path', d: circlePath(0.2, -0.1, 0.5) })]), { size: 200 });
    const disc = rasterize(page([deco({ kind: 'circle', x: 0.2, y: -0.1, r: 0.5 })]), { size: 200 });
    expect(Math.abs(ink(arcs) - ink(disc))).toBeLessThan(10);
  });

  it('turns the drawing clockwise about its centre', () => {
    const bar = page([deco({ kind: 'rect', x: 0.2, y: -0.1, w: 0.7, h: 0.2 })]);
    expect(dark(rasterize(bar, { size: 100 }), 80, 50)).toBe(1);
    const turned = rasterize(bar, { size: 100, turn: Math.PI / 2 });
    expect(dark(turned, 80, 50)).toBe(0);
    expect(dark(turned, 50, 80)).toBe(1);
  });

  it('paints in order, colours as given', () => {
    const p = rasterize(page([deco({ kind: 'circle', x: 0, y: 0, r: 0.5, fill: '#ff0000' }), deco({ kind: 'circle', x: 0, y: 0, r: 0.2, fill: '#00f' })]), { size: 100 });
    const at = (x: number, y: number) => [0, 1, 2].map((i) => p.data[(y * 100 + x) * 4 + i]);
    expect(at(50, 50)).toEqual([0, 0, 255]);
    expect(at(50, 35)).toEqual([255, 0, 0]);
    expect(at(2, 2)).toEqual([255, 255, 255]);
  });

  it('a rendered code: its dots where the layout puts them', () => {
    const drawn = render({ layout: ONE_WORD, anchor: BAND }, [1, 2, 3, 4, 5]);
    const p = rasterize(drawn, { size: 290 });
    const k = 290 / (2 * drawn.extent);
    for (const s of drawn.shapes)
      if (s.kind === 'circle' && s.role === 'dot') expect(dark(p, 145 + s.x * k, 145 + s.y * k)).toBeGreaterThan(0.9);
    expect(dark(p, 145, 145)).toBe(0);
    expect(dark(p, 145 + 1.12 * k, 145)).toBe(1);
  });

  it('is quick enough to render many codes', () => {
    const drawn = render({ layout: BYTES, anchor: BAND }, [1, 2, 3, 4, 5, 6]);
    const t = Date.now();
    for (let i = 0; i < 5; i++) rasterize(drawn, { size: 600 });
    expect((Date.now() - t) / 5).toBeLessThan(150);
  });
});
