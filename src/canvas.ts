// Drawing a rendered code onto a 2D canvas: a browser's, or anything with
// the same few calls.

import type { Clip, Drawing, Shape } from './design.js';

/** The canvas calls the drawer uses: a CanvasRenderingContext2D has them all. */
export interface CanvasLike {
  fillStyle: unknown;
  save(): void;
  restore(): void;
  translate(x: number, y: number): void;
  scale(x: number, y: number): void;
  beginPath(): void;
  moveTo(x: number, y: number): void;
  rect(x: number, y: number, w: number, h: number): void;
  arc(x: number, y: number, r: number, start: number, end: number, anticlockwise?: boolean): void;
  fill(...args: unknown[]): void;
  clip(...args: unknown[]): void;
}

/** Where and how big `drawCanvas` draws a code. */
export interface CanvasDrawOptions {
  /** Pixels across; the drawing fills a square this size (for a drawing with a view, that box, its longer side this size). */
  size: number;
  /** Where its top-left corner goes; 0,0 unless given. */
  x?: number;
  y?: number;
  /** Builds a path object from SVG path data, for path shapes; the global Path2D unless given. */
  makePath?: (d: string) => unknown;
}

const TAU = 2 * Math.PI;

/** Draws a rendered code onto a canvas. */
export function drawCanvas(ctx: CanvasLike, drawing: Drawing, opt: CanvasDrawOptions): void {
  const e = drawing.extent;
  const v = drawing.view;
  const k = opt.size / (v ? Math.max(v.w, v.h) : 2 * e);
  const P = (globalThis as { Path2D?: new (d: string) => unknown }).Path2D;
  const makePath = opt.makePath ?? (P ? (d: string) => new P(d) : null);
  ctx.save();
  if (v) {
    ctx.translate((opt.x ?? 0) - v.x * k, (opt.y ?? 0) - v.y * k);
  } else ctx.translate((opt.x ?? 0) + opt.size / 2, (opt.y ?? 0) + opt.size / 2);
  ctx.scale(k, k);
  for (const s of drawing.shapes) {
    ctx.save();
    if (s.clip) clipTo(ctx, s.clip, e);
    ctx.fillStyle = s.fill;
    fillShape(ctx, s, makePath);
    ctx.restore();
  }
  ctx.restore();
}

/** A rounded square round cx,cy as a closed subpath: four corner arcs, which the canvas joins with straight sides. */
function squareTo(ctx: CanvasLike, cx: number, cy: number, h: number, c: number): void {
  const a = h - c;
  ctx.moveTo(cx + h, cy);
  ctx.arc(cx + a, cy + a, c, 0, TAU / 4);
  ctx.arc(cx - a, cy + a, c, TAU / 4, TAU / 2);
  ctx.arc(cx - a, cy - a, c, TAU / 2, (3 * TAU) / 4);
  ctx.arc(cx + a, cy - a, c, (3 * TAU) / 4, TAU);
}

function clipTo(ctx: CanvasLike, c: Clip, e: number): void {
  ctx.beginPath();
  if (!c.inside) ctx.rect(-2 * e, -2 * e, 4 * e, 4 * e);
  if (c.corner == null) {
    ctx.moveTo((c.x ?? 0) + c.r, c.y ?? 0);
    ctx.arc(c.x ?? 0, c.y ?? 0, c.r, 0, TAU);
  } else squareTo(ctx, c.x ?? 0, c.y ?? 0, c.r, c.corner);
  ctx.clip('evenodd');
}

function fillShape(ctx: CanvasLike, s: Shape, makePath: ((d: string) => unknown) | null): void {
  switch (s.kind) {
    case 'rect':
      ctx.beginPath();
      ctx.rect(s.x, s.y, s.w, s.h);
      ctx.fill();
      return;
    case 'circle':
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, TAU);
      ctx.fill();
      return;
    case 'annulus':
      ctx.beginPath();
      ctx.moveTo(s.r1, 0);
      ctx.arc(0, 0, s.r1, 0, TAU);
      ctx.moveTo(s.r0, 0);
      ctx.arc(0, 0, s.r0, 0, TAU);
      ctx.fill('evenodd');
      return;
    case 'square':
      ctx.beginPath();
      squareTo(ctx, 0, 0, s.h, s.c);
      if (s.hole) squareTo(ctx, 0, 0, s.hole.h, s.hole.c);
      ctx.fill('evenodd');
      return;
    case 'path':
      if (!makePath) throw new Error('drawing a path shape needs Path2D or a makePath option');
      ctx.fill(makePath(s.d));
      return;
  }
}
