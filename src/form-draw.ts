// Drawing code forms: a form's cell values as a `Drawing` of filled shapes,
// for toSvg, drawCanvas and rasterize. Lines and outlined shapes are drawn
// as their outlines (see stroke.ts).

import { luma, type Drawing, type Shape, type ShapeRole } from './design.js';
import { FORM_PATTERNS, layoutOf, type FormKey, type Layout } from './forms.js';
import { circleD, inflate, n2, polygonD, quadPoints, roundRect, strokeArc, strokeLine, type LineStyle } from './stroke.js';
import { polar, trackAt, trackPoint, type TrackShape } from './track.js';

type Pt = [number, number];

/** How `drawForm` draws a form. */
export interface FormDrawOptions {
  /** The pattern, for forms whose pattern is not part of their key (the form's first unless given). */
  pattern?: string;
  /** Colours: ink for the cells and marks (black unless given), paper behind them (white), the accent for the start mark (the ink). */
  ink?: string;
  paper?: string;
  accent?: string;
  /** The tick frame's middle tile; the ink unless given. */
  tile?: string;
  /**
   * How dot-like patterns show a 0: `tone` (the default) leaves it out or,
   * with `zero: 'light'`, draws it full size in a light colour; `size`
   * draws it small in the ink.
   */
  bits?: 'tone' | 'size';
  zero?: 'out' | 'light';
  /** The light colour for zeros; mixed from the ink and paper unless given. */
  light?: string;
  /** Draws the form's own outline in the paper colour behind it. */
  frame?: boolean;
  /** Paper round the form, as a share of its longer side; with it, the drawing has a paper rectangle behind everything. */
  margin?: number;
  /** The logo: shapes for the clear middle, at `x,y` and `scale` times the size of a round form's (about 16 units across). */
  logo?: (at: { x: number; y: number; scale: number }) => Shape[];
}

/** The two colours, in hex. */
const hex = (v: string): [number, number, number] => {
  let s = String(v).replace('#', '');
  if (s.length === 3) s = s.replace(/./g, '$&$&');
  return [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16)) as [number, number, number];
};

/**
 * A light colour for zeros drawn as light dots: the paper with as much ink
 * mixed in as keeps it at least 80% as bright as the paper (none at all
 * when even 2% is too much).
 */
export function mixLight(ink: string, paper: string): string {
  const a = hex(ink);
  const b = hex(paper);
  const h2 = (v: number) => `0${Math.round(v).toString(16)}`.slice(-2);
  const plain = `#${b.map(h2).join('')}`;
  for (let f = 0.2; f >= 0; f -= 0.02) {
    const c = `#${a.map((v, i) => h2(v * f + b[i] * (1 - f))).join('')}`;
    if (luma(c) >= 0.8 * luma(plain)) return c;
  }
  return plain;
}

/** Calls `fn(from, to)` for each run of truthy values. */
function runs(values: readonly number[], fn: (from: number, to: number) => void): void {
  for (let i = 0; i < values.length; ) {
    if (!values[i]) {
      i++;
      continue;
    }
    const from = i;
    while (i < values.length && values[i]) i++;
    fn(from, i - 1);
  }
}

/** Track, line and dot width in the ring-like forms. */
const W = 4.4;

/**
 * A form drawn with these cell values (from `encodeForm`). Throws for a
 * pattern the form doesn't have or the wrong count of values.
 */
export function drawForm(key: FormKey, values: readonly number[], opt: FormDrawOptions = {}): Drawing {
  const lay = layoutOf(key);
  if (values.length !== lay.cells.length) throw new RangeError(`the ${key} form has ${lay.cells.length} cells, not ${values.length}`);
  const pats: readonly string[] = FORM_PATTERNS[lay.form];
  const pat = lay.pattern || (opt.pattern ?? pats[0]);
  if (!pats.includes(pat)) throw new RangeError(`the ${lay.form} form has no "${pat}" pattern; it has ${pats.join(', ')}`);
  const ink = opt.ink ?? '#000000';
  const paper = opt.paper ?? '#ffffff';
  const accent = opt.accent ?? ink;
  const light = opt.light ?? mixLight(ink, paper);
  const sized = (opt.bits ?? 'tone') === 'size';
  const lightZero = !sized && opt.zero === 'light';
  const shapes: Shape[] = [];
  const dot = (x: number, y: number, r: number, fill = ink, role: ShapeRole = 'dot') => shapes.push({ kind: 'circle', x, y, r, fill, role });
  const path = (d: string, fill = ink, role: ShapeRole = 'dot') => shapes.push({ kind: 'path', d, fill, role });
  const line = (pts: Pt[], w: number, style?: LineStyle, fill = ink, role: ShapeRole = 'dot') => path(strokeLine(pts, w, style), fill, role);
  const backing = (d: string) => path(d, paper, 'paper');
  /** A cell that shows a 0 only as a small or light mark: draws it at this scale and colour. */
  const cell = (on: number | undefined, draw: (scale: number, fill: string) => void) => {
    if (on) draw(1, ink);
    else if (sized) draw(0.42, ink);
    else if (lightZero) draw(1, light);
  };
  const tile = () => {
    if (opt.frame) backing(roundRect(-50, -50, 100, 100, 18));
  };
  const g = lay.g;
  const v = values;

  if (lay.form === 'arch') {
    if (opt.frame) backing('M-57,0 A57,57 0 0 1 57,0 L57,12 Q57,24 45,24 L-45,24 Q-57,24 -57,12 Z');
    g.rings!.forEach(([r, n], ri) => {
      const step = 360 / n;
      const row = new Array<number>(n).fill(0);
      lay.cells.forEach((c, i) => {
        if (c.ri === ri) row[c.k!] = v[i];
      });
      if (pat === 'dot') {
        lay.cells.forEach((c, i) => {
          if (c.ri !== ri) return;
          const p = polar(r, c.k! * step);
          cell(v[i], (s, fill) => dot(p[0], p[1], W * 0.47 * s, fill));
        });
        return;
      }
      runs(row, (from, to) => {
        let a0 = (from - 0.5) * step;
        let a1 = (to + 0.5) * step;
        if (pat === 'facet') {
          const gap = ((0.9 / r) * 180) / Math.PI;
          a0 += gap;
          a1 -= gap;
          const pts: Pt[] = [];
          const n = Math.max(1, to - from + 1);
          for (let s = 0; s <= n; s++) pts.push(polar(r, a0 + ((a1 - a0) * s) / n));
          line(pts, W, { cap: 'butt', join: 'miter' });
        } else {
          const gap = (((W / 2 + 0.9) / r) * 180) / Math.PI;
          a0 += gap;
          a1 -= gap;
          if (a1 - a0 < 1) {
            const p = polar(r, (a0 + a1) / 2);
            dot(p[0], p[1], W / 2);
          } else path(strokeArc(r, a0, a1, W));
        }
      });
    });
    dot(g.dot![0], g.dot![1], 3.4, accent, 'band');
  } else if (lay.form === 'hex' || lay.form === 'shield' || lay.form === 'pill') {
    const shape = lay.form as TrackShape;
    if (opt.frame) {
      const pts: Pt[] = [];
      for (let d = 0; d < 720; d += 4) pts.push(trackPoint(shape, d / 720, shape === 'hex' ? 6 : 7));
      backing(polygonD(pts));
    }
    g.tracks!.forEach(([inset, n, len], ri) => {
      const step = 1 / n;
      const row = new Array<number>(n).fill(0);
      lay.cells.forEach((c, i) => {
        if (c.ri === ri) row[c.k!] = v[i];
      });
      if (pat === 'dot') {
        lay.cells.forEach((c, i) => {
          if (c.ri !== ri) return;
          const p = trackAt(shape, c.k! * step, -inset);
          cell(v[i], (s, fill) => dot(p[0], p[1], W * 0.47 * s, fill));
        });
        return;
      }
      runs(row, (from, to) => {
        let s0 = (from - 0.5) * step;
        let s1 = (to + 0.5) * step;
        const pts: Pt[] = [];
        if (pat === 'facet') {
          const gap = 0.9 / len;
          s0 += gap;
          s1 -= gap;
          const n2c = Math.max(1, to - from + 1);
          for (let s = 0; s <= n2c; s++) pts.push(trackAt(shape, s0 + ((s1 - s0) * s) / n2c, -inset));
          line(pts, W, { cap: 'butt', join: 'miter' });
        } else {
          const gap = (W / 2 + 0.9) / len;
          s0 += gap;
          s1 -= gap;
          if (s1 - s0 < 4e-3) {
            const p = trackAt(shape, (s0 + s1) / 2, -inset);
            dot(p[0], p[1], W / 2);
          } else {
            const steps = Math.max(2, Math.ceil(((s1 - s0) * len) / 1.5));
            for (let s = 0; s <= steps; s++) pts.push(trackAt(shape, s0 + ((s1 - s0) * s) / steps, -inset));
            line(pts, W);
          }
        }
      });
    });
    dot(g.dot![0], g.dot![1], 3.4, accent, 'band');
  } else if (lay.form === 'wave') {
    if (opt.frame) backing(roundRect(0, 0, 200, 100, 40));
    const K = g.K!;
    const X = g.X!;
    const mid = g.mid!;
    const up: number[] = [];
    const down: number[] = [];
    lay.cells.forEach((c, i) => {
      (c.up ? up : down)[c.k!] = g.h0! + v[i] * g.U!;
    });
    const smooth = (P: Pt[]) => {
      let d = `M${n2(P[0][0])},${n2(P[0][1])}`;
      for (let k = 0; k < P.length - 1; k++) {
        const a = P[k - 1] ?? P[k];
        const b = P[k];
        const c = P[k + 1];
        const e = P[k + 2] ?? c;
        d += ` C${n2(b[0] + (c[0] - a[0]) / 6)},${n2(b[1] + (c[1] - a[1]) / 6)} ${n2(c[0] - (e[0] - b[0]) / 6)},${n2(c[1] - (e[1] - b[1]) / 6)} ${n2(c[0])},${n2(c[1])}`;
      }
      return d;
    };
    const x0 = X(0) - 7;
    const x1 = X(K - 1) + 7;
    const half = 1.8;
    const top: Pt[] = [];
    const bottom: Pt[] = [];
    up.forEach((h, i) => top.push([X(i) - half, mid - h], [X(i) + half, mid - h]));
    down.forEach((h, i) => bottom.push([X(i) - half, mid + h], [X(i) + half, mid + h]));
    const T: Pt[] = [[x0, mid - 1.6], ...top, [x1, mid - 1.6]];
    const B: Pt[] = [[x1, mid + 1.6], ...bottom.reverse(), [x0, mid + 1.6]];
    if (pat === 'bars') up.forEach((h, i) => path(roundRect(X(i) - 2.35, mid - h - 0.6, 4.7, h + down[i] + 1.2, 2.35)));
    else path(`${smooth(T)} L${smooth(B).slice(1)} Z`);
    dot(x1 + 6, mid, 2.6, accent, 'band');
  } else if (lay.form === 'skyline') {
    if (opt.frame) backing(roundRect(0, 0, 200, 110, 40));
    const X = g.X!;
    const bw = g.bw!;
    const base = g.base!;
    const x0 = X(0) - 2;
    const x1 = X(g.K! - 1) + bw + 2;
    path(roundRect(x0, base - 1, x1 - x0, 2.2, 1.1), ink, 'band');
    lay.cells.forEach((c, i) => {
      const x = X(c.k!);
      if (c.up) {
        const h = g.h0! + v[i] * g.U!;
        path(roundRect(x, base - 1 - h, bw, h + 0.6, pat === 'rounded' ? bw / 2 : 1));
      } else {
        const h = g.d0! + v[i] * g.D!;
        path(roundRect(x + 0.4, base + 1 + 3.2, bw - 0.8, h, pat === 'rounded' ? (bw - 0.8) / 2 : 1.4));
      }
    });
    dot(x1 + 5.5, base + 0.1, 2.6, accent, 'band');
  } else if (lay.form === 'morse') {
    if (opt.frame) backing(roundRect(0, 0, 240, 80, 40));
    const X = g.X!;
    g.rows!.forEach((y, ri) => {
      const row = new Array<number>(g.M!).fill(0);
      lay.cells.forEach((c, i) => {
        if (c.ri === ri) row[c.k!] = v[i];
      });
      runs(row, (from, to) => {
        if (pat === 'bars') path(roundRect(X(from) - 2.1, y - 2.5, X(to) - X(from) + 4.2, 5, 0.6));
        else if (from === to) dot(X(from), y, 2.5);
        else line([[X(from), y], [X(to), y]], 5);
      });
    });
    line([[229, 25], [229, 55]], 4, {}, accent, 'band');
  } else if (lay.form === 'matrix') {
    tile();
    const X = g.X!;
    const D = 5;
    path(roundRect(X(0) - D / 2, X(0) - D / 2, X(3) - X(0) + D, D, 2.5), ink, 'band');
    path(roundRect(X(0) - D / 2, X(0) - D / 2, D, X(3) - X(0) + D, 2.5), ink, 'band');
    if (pat === 'dots' || pat === 'squares')
      lay.cells.forEach((c, i) =>
        cell(v[i], (s, fill) => {
          if (pat === 'dots') dot(X(c.i!), X(c.j!), 2.55 * s, fill);
          else {
            const h = 2.3 * s;
            path(roundRect(X(c.i!) - h, X(c.j!) - h, 2 * h, 2 * h, h * 0.43), fill);
          }
        }),
      );
    else
      for (let j = 0; j < 13; j++) {
        const row = new Array<number>(13).fill(0);
        lay.cells.forEach((c, i) => {
          if (c.j === j) row[c.i!] = v[i];
        });
        runs(row, (from, to) => path(roundRect(X(from) - D / 2, X(j) - D / 2, X(to) - X(from) + D, D, 2.5)));
      }
    dot(g.dot![0], g.dot![1], 3, accent, 'band');
  } else if (lay.form === 'honey') {
    if (opt.frame) {
      const pts: Pt[] = [];
      for (let d = 0; d < 6; d++) {
        const a = (d * Math.PI) / 3;
        pts.push([41 * Math.cos(a), 41 * Math.sin(a)]);
      }
      backing(polygonD(inflate(pts, 6)));
    }
    const hexagon = (x: number, y: number, r: number): Pt[] => {
      const out: Pt[] = [];
      for (let i = 0; i < 6; i++) {
        const a = ((-90 + 60 * i) * Math.PI) / 180;
        out.push([x + r * Math.cos(a), y + r * Math.sin(a)]);
      }
      return out;
    };
    const on: Record<number, 1> = {};
    lay.cells.forEach((c, i) => {
      if (v[i]) on[c.c!] = 1;
    });
    g.hexes!.forEach((h, i) => {
      if (g.finder![h.id]) path(polygonD(inflate(hexagon(h.x, h.y, g.z! * 1.04), 0.4)), ink, 'band');
      else if (h.id === g.accent) dot(h.x, h.y, 2.5, accent, 'band');
      else
        cell(on[i], (s, fill) => {
          if (pat === 'dots') dot(h.x, h.y, 2.6 * s, fill);
          else path(polygonD(inflate(hexagon(h.x, h.y, g.z! * 0.8 * s), s < 1 ? 0.25 : 0.5)), fill);
        });
    });
  } else if (lay.form === 'prism') {
    const a = g.side!;
    if (opt.frame)
      backing(
        polygonD(
          inflate(
            [
              [0, g.top! - 7],
              [(g.K! * a) / 2 + 6.5, g.bottom! + 3.6],
              [(-g.K! * a) / 2 - 6.5, g.bottom! + 3.6],
            ],
            6,
          ),
        ),
      );
    const shrink = (P: Pt[], f: number): Pt[] => {
      const cx = (P[0][0] + P[1][0] + P[2][0]) / 3;
      const cy = (P[0][1] + P[1][1] + P[2][1]) / 3;
      return P.map((p) => [cx + (p[0] - cx) * f, cy + (p[1] - cy) * f] as Pt);
    };
    const on: Record<number, 1> = {};
    const has: Record<number, 1> = {};
    lay.cells.forEach((c, i) => {
      has[c.c!] = 1;
      if (v[i]) on[c.c!] = 1;
    });
    g.tris!.forEach((t, i) => {
      if (t.fin) path(polygonD(inflate(shrink(t.P, 0.97), 0.35)), ink, 'band');
      else if (t.acc) path(polygonD(inflate(shrink(t.P, 0.78), 0.5)), accent, 'band');
      else if (has[i])
        cell(on[i], (s, fill) => {
          if (pat === 'dots') dot(t.c[0], t.c[1], 1.75 * s, fill);
          else path(polygonD(inflate(shrink(t.P, 0.72 * s), s < 1 ? 0.2 : 0.4)), fill);
        });
    });
  } else if (lay.form === 'contour') {
    tile();
    line([[-40, -34], [-40, 34]], 4.4, {}, ink, 'band');
    for (let r = 0; r < 9; r++) {
      const y = -34 + r * 8.5;
      const row = new Array<number>(15).fill(0);
      lay.cells.forEach((c, i) => {
        if (c.ri === r) row[c.k!] = v[i];
      });
      if (pat === 'dots') {
        lay.cells.forEach((c, i) => {
          if (c.ri === r) cell(v[i], (s, fill) => dot(g.x0! + (c.k! + 0.5) * g.m!, y, 2.25 * s, fill));
        });
        continue;
      }
      runs(row, (from, to) => {
        const x0 = g.x0! + from * g.m! + 2.6;
        const x1 = g.x0! + (to + 1) * g.m! - 2.6;
        if (x1 - x0 < 0.5) dot((x0 + x1) / 2, y, 2.2);
        else line([[x0, y], [x1, y]], 4.4);
      });
    }
    dot(g.dot![0], g.dot![1], 2.8, accent, 'band');
  } else if (lay.form === 'ticks') {
    tile();
    path(roundRect(-19, -19, 38, 38, 9), opt.tile ?? ink, 'band');
    g.ticks!.forEach(([p, d], i) => {
      const n = v[i];
      if (!n) return;
      if (pat === 'beads') {
        for (let b = 0; b < n; b++) dot(p[0] + d[0] * (2.5 + 5 * b), p[1] + d[1] * (2.5 + 5 * b), 1.85);
        return;
      }
      line([p, [p[0] + d[0] * n * 5, p[1] + d[1] * n * 5]], 2.7);
    });
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1]]) {
      const x = sx * 40;
      const y = sy * 40;
      line([[x, y - sy * 9], [x, y], [x - sx * 9, y]], 4.4, {}, ink, 'band');
    }
    dot(40, 40, 3.2, accent, 'band');
  } else if (lay.form === 'spiral') {
    tile();
    const at = g.at!;
    if (pat === 'dots')
      v.forEach((on, i) => {
        const p = at((i + 0.5) * g.m!);
        cell(on, (s, fill) => dot(p[0], p[1], 2.25 * s, fill));
      });
    else
      runs(v, (from, to) => {
        const s0 = from * g.m! + 2.6;
        const s1 = (to + 1) * g.m! - 2.6;
        const pts: Pt[] = [at(s0)];
        for (const sg of g.segs!) {
          const end = sg[2] + sg[3];
          if (end > s0 && end < s1) pts.push(sg[1]);
        }
        pts.push(at(s1));
        if (s1 - s0 < 0.5) dot((pts[0][0] + pts[pts.length - 1][0]) / 2, (pts[0][1] + pts[pts.length - 1][1]) / 2, 2.2);
        else line(pts, 4.4);
      });
    dot(g.dot![0], g.dot![1], 3, accent, 'band');
  } else if (lay.form === 'sunburst') {
    if (opt.frame) backing(circleD(0, 0, 49));
    const len: Record<number, number> = {};
    lay.cells.forEach((c, i) => {
      len[c.k!] = v[i];
    });
    len[0] = 3;
    const r0 = g.r0!;
    const step = g.step!;
    g.rays!.forEach((deg, k) => {
      const n = len[k];
      const fill = k === 0 ? accent : ink;
      const role: ShapeRole = k === 0 ? 'band' : 'dot';
      const foot = polar(r0, deg);
      if (pat === 'beads') {
        dot(foot[0], foot[1], 1.15, fill, role);
        for (let b = 0; b < n; b++) {
          const p = polar(r0 + (b + 0.5) * step + 0.6, deg);
          dot(p[0], p[1], b === n - 1 && k === 0 ? 1.9 : 1.65, fill, role);
        }
      } else if (pat === 'petals') {
        if (!n) {
          dot(foot[0], foot[1], 1.35, fill, role);
          return;
        }
        const tip = r0 + n * step + 1.6;
        const wide = Math.min(1.9, 1 + n * 0.32);
        const a = (deg * Math.PI) / 180;
        const ux = Math.sin(a);
        const uy = -Math.cos(a);
        // Across the ray.
        const cx = -uy;
        const cy = ux;
        const m = (r0 + tip) / 2;
        const A: Pt = [r0 * ux, r0 * uy];
        const B: Pt = [tip * ux, tip * uy];
        const c1: Pt = [m * ux + cx * wide + cx * wide * 0.6, m * uy + cy * wide + cy * wide * 0.6];
        const c2: Pt = [m * ux - cx * wide - cx * wide * 0.6, m * uy - cy * wide - cy * wide * 0.6];
        path(polygonD(inflate([A, ...quadPoints(A, c1, B), ...quadPoints(B, c2, A)], 0.55)), fill, role);
      } else {
        if (!n) {
          dot(foot[0], foot[1], 1.3, fill, role);
          return;
        }
        line([foot, polar(r0 + n * step, deg)], 2.4, {}, fill, role);
      }
    });
  } else if (lay.form === 'ripple') {
    if (opt.frame) backing(circleD(0, 0, 49));
    g.ringR!.forEach((R, ri) => {
      const n = g.counts![ri];
      const side = new Array<number>(n).fill(0);
      lay.cells.forEach((c, i) => {
        if (c.ri === ri) side[c.k!] = v[i] ? 1 : -1;
      });
      const offset = (deg: number) => {
        const s = ((((deg % 360) + 360) % 360) * n) / 360;
        const i = Math.floor(s);
        const f = s - i;
        const a = side[i % n];
        const b = side[(i + 1) % n];
        if (pat === 'zigzag') return (a + (b - a) * f) * g.amp!;
        return (a + (b - a) * ((1 - Math.cos(Math.PI * f)) / 2)) * g.amp!;
      };
      const gaps = g.gaps![ri];
      const inGap = (deg: number) => {
        const a = ((deg % 360) + 360) % 360;
        return gaps.some(([g0, g1]) => {
          const lo = (g0 + 360) % 360;
          const hi = (g1 + 360) % 360;
          return lo <= hi ? a >= lo && a <= hi : a >= lo || a <= hi;
        });
      };
      const pieces: number[][] = [];
      let cur: number[] | null = null;
      for (let d = 0; d <= 360; d++) {
        if (inGap(d)) {
          if (cur) pieces.push(cur);
          cur = null;
          continue;
        }
        (cur ??= []).push(d);
      }
      if (cur) pieces.push(cur);
      if (pieces.length > 1 && pieces[0][0] === 0 && pieces[pieces.length - 1][pieces[pieces.length - 1].length - 1] === 360) {
        const last = pieces.pop()!;
        pieces[0] = last.map((d) => d - 360).concat(pieces[0]);
      }
      for (const piece of pieces) {
        let degs = piece;
        if (pat === 'zigzag') {
          const a = piece[0];
          const b = piece[piece.length - 1];
          degs = [a];
          for (let d = (Math.ceil(((a * n) / 360) * 2) / 2 / n) * 360; d < b; d += 360 / n / 2) if (d > a) degs.push(d);
          degs.push(b);
        }
        const pts = degs.map((d) => polar(R + offset(d), d));
        if (piece.length === 361) line(pts.slice(0, -1), 1.9, { closed: true });
        else line(pts, 1.9);
      }
    });
  } else if (lay.form === 'halftone') {
    if (opt.frame) backing(circleD(0, 0, 49));
    const on: Record<number, number> = {};
    lay.cells.forEach((c, i) => {
      on[c.c!] = v[i];
    });
    g.cells!.forEach((p, i) => {
      const fixed = Math.abs(p[0]) < 1 && p[1] < 0;
      const big = fixed || on[i];
      const fill = fixed ? accent : ink;
      const role: ShapeRole = fixed ? 'band' : 'dot';
      if (pat === 'squares') {
        const h = big ? 2.45 : 0.85;
        path(roundRect(p[0] - h, p[1] - h, 2 * h, 2 * h, h * 0.25), fill, role);
      } else if (pat === 'diamonds') {
        const r = big ? 3.4 : 1.25;
        path(polygonD(inflate([[p[0], p[1] - r], [p[0] + r, p[1]], [p[0], p[1] + r], [p[0] - r, p[1]]], 0.25)), fill, role);
      } else dot(p[0], p[1], big ? g.big! : g.small!, fill, role);
    });
  } else if (lay.form === 'diamond') {
    if (opt.frame) backing(polygonD(inflate([[0, -49], [49, 0], [0, 49], [-49, 0]], 4)));
    const on: Record<number, number> = {};
    lay.cells.forEach((c, i) => {
      on[c.c!] = v[i];
    });
    const lozenge = (x: number, y: number, h: number, fill: string, role: ShapeRole = 'dot') =>
      path(roundRect(x - h, y - h, 2 * h, 2 * h, h * 0.35, { deg: 45, cx: x, cy: y }), fill, role);
    g.lattice!.forEach((p, i) => {
      if (p.fixed) lozenge(p.x, p.y, 1.95, ink, 'band');
      else if (p.acc) dot(p.x, p.y, 2.2, accent, 'band');
      else
        cell(on[i], (s, fill) => {
          if (pat === 'dots') dot(p.x, p.y, 1.95 * s, fill);
          else lozenge(p.x, p.y, 1.75 * s, fill);
        });
    });
  } else if (lay.form === 'flow') {
    if (opt.frame) backing(roundRect(0, 0, 200, 100, 40));
    const X = g.X!;
    const bend = g.bend!;
    const amp = g.amp!;
    g.rows!.forEach((y, ri) => {
      const side: number[] = [];
      lay.cells.forEach((c, i) => {
        if (c.ri === ri) side[c.k!] = v[i] ? -1 : 1;
      });
      if (pat === 'dashes') {
        side.forEach((s, k) => {
          const x = X(k);
          const pts: Pt[] = [];
          for (let d = -2; d <= 2; d++) {
            const xx = x + d * 0.85;
            pts.push([xx, y + bend(xx) + s * amp]);
          }
          line(pts, 2.9);
        });
        return;
      }
      const knots: Pt[] = [[g.x0!, 0], ...side.map((s, k) => [X(k), s * amp] as Pt), [g.x1!, 0]];
      const pts: Pt[] = [];
      for (let j = 0; j < knots.length - 1; j++) {
        const a = knots[j];
        const b = knots[j + 1];
        for (let q = 0; q < 6; q++) {
          const f = q / 6;
          const e = (1 - Math.cos(Math.PI * f)) / 2;
          const x = a[0] + (b[0] - a[0]) * f;
          pts.push([x, y + bend(x) + a[1] + (b[1] - a[1]) * e]);
        }
      }
      pts.push([g.x1!, y + bend(g.x1!)]);
      line(pts, 2.7);
    });
    dot(g.x1! + 4.5, g.rows![2], 2.4, accent, 'band');
  } else if (lay.form === 'chevron') {
    tile();
    path(roundRect(-44, -44, 8, 8, 2), ink, 'band');
    for (let r = 0; r < 8; r++) {
      const y = -34.3 + r * 9.8;
      const row = new Array<number>(16).fill(0);
      lay.cells.forEach((c, i) => {
        if (c.ri === r) row[c.k!] = v[i];
      });
      const zig = (k: number) => y + (k % 2 ? g.amp! : -g.amp!);
      if (pat === 'dots') {
        lay.cells.forEach((c, i) => {
          if (c.ri === r) cell(v[i], (s, fill) => dot(g.x0! + (c.k! + 0.5) * g.dx!, y, 2.1 * s, fill));
        });
        continue;
      }
      runs(row, (from, to) => {
        const pts: Pt[] = [];
        for (let k = from; k <= to + 1; k++) pts.push([g.x0! + k * g.dx!, zig(k)]);
        line(pts, 3.2);
      });
    }
    dot(g.dot![0], g.dot![1], 3, accent, 'band');
  }

  if (opt.logo) for (const s of opt.logo({ ...lay.logo })) shapes.push({ ...s, role: 'decoration' });
  return frame(lay, shapes, paper, opt.margin);
}

/** The shapes in the form's view, with paper round them when there's a margin. */
function frame(lay: Layout, shapes: Shape[], paper: string, margin?: number): Drawing {
  const v = lay.view;
  if (margin == null) return { extent: Math.max(v.w, v.h) / 2, view: { ...v }, shapes };
  if (!(margin >= 0)) throw new RangeError(`a margin can't be ${margin}`);
  const m = margin * Math.max(v.w, v.h);
  const view = { x: v.x - m, y: v.y - m, w: v.w + 2 * m, h: v.h + 2 * m };
  return {
    extent: Math.max(view.w, view.h) / 2,
    view,
    shapes: [{ kind: 'rect', x: view.x, y: view.y, w: view.w, h: view.h, fill: paper, role: 'paper' }, ...shapes],
  };
}
