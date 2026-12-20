// SVG for drawing a code: path pieces (paths, not elements, so many
// like shapes can be merged into one path and drawn in one go) and a whole
// rendered drawing as an SVG document.

import type { Clip, Drawing, Shape } from './design.js';

const f4 = (v: number) => (+v).toFixed(4);

/** A circle as two arcs. */
export const circlePath = (cx: number, cy: number, r: number): string =>
  `M${f4(cx - r)} ${f4(cy)}a${f4(r)} ${f4(r)} 0 1 0 ${f4(2 * r)} 0a${f4(r)} ${f4(r)} 0 1 0 ${f4(-2 * r)} 0z`;

/** An ellipse turned `deg` degrees about its centre, as two arcs. */
export const ellipsePath = (cx: number, cy: number, rx: number, ry: number, deg: number): string => {
  const t = (deg * Math.PI) / 180;
  const dx = rx * Math.cos(t);
  const dy = rx * Math.sin(t);
  return `M${f4(cx - dx)} ${f4(cy - dy)}A${f4(rx)} ${f4(ry)} ${deg} 1 0 ${f4(cx + dx)} ${f4(cy + dy)}A${f4(rx)} ${f4(ry)} ${deg} 1 0 ${f4(cx - dx)} ${f4(cy - dy)}z`;
};

/** A rounded square round cx,cy: half-width h, corner radius c (0 for sharp corners), clockwise. */
export const squarePath = (cx: number, cy: number, h: number, c: number): string => {
  if (!(c > 0)) return `M${f4(cx - h)} ${f4(cy - h)}h${f4(2 * h)}v${f4(2 * h)}h${f4(-2 * h)}z`;
  const a = h - c;
  const arc = (dx: number, dy: number) => `a${f4(c)} ${f4(c)} 0 0 1 ${f4(dx)} ${f4(dy)}`;
  return `M${f4(cx - a)} ${f4(cy - h)}h${f4(2 * a)}${arc(c, c)}v${f4(2 * a)}${arc(-c, c)}h${f4(-2 * a)}${arc(-c, -c)}v${f4(-2 * a)}${arc(c, -c)}z`;
};

/** A clip's outline: a circle, or a rounded square when it has a corner. */
const clipOutline = (c: Clip): string => (c.corner == null ? circlePath(c.x ?? 0, c.y ?? 0, c.r) : squarePath(c.x ?? 0, c.y ?? 0, c.r, c.corner));

/** A number for SVG: at most four decimals, no trailing zeros. */
const num = (v: number): string => String(Math.round(v * 1e4) / 1e4);

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

/**
 * A drawing as an SVG document `size` px square (the drawing's own units
 * unless given); for a drawing with a view, that box, its longer side
 * `size` px.
 */
export function toSvg(drawing: Drawing, opt: { size?: number; title?: string } = {}): string {
  const e = drawing.extent;
  const clips = new Map<string, string>();
  const defs: string[] = [];
  const clipId = (c: Clip) => {
    const key = `${c.x ?? 0},${c.y ?? 0},${c.r},${c.inside}${c.corner == null ? '' : `,${c.corner}`}`;
    let id = clips.get(key);
    if (!id) {
      id = `c${clips.size}`;
      clips.set(key, id);
      const circle = clipOutline(c);
      defs.push(
        c.inside
          ? `<clipPath id="${id}"><path d="${circle}"/></clipPath>`
          : `<clipPath id="${id}"><path clip-rule="evenodd" d="M${num(-2 * e)} ${num(-2 * e)}h${num(4 * e)}v${num(4 * e)}h${num(-4 * e)}z${circle}"/></clipPath>`,
      );
    }
    return id;
  };
  const body = drawing.shapes.map((s: Shape) => {
    const fill = `fill="${esc(s.fill)}"`;
    const clip = s.clip ? ` clip-path="url(#${clipId(s.clip)})"` : '';
    switch (s.kind) {
      case 'rect':
        return `<rect x="${num(s.x)}" y="${num(s.y)}" width="${num(s.w)}" height="${num(s.h)}" ${fill}${clip}/>`;
      case 'circle':
        return `<circle cx="${num(s.x)}" cy="${num(s.y)}" r="${num(s.r)}" ${fill}${clip}/>`;
      case 'annulus':
        return `<path fill-rule="evenodd" d="${circlePath(0, 0, s.r1)}${circlePath(0, 0, s.r0)}" ${fill}${clip}/>`;
      case 'square':
        return `<path fill-rule="evenodd" d="${squarePath(0, 0, s.h, s.c)}${s.hole ? squarePath(0, 0, s.hole.h, s.hole.c) : ''}" ${fill}${clip}/>`;
      case 'path':
        return `<path d="${esc(s.d)}" ${fill}${clip}/>`;
    }
  });
  const v = drawing.view ?? { x: -e, y: -e, w: 2 * e, h: 2 * e };
  const size = opt.size ?? Math.max(v.w, v.h);
  const k = size / Math.max(v.w, v.h);
  const title = opt.title ? `<title>${esc(opt.title)}</title>` : '';
  const defsOut = defs.length ? `<defs>${defs.join('')}</defs>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${num(v.x)} ${num(v.y)} ${num(v.w)} ${num(v.h)}" width="${num(v.w * k)}" height="${num(v.h * k)}">${title}${defsOut}${body.join('')}</svg>`;
}
