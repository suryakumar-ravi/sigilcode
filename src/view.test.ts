// Drawings with a view: SVG, pixels and canvas frame that box, not ±extent.

import { describe, expect, it } from 'vitest';

import { drawCanvas, rasterize, toSvg, type CanvasLike, type Drawing } from './index.js';

const strip: Drawing = {
  extent: 100,
  view: { x: 0, y: 0, w: 200, h: 100 },
  shapes: [{ kind: 'circle', x: 150, y: 50, r: 20, fill: '#000000', role: 'dot' }],
};

describe('a drawing with a view', () => {
  it('is drawn as that box in SVG', () => {
    const svg = toSvg(strip, { size: 400 });
    expect(svg).toContain('viewBox="0 0 200 100" width="400" height="200"');
  });

  it('is drawn as that box in pixels, its longer side the size asked for', () => {
    const img = rasterize(strip, { size: 200 });
    expect([img.width, img.height]).toEqual([200, 100]);
    const at = (x: number, y: number) => img.data[(y * img.width + x) * 4];
    expect(at(150, 50)).toBe(0);
    expect(at(50, 50)).toBe(255);
  });

  it('turns about the middle of the box', () => {
    const img = rasterize(strip, { size: 200, turn: Math.PI });
    const at = (x: number, y: number) => img.data[(y * img.width + x) * 4];
    expect(at(50, 50)).toBe(0);
    expect(at(150, 50)).toBe(255);
  });

  it('is drawn as that box on a canvas', () => {
    const calls: string[] = [];
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (_, k) => (k === 'fillStyle' ? '' : (...a: unknown[]) => calls.push(`${String(k)}(${a.join(',')})`)),
      set: () => true,
    }) as unknown as CanvasLike;
    drawCanvas(ctx, strip, { size: 400, x: 10, y: 20 });
    expect(calls).toContain('translate(10,20)');
    expect(calls).toContain('scale(2,2)');
    expect(calls).toContain(`arc(150,50,20,0,${2 * Math.PI})`);
  });
});
