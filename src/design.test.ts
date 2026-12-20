import { describe, expect, it } from 'vitest';

import { circlePath, drawCanvas, numberPayload, render, scanDesign, textPayload, toSvg, BASE32, type Art, type CanvasLike, type Design, type Shape } from './index.js';
import { BAND, BYTES, ONE_WORD, TONE_BYTES } from './testkit/layouts.js';
import { rasterize } from './testkit/raster.js';

const star = (cx: number, cy: number, r: number): string => {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const t = (Math.PI * i) / 5;
    const q = i % 2 ? r * 0.45 : r;
    pts.push(`${i ? 'L' : 'M'}${cx + q * Math.cos(t)} ${cy + q * Math.sin(t)}`);
  }
  return pts.join('') + 'Z';
};

/** Busy art: dark stars round the band (one touching it), a face in the middle, square dots. */
const BUSY: Art = {
  paper: '#fdf6e3',
  ink: '#1b1f3a',
  margin: 0.45,
  outside: (c) => Array.from({ length: 9 }, (_, i): Shape => {
    const t = (2 * Math.PI * i) / 9;
    const r = i ? c.anchor.outer + 0.22 : c.anchor.outer + 0.08;
    return { kind: 'path', d: star(r * Math.cos(t), r * Math.sin(t), 0.16), fill: '#7a1f1f', role: 'decoration' };
  }),
  middle: () => [
    { kind: 'circle', x: 0, y: 0, r: 0.5, fill: '#e0a030', role: 'decoration' },
    { kind: 'circle', x: -0.1, y: -0.06, r: 0.035, fill: '#000000', role: 'decoration' },
    { kind: 'circle', x: 0.1, y: -0.06, r: 0.035, fill: '#000000', role: 'decoration' },
  ],
  dot: (s) => [{ kind: 'path', d: `M${s.x - s.r} ${s.y - s.r}L${s.x + s.r} ${s.y - s.r}L${s.x + s.r} ${s.y + s.r}L${s.x - s.r} ${s.y + s.r}Z`, fill: '#ff00ff', role: 'dot' }],
};

describe('designs', () => {
  it('render: paper, band, clear middle and one dot per slot, in order', () => {
    const d: Design = { layout: ONE_WORD, anchor: BAND };
    const out = render(d, [1, 2, 3, 4, 5]);
    expect(out.extent).toBeCloseTo(1.45);
    expect(out.shapes.map((s) => s.role).slice(0, 3)).toEqual(['paper', 'band', 'clear']);
    const dots = out.shapes.filter((s) => s.role === 'dot');
    expect(dots).toHaveLength(60);
    expect(dots.every((s) => s.fill === '#000000')).toBe(true);
    expect(out.shapes[1]).toMatchObject({ kind: 'annulus', r0: 1, r1: 1.25 });
  });

  it('plain art scans back, for both bit styles and through a payload', () => {
    const num: Design<number> = { layout: ONE_WORD, anchor: BAND, payload: numberPayload(ONE_WORD) };
    expect(scanDesign(rasterize(render(num, 0xc0ffe), { turn: 0.6 }), num).read).toEqual({ value: 0xc0ffe, err: 0 });
    const text: Design<string> = { layout: TONE_BYTES, anchor: BAND, payload: textPayload(TONE_BYTES, BASE32, { check: 8 }) };
    const drawn = render(text, 'RING');
    // Tone 0s are left out unless the art gives them a light colour.
    expect(drawn.shapes.filter((s) => s.role === 'dot').length).toBeLessThan(128);
    expect(scanDesign(rasterize(drawn, { turn: 2 }), text).read).toEqual({ value: 'RING', err: 0 });
    const lit = render({ ...text, art: { light: '#d8d8d8' } }, 'RING');
    expect(lit.shapes.filter((s) => s.role === 'dot')).toHaveLength(128);
    expect(scanDesign(rasterize(lit, { turn: 4 }), text).read).toEqual({ value: 'RING', err: 0 });
  });

  it('decoration stays out of the slots, so busy art still scans', () => {
    const d: Design<number> = { layout: BYTES, anchor: BAND, art: BUSY, payload: numberPayload(BYTES) };
    const out = render(d, 123456789);
    // Decoration is clipped clear of the band and to the middle; dots keep the ink whatever the art says.
    const deco = out.shapes.filter((s) => s.role === 'decoration');
    expect(deco.filter((s) => s.clip?.inside === false).every((s) => s.clip!.r > BAND.outer)).toBe(true);
    expect(deco.filter((s) => s.clip?.inside).every((s) => s.clip!.r === BAND.clear)).toBe(true);
    expect(out.shapes.filter((s) => s.role === 'dot').every((s) => s.fill === '#1b1f3a' && s.clip?.inside)).toBe(true);
    for (const turn of [0.3, 3.5]) expect(scanDesign(rasterize(out, { turn, size: 400 }), d).read).toEqual({ value: 123456789, err: 0 });
  });

  it('refuses colours that would not scan', () => {
    const d: Design = { layout: ONE_WORD, anchor: BAND };
    expect(() => render({ ...d, art: { ink: '#999999' } }, [1, 2, 3, 4, 5])).toThrow(RangeError);
    expect(() => render({ ...d, art: { ink: '#fff', paper: '#000' } }, [1, 2, 3, 4, 5])).toThrow(RangeError);
    expect(() => render({ ...d, art: { ink: 'navy' } }, [1, 2, 3, 4, 5])).toThrow(RangeError);
    expect(() => render({ layout: TONE_BYTES, anchor: BAND, art: { light: '#808080' } }, [1, 2, 3, 4, 5, 6])).toThrow(RangeError);
    expect(() => render({ ...d, art: { ink: '#203040', paper: '#f0e8d0' } }, [1, 2, 3, 4, 5])).not.toThrow();
  });
});

describe('drawing a design', () => {
  const out = render({ layout: ONE_WORD, anchor: BAND, art: BUSY }, [1, 2, 3, 4, 5]);

  it('as SVG', () => {
    const svg = toSvg(out, { size: 200, title: 'a <code>' });
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1.7 -1.7 3.4 3.4" width="200" height="200">')).toBe(true);
    expect(svg).toContain('<title>a &lt;code></title>');
    expect(svg.match(/<clipPath /g)).toHaveLength(2 + 60);
    expect(svg.match(/clip-path="url\(#c0\)"/g)).toHaveLength(9);
    expect(svg).toContain(`d="${circlePath(0, 0, 1.25)}${circlePath(0, 0, 1)}"`);
    expect(svg.endsWith('</svg>')).toBe(true);
    const plain = toSvg(render({ layout: ONE_WORD, anchor: BAND }, [1, 2, 3, 4, 5]));
    expect(plain).not.toContain('<defs>');
    expect(plain.match(/<circle /g)).toHaveLength(61);
  });

  it('onto a canvas', () => {
    const calls: string[] = [];
    const paths: string[] = [];
    const ctx: CanvasLike = {
      fillStyle: '',
      save: () => calls.push('save'),
      restore: () => calls.push('restore'),
      translate: (x, y) => calls.push(`translate ${x} ${y}`),
      scale: (x) => calls.push(`scale ${x.toFixed(3)}`),
      beginPath: () => calls.push('begin'),
      moveTo: () => calls.push('move'),
      rect: () => calls.push('rect'),
      arc: () => calls.push('arc'),
      fill: (...a) => calls.push(`fill ${a.length ? String(a[a.length - 1]) : ''} ${String(ctx.fillStyle)}`),
      clip: (rule) => calls.push(`clip ${String(rule)}`),
    };
    drawCanvas(ctx, out, { size: 340, x: 10, y: 20, makePath: (d) => (paths.push(d), 'path') });
    expect(calls.slice(0, 3)).toEqual(['save', 'translate 180 190', 'scale 100.000']);
    expect(calls).toContain('fill evenodd #1b1f3a');
    expect(calls.filter((c) => c.startsWith('clip'))).toHaveLength(9 + 3 + 60);
    expect(paths).toHaveLength(9 + 60);
    expect(calls.filter((c) => c === 'save').length).toBe(calls.filter((c) => c === 'restore').length);
    expect(() => drawCanvas(ctx, out, { size: 10, makePath: undefined })).toThrow(/Path2D/);
  });
});
