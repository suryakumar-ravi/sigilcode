// A rendered drawing as pixels, with no canvas: every shape and clip render()
// makes, paths of any SVG path data, filled non-zero. Each pixel row is
// sampled at a few heights and each sample row covered exactly across, so
// edges come out smooth.

import type { Clip, Drawing, Shape } from './design.js';
import { flattenPath } from './path.js';
import type { Pixels } from './scan.js';
import { squarePath } from './svg.js';

/** How `rasterize` draws a code as pixels. */
export interface RasterOptions {
  /** Pixels across (and down; for a drawing with a view, along its longer side); 400 unless given. */
  size?: number;
  /** Turns the drawing clockwise by this many radians about its centre. */
  turn?: number;
  /** Sample rows per pixel row; 4 unless given. */
  rows?: number;
}

type Span = [number, number];
interface Edge {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  dir: number;
}

/** How one shape covers a sample row: its spans, in pixels, sorted and apart. */
type Cover = (y: number) => Span[];

function rgb(hex: string): [number, number, number] {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex);
  if (!m) throw new RangeError(`"${hex}" is not a #rgb or #rrggbb colour`);
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
}

const circleSpan = (cx: number, cy: number, r: number, y: number): Span[] => {
  const dy = y - cy;
  if (dy * dy >= r * r) return [];
  const h = Math.sqrt(r * r - dy * dy);
  return [[cx - h, cx + h]];
};

/** Where a non-zero fill of these edges covers the row. */
function fillSpans(edges: Edge[], y: number): Span[] {
  const hits: [number, number][] = [];
  for (const e of edges) if (y >= e.y0 && y < e.y1) hits.push([e.x0 + ((y - e.y0) * (e.x1 - e.x0)) / (e.y1 - e.y0), e.dir]);
  if (hits.length < 2) return [];
  hits.sort((a, b) => a[0] - b[0]);
  const out: Span[] = [];
  let wind = 0;
  let from = 0;
  for (const [x, dir] of hits) {
    const was = wind;
    wind += dir;
    if (!was && wind) from = x;
    else if (was && !wind && x > from) out.push([from, x]);
  }
  return out;
}

const intersect = (a: Span[], b: Span[]): Span[] => {
  const out: Span[] = [];
  for (const [a0, a1] of a)
    for (const [b0, b1] of b) {
      const lo = Math.max(a0, b0);
      const hi = Math.min(a1, b1);
      if (hi > lo) out.push([lo, hi]);
    }
  return out;
};

const subtract = (a: Span[], b: Span[]): Span[] => {
  let out = a;
  for (const [b0, b1] of b) {
    const next: Span[] = [];
    for (const [a0, a1] of out) {
      if (b1 <= a0 || b0 >= a1) next.push([a0, a1]);
      else {
        if (b0 > a0) next.push([a0, b0]);
        if (b1 < a1) next.push([b1, a1]);
      }
    }
    out = next;
  }
  return out;
};

/** Polygons filled non-zero, in drawing units mapped to pixels by px: how they cover each row, and from where to where. */
function polygonCover(polys: [number, number][][], px: (x: number, y: number) => [number, number]): { cover: Cover; y0: number; y1: number } {
  const edges: Edge[] = [];
  for (const poly of polys)
    for (let i = 0; i < poly.length; i++) {
      const [ax, ay] = px(...poly[i]);
      const [bx, by] = px(...poly[(i + 1) % poly.length]);
      if (ay === by) continue;
      edges.push(ay < by ? { x0: ax, y0: ay, x1: bx, y1: by, dir: 1 } : { x0: bx, y0: by, x1: ax, y1: ay, dir: -1 });
    }
  return { cover: (y) => fillSpans(edges, y), y0: Math.min(...edges.map((g) => g.y0)), y1: Math.max(...edges.map((g) => g.y1)) };
}

/**
 * Draws `drawing` as a picture: a square one with its extent filling the
 * frame, or, for a drawing with a view, that box, its longer side `size`
 * pixels across.
 */
export function rasterize(drawing: Drawing, opt: RasterOptions = {}): Pixels {
  const S = Math.round(opt.size ?? 400);
  if (!(S >= 1)) throw new RangeError(`a picture must be at least 1 px across, not ${opt.size}`);
  const rows = Math.max(1, Math.round(opt.rows ?? 4));
  const e = drawing.extent;
  const v = drawing.view;
  const k = v ? S / Math.max(v.w, v.h) : S / (2 * e);
  const W = v ? Math.max(1, Math.round(v.w * k)) : S;
  const H = v ? Math.max(1, Math.round(v.h * k)) : S;
  // The frame's centre, and its half-width and half-height, in drawing units.
  const cx = v ? v.x + v.w / 2 : 0;
  const cy = v ? v.y + v.h / 2 : 0;
  const hx = v ? W / (2 * k) : e;
  const hy = v ? H / (2 * k) : e;
  const ct = Math.cos(opt.turn ?? 0);
  const st = Math.sin(opt.turn ?? 0);
  // Drawing units to pixels, turned about the frame's centre.
  const px = (x: number, y: number): [number, number] => [((x - cx) * ct - (y - cy) * st + hx) * k, ((x - cx) * st + (y - cy) * ct + hy) * k];
  const tolerance = 0.02 / k;

  const shapes: { cover: Cover; y0: number; y1: number; c: [number, number, number] }[] = [];
  for (const s of drawing.shapes) {
    let cover: Cover;
    let y0: number;
    let y1: number;
    const polygon = (polys: [number, number][][]) => {
      const p = polygonCover(polys, px);
      y0 = p.y0;
      y1 = p.y1;
      cover = p.cover;
    };
    switch (s.kind) {
      case 'rect':
        polygon([[[s.x, s.y], [s.x + s.w, s.y], [s.x + s.w, s.y + s.h], [s.x, s.y + s.h]]]);
        break;
      case 'circle': {
        const [cx, cy] = px(s.x, s.y);
        const r = s.r * k;
        y0 = cy - r;
        y1 = cy + r;
        cover = (y) => circleSpan(cx, cy, r, y);
        break;
      }
      case 'annulus': {
        const [cx, cy] = px(0, 0);
        const r0 = s.r0 * k;
        const r1 = s.r1 * k;
        y0 = cy - r1;
        y1 = cy + r1;
        cover = (y) => subtract(circleSpan(cx, cy, r1, y), circleSpan(cx, cy, r0, y));
        break;
      }
      case 'square': {
        const outer = polygonCover(flattenPath(squarePath(0, 0, s.h, s.c), tolerance), px);
        const hole = s.hole ? polygonCover(flattenPath(squarePath(0, 0, s.hole.h, s.hole.c), tolerance), px) : null;
        y0 = outer.y0;
        y1 = outer.y1;
        cover = hole ? (y) => subtract(outer.cover(y), hole.cover(y)) : outer.cover;
        break;
      }
      case 'path':
        polygon(flattenPath(s.d, tolerance));
        break;
    }
    if (!Number.isFinite(y0!) || y1! <= y0!) continue;
    if (s.clip) {
      const c: Clip = s.clip;
      const inner = cover!;
      let clip: Cover;
      let top: number;
      let bottom: number;
      if (c.corner == null) {
        const [cx, cy] = px(c.x ?? 0, c.y ?? 0);
        const r = c.r * k;
        top = cy - r;
        bottom = cy + r;
        clip = (y) => circleSpan(cx, cy, r, y);
      } else {
        const p = polygonCover(flattenPath(squarePath(c.x ?? 0, c.y ?? 0, c.r, c.corner), tolerance), px);
        top = p.y0;
        bottom = p.y1;
        clip = p.cover;
      }
      if (c.inside) {
        y0 = Math.max(y0!, top);
        y1 = Math.min(y1!, bottom);
        cover = (y) => intersect(inner(y), clip(y));
      } else cover = (y) => subtract(inner(y), clip(y));
    }
    shapes.push({ cover: cover!, y0: y0!, y1: y1!, c: rgb((s as Shape).fill) });
  }

  const img = new Float32Array(W * H * 3).fill(255);
  const cov = new Float32Array(W + 1);
  for (const { cover, y0, y1, c } of shapes) {
    const r0 = Math.max(0, Math.floor(y0));
    const r1 = Math.min(H, Math.ceil(y1));
    for (let py = r0; py < r1; py++) {
      let lo = W;
      let hi = -1;
      for (let j = 0; j < rows; j++) {
        for (const [a0, a1] of cover(py + (j + 0.5) / rows)) {
          const a = Math.max(0, a0);
          const b = Math.min(W, a1);
          if (b <= a) continue;
          const x0 = Math.floor(a);
          const x1 = Math.min(W - 1, Math.ceil(b) - 1);
          for (let x = x0; x <= x1; x++) cov[x] += (Math.min(b, x + 1) - Math.max(a, x)) / rows;
          if (x0 < lo) lo = x0;
          if (x1 > hi) hi = x1;
        }
      }
      for (let x = lo; x <= hi; x++) {
        const f = Math.min(1, cov[x]);
        cov[x] = 0;
        if (f <= 0) continue;
        const at = (py * W + x) * 3;
        for (let i = 0; i < 3; i++) img[at + i] += (c[i] - img[at + i]) * f;
      }
    }
  }
  const data = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    data[i * 4] = img[i * 3];
    data[i * 4 + 1] = img[i * 3 + 1];
    data[i * 4 + 2] = img[i * 3 + 2];
    data[i * 4 + 3] = 255;
  }
  return { width: W, height: H, data };
}
