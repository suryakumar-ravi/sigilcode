import { describe, expect, it } from 'vitest';

import {
  drawCanvas,
  numberPayload,
  rasterize,
  render,
  squareOutlines,
  squarePath,
  squareReach,
  toSvg,
  type Art,
  type CanvasLike,
  type Design,
  type Pixels,
  type Shape,
  type SquareAnchor,
} from './index.js';
import { BAND, BYTES, ONE_WORD, SQUARE } from './testkit/layouts.js';

const BLACK = '#000000';
/** Darkness 0–1 at a point in the code's units, in a picture of `size` px and the drawing's extent. */
const darkAt = (p: Pixels, extent: number, x: number, y: number) => {
  const k = p.width / (2 * extent);
  return 1 - p.data[(Math.floor((y + extent) * k) * p.width + Math.floor((x + extent) * k)) * 4] / 255;
};
const inkArea = (p: Pixels, extent: number) => {
  let s = 0;
  for (let i = 0; i < p.width * p.height; i++) s += 1 - p.data[i * 4] / 255;
  return (s * (2 * extent) ** 2) / (p.width * p.height);
};
/** A rounded square's area. */
const area = (h: number, c: number) => 4 * h * h - (4 - Math.PI) * c * c;

/** Black everywhere outside and in the middle: whatever survives the clips. */
const FLOOD: Art = {
  margin: 0.5,
  outside: (c) => [{ kind: 'rect', x: -c.extent, y: -c.extent, w: 2 * c.extent, h: 2 * c.extent, fill: BLACK, role: 'decoration' }],
  middle: () => [{ kind: 'rect', x: -1, y: -1, w: 2, h: 2, fill: BLACK, role: 'decoration' }],
};

describe('square anchors: shapes', () => {
  it('outlines: the band even all round, the clear middle the inner edge shrunk', () => {
    expect(squareOutlines(SQUARE)).toEqual({ inner: { h: 1, c: 0.3 }, outer: { h: 1.25, c: 0.55 }, clear: { h: 0.25, c: 0.075 } });
    expect(squareOutlines({ ...SQUARE, corner: 0 }).outer).toEqual({ h: 1.25, c: 0.25 });
    expect(squareReach({ h: 1, c: 0 })).toBeCloseTo(Math.SQRT2);
    expect(squareReach({ h: 1, c: 1 })).toBe(1);
    for (const bad of [{ corner: -0.1 }, { corner: 0.7 }, { outer: 1 }, { clear: 1 }, { clear: -0.2 }]) {
      expect(() => squareOutlines({ ...SQUARE, ...bad } as SquareAnchor)).toThrow(RangeError);
      expect(() => render({ layout: ONE_WORD, anchor: { ...SQUARE, ...bad } as SquareAnchor }, [1, 2, 3, 4, 5])).toThrow(RangeError);
    }
  });

  it('render: a square band with a hole, a square clear middle, the same dots', () => {
    const square = render({ layout: ONE_WORD, anchor: SQUARE }, [1, 2, 3, 4, 5]);
    const round = render({ layout: ONE_WORD, anchor: BAND }, [1, 2, 3, 4, 5]);
    expect(square.extent).toBeCloseTo(1.45);
    expect(square.shapes.map((s) => s.role).slice(0, 3)).toEqual(['paper', 'band', 'clear']);
    expect(square.shapes[1]).toEqual({ kind: 'square', h: 1.25, c: 0.55, hole: { h: 1, c: 0.3 }, fill: BLACK, role: 'band' });
    expect(square.shapes[2]).toEqual({ kind: 'square', h: 0.25, c: 0.075, fill: '#ffffff', role: 'clear' });
    const dots = (d: typeof square) => d.shapes.filter((s): s is Extract<Shape, { kind: 'circle' }> => s.role === 'dot');
    // The same slots, but a square code's bits carry a second mask: they differ from the round code's.
    expect(dots(square).map((s) => [s.x, s.y])).toEqual(dots(round).map((s) => [s.x, s.y]));
    const differ = dots(square).filter((s, i) => s.bit !== dots(round)[i].bit).length;
    expect(differ).toBeGreaterThan(15);
    expect(differ).toBeLessThan(45);
  });

  it('decoration is clipped to rounded squares: outside past the gap, inside the clear middle', () => {
    const out = render({ layout: ONE_WORD, anchor: SQUARE, art: FLOOD }, [1, 2, 3, 4, 5]);
    const deco = out.shapes.filter((s) => s.role === 'decoration');
    expect(deco.map((s) => s.clip)).toEqual([
      { r: 1.31, corner: expect.closeTo(0.61, 12), inside: false },
      { r: 0.25, corner: 0.075, inside: true },
    ]);
  });
});

describe('square anchors: drawn', () => {
  const plain: Design<number> = { layout: BYTES, anchor: SQUARE, payload: numberPayload(BYTES) };

  it('as SVG: the band as two rounded squares, even-odd; clips as rounded squares', () => {
    const svg = toSvg(render(plain, 42));
    expect(svg).toContain(`<path fill-rule="evenodd" d="${squarePath(0, 0, 1.25, 0.55)}${squarePath(0, 0, 1, 0.3)}" fill="#000000"/>`);
    expect(svg).toContain(`<path fill-rule="evenodd" d="${squarePath(0, 0, 0.25, 0.075)}" fill="#ffffff"/>`);
    expect(svg).not.toContain('<defs>');
    const flood = toSvg(render({ ...plain, art: FLOOD }, 42));
    expect(flood).toContain(`<clipPath id="c1"><path d="${squarePath(0, 0, 0.25, 0.075)}"/></clipPath>`);
    expect(flood).toContain(`${squarePath(0, 0, 1.31, 0.61)}"/></clipPath>`);
    expect(squarePath(0, 0, 1, 0.3)).toBe('M-0.7000 -1.0000h1.4000a0.3000 0.3000 0 0 1 0.3000 0.3000v1.4000a0.3000 0.3000 0 0 1 -0.3000 0.3000h-1.4000a0.3000 0.3000 0 0 1 -0.3000 -0.3000v-1.4000a0.3000 0.3000 0 0 1 0.3000 -0.3000z');
    expect(squarePath(1, 2, 0.5, 0)).toBe('M0.5000 1.5000h1.0000v1.0000h-1.0000z');
  });

  it('onto a canvas: corner arcs joined by straight sides, even-odd', () => {
    const calls: string[] = [];
    const ctx: CanvasLike = {
      fillStyle: '',
      save: () => calls.push('save'),
      restore: () => calls.push('restore'),
      translate: () => calls.push('translate'),
      scale: () => calls.push('scale'),
      beginPath: () => calls.push('begin'),
      moveTo: (x, y) => calls.push(`move ${x} ${y}`),
      rect: () => calls.push('rect'),
      arc: (x, y, r, a, b) => calls.push(`arc ${+x.toFixed(3)} ${+y.toFixed(3)} ${+r.toFixed(3)} ${+(a / Math.PI).toFixed(2)} ${+(b / Math.PI).toFixed(2)}`),
      fill: (...a) => calls.push(`fill ${a.length ? String(a[a.length - 1]) : ''} ${String(ctx.fillStyle)}`),
      clip: (rule) => calls.push(`clip ${String(rule)}`),
    };
    drawCanvas(ctx, render({ ...plain, art: FLOOD }, 42), { size: 300 });
    const band = calls.indexOf('fill evenodd #000000');
    expect(calls.slice(band - 10, band + 1)).toEqual([
      'move 1.25 0',
      'arc 0.7 0.7 0.55 0 0.5',
      'arc -0.7 0.7 0.55 0.5 1',
      'arc -0.7 -0.7 0.55 1 1.5',
      'arc 0.7 -0.7 0.55 1.5 2',
      'move 1 0',
      'arc 0.7 0.7 0.3 0 0.5',
      'arc -0.7 0.7 0.3 0.5 1',
      'arc -0.7 -0.7 0.3 1 1.5',
      'arc 0.7 -0.7 0.3 1.5 2',
      'fill evenodd #000000',
    ]);
    // The outside clip: the frame, less a rounded square.
    const clip = calls.indexOf('clip evenodd');
    expect(calls.slice(clip - 6, clip + 1)).toEqual(['rect', 'move 1.31 0', 'arc 0.7 0.7 0.61 0 0.5', 'arc -0.7 0.7 0.61 0.5 1', 'arc -0.7 -0.7 0.61 1 1.5', 'arc 0.7 -0.7 0.61 1.5 2', 'clip evenodd']);
  });

  it('as pixels: the band dark all round with rounded corners, the middle light', () => {
    const d = render({ layout: ONE_WORD, anchor: SQUARE }, [1, 2, 3, 4, 5]);
    const p = rasterize({ extent: d.extent, shapes: d.shapes.slice(0, 3) }, { size: 580 });
    const e = d.extent;
    for (let k = 0; k < 4; k++) {
      // Along each side, and into each corner past where a round band would end.
      const [ux, uy] = [[1, 0], [0, 1], [-1, 0], [0, -1]][k];
      expect(darkAt(p, e, 1.12 * ux, 1.12 * uy)).toBe(1);
      expect(darkAt(p, e, 0.9 * ux + 0.6 * uy, 0.9 * uy - 0.6 * ux)).toBe(0);
      const [cx, cy] = [[1, 1], [-1, 1], [-1, -1], [1, -1]][k];
      expect(darkAt(p, e, 1.05 * cx, 1.05 * cy)).toBe(1);
      expect(darkAt(p, e, 0.95 * cx, 0.95 * cy)).toBe(1); // inside a sharp corner: the inner edge is rounded
      expect(darkAt(p, e, 0.85 * cx, 0.85 * cy)).toBe(0);
      expect(darkAt(p, e, 1.2 * cx, 1.2 * cy)).toBe(0); // outside the outer edge's rounded corner
    }
    expect(darkAt(p, e, 0, 0)).toBe(0);
    expect(inkArea(p, e)).toBeCloseTo(area(1.25, 0.55) - area(1, 0.3), 2);
  });

  it('as pixels: decoration only past the gap and in the clear middle', () => {
    const d = render({ layout: ONE_WORD, anchor: SQUARE, art: FLOOD }, [1, 2, 3, 4, 5]);
    const shapes = d.shapes.filter((s) => s.role === 'decoration');
    const p = rasterize({ extent: d.extent, shapes }, { size: 700 });
    const e = d.extent;
    // Outside: everything in the frame but a rounded square 1.31 across with corner 0.61; inside: the clear middle.
    expect(inkArea(p, e)).toBeCloseTo((2 * e) ** 2 - area(1.31, 0.61) + area(0.25, 0.075), 2);
    expect(darkAt(p, e, 1.33, 0)).toBe(1);
    expect(darkAt(p, e, 1.29, 0)).toBe(0);
    expect(darkAt(p, e, 0.2, 0.2)).toBe(1);
    expect(darkAt(p, e, 0.24, 0.24)).toBe(0);
  });

  it('turned, it is the same picture turned', () => {
    const d = render(plain, 42);
    const a = rasterize(d, { size: 200, turn: Math.PI / 2 });
    const b = rasterize(d, { size: 200 });
    // A quarter turn clockwise: (x, y) in b lands on (S-1-y, x) in a.
    let off = 0;
    for (let y = 0; y < 200; y++) for (let x = 0; x < 200; x++) off += Math.abs(a.data[(x * 200 + (199 - y)) * 4] - b.data[(y * 200 + x) * 4]);
    expect(off / (200 * 200)).toBeLessThan(1);
  });
});
