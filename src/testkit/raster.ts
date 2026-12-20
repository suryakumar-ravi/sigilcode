// A rendered drawing as pixels, for scanning what render() makes.
// Test-only; supports the shapes render makes and polygon paths (M, L, Z).

import type { Clip, Drawing, Shape } from '../design.js';
import type { Pixels } from '../scan.js';

const rgb = (hex: string): [number, number, number] => {
  const h = hex.length === 4 ? [...hex.slice(1)].map((c) => c + c).join('') : hex.slice(1);
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
};

function polygons(d: string): [number, number][][] {
  const out: [number, number][][] = [];
  const tok = d.match(/[MLZmlz]|-?\d*\.?\d+(?:e-?\d+)?/g) ?? [];
  let cur: [number, number][] = [];
  let cmd = 'M';
  for (let i = 0; i < tok.length; ) {
    const t = tok[i];
    if (/[MLZ]/i.test(t)) {
      cmd = t.toUpperCase();
      i++;
      if (cmd === 'Z') {
        if (cur.length) out.push(cur);
        cur = [];
      }
      continue;
    }
    const p: [number, number] = [+tok[i], +tok[i + 1]];
    i += 2;
    if (cmd === 'M' && cur.length) {
      out.push(cur);
      cur = [];
    }
    cur.push(p);
    if (cmd === 'M') cmd = 'L';
  }
  if (cur.length) out.push(cur);
  return out;
}

const inPolys = (polys: [number, number][][], x: number, y: number) => {
  let inside = false;
  for (const poly of polys) {
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i];
      const [xj, yj] = poly[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
};

const inClip = (c: Clip | undefined, x: number, y: number) => !c || Math.hypot(x - (c.x ?? 0), y - (c.y ?? 0)) <= c.r === c.inside;

export function rasterize(drawing: Drawing, o: { size?: number; turn?: number } = {}): Pixels {
  const S = o.size ?? 360;
  const e = drawing.extent;
  const k = S / (2 * e);
  const ct = Math.cos(o.turn ?? 0);
  const st = Math.sin(o.turn ?? 0);
  const shapes = drawing.shapes.map((s) => {
    const polys = s.kind === 'path' ? polygons(s.d) : null;
    // A box round each shape, so most pixels skip most shapes.
    let box = [-Infinity, -Infinity, Infinity, Infinity];
    if (s.kind === 'circle') box = [s.x - s.r, s.y - s.r, s.x + s.r, s.y + s.r];
    if (s.kind === 'annulus') box = [-s.r1, -s.r1, s.r1, s.r1];
    if (polys) {
      const pts = polys.flat();
      box = [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))];
    }
    if (s.clip?.inside) {
      const cx = s.clip.x ?? 0;
      const cy = s.clip.y ?? 0;
      box = [Math.max(box[0], cx - s.clip.r), Math.max(box[1], cy - s.clip.r), Math.min(box[2], cx + s.clip.r), Math.min(box[3], cy + s.clip.r)];
    }
    return { s, c: rgb(s.fill), polys, box };
  });
  const hit = (s: Shape, polys: [number, number][][] | null, x: number, y: number) => {
    if (!inClip(s.clip, x, y)) return false;
    switch (s.kind) {
      case 'rect':
        return x >= s.x && x <= s.x + s.w && y >= s.y && y <= s.y + s.h;
      case 'circle':
        return Math.hypot(x - s.x, y - s.y) <= s.r;
      case 'annulus': {
        const r = Math.hypot(x, y);
        return r >= s.r0 && r <= s.r1;
      }
      case 'path':
        return inPolys(polys!, x, y);
    }
  };
  const data = new Uint8ClampedArray(S * S * 4);
  const SS = 2;
  for (let py = 0; py < S; py++) {
    for (let px = 0; px < S; px++) {
      const acc = [0, 0, 0];
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const u = (px + (sx + 0.5) / SS) / k - e;
          const v = (py + (sy + 0.5) / SS) / k - e;
          const x = u * ct + v * st;
          const y = -u * st + v * ct;
          let col: [number, number, number] = [255, 255, 255];
          for (const { s, c, polys, box } of shapes) {
            if (x < box[0] || y < box[1] || x > box[2] || y > box[3]) continue;
            if (hit(s, polys, x, y)) col = c;
          }
          for (let i = 0; i < 3; i++) acc[i] += col[i];
        }
      }
      const at = (py * S + px) * 4;
      for (let i = 0; i < 3; i++) data[at + i] = acc[i] / (SS * SS);
      data[at + 3] = 255;
    }
  }
  return { width: S, height: S, data };
}
