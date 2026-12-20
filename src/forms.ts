// Code forms: codes that are not a band of rings. Each form is an outline
// and a fixed list of cells in reading order (hexagon, shield and arch
// tracks, a capsule, a sunburst of rays, rippling rings, a matrix, a
// honeycomb, a prism, stacked dashes, tick marks, a spiral, chevrons, a
// halftone, a diamond lattice, and strips beside a logo: a sound wave, a
// skyline, Morse rows and flowing lines). Every form holds the same 40-bit
// number with an 8-bit CRC, in one Reed-Solomon word over bytes.

import { hash01, layBits, layRead, type RingLayout } from './layout.js';
import { numberPayload, type Payload } from './payload.js';
import { polar, trackAt, trackLength, trackPoint, type TrackShape } from './track.js';

type Pt = [number, number];

/**
 * The forms and their patterns, the first of each the default. For the
 * hexagon, shield, arch, pill, sunburst and ripple the pattern is part of
 * the form's key: its cells differ. For the rest it only changes how the
 * same cells are drawn.
 */
export const FORM_PATTERNS = {
  sunburst: ['rays', 'beads', 'petals'],
  ripple: ['wave', 'zigzag'],
  wave: ['fill', 'bars'],
  halftone: ['dots', 'squares', 'diamonds'],
  pill: ['orbit', 'facet', 'dot'],
  flow: ['lines', 'dashes'],
  skyline: ['towers', 'rounded'],
  hex: ['orbit', 'facet', 'dot'],
  shield: ['orbit', 'facet', 'dot'],
  arch: ['orbit', 'facet', 'dot'],
  diamond: ['diamonds', 'dots'],
  matrix: ['bars', 'dots', 'squares'],
  honey: ['hexes', 'dots'],
  prism: ['triangles', 'dots'],
  contour: ['dashes', 'dots'],
  ticks: ['lines', 'beads'],
  spiral: ['line', 'dots'],
  chevron: ['zigzag', 'dots'],
  morse: ['dashes', 'bars'],
} as const satisfies Record<string, readonly string[]>;

/** A code form's name. */
export type FormName = keyof typeof FORM_PATTERNS;

/** Forms whose pattern is part of their key. */
const KEYED: readonly FormName[] = ['hex', 'shield', 'arch', 'pill', 'sunburst', 'ripple'];

/**
 * Every form key, and the number that seeds its mask. A key names the cells
 * a code is read with; the numbers keep each key's mask its own, so one
 * form never reads as another.
 */
const KEY_IDS = {
  'hex-orbit': 0,
  'hex-facet': 1,
  'hex-dot': 2,
  'shield-orbit': 3,
  'shield-facet': 4,
  'shield-dot': 5,
  'arch-orbit': 6,
  'arch-facet': 7,
  'arch-dot': 8,
  wave: 9,
  skyline: 10,
  morse: 11,
  matrix: 12,
  honey: 13,
  prism: 14,
  contour: 15,
  ticks: 16,
  spiral: 17,
  chevron: 18,
  'sunburst-rays': 19,
  'sunburst-beads': 20,
  'sunburst-petals': 21,
  'ripple-wave': 22,
  'ripple-zigzag': 23,
  halftone: 24,
  diamond: 25,
  flow: 26,
  'pill-orbit': 28,
  'pill-facet': 29,
  'pill-dot': 30,
} as const;

/** A form key: the cells and mask a code is read with. */
export type FormKey = keyof typeof KEY_IDS;

/** Every form key. */
export const FORM_KEYS = Object.keys(KEY_IDS) as FormKey[];

/** Whether a string is a form key. */
export const isFormKey = (s: string): s is FormKey => Object.prototype.hasOwnProperty.call(KEY_IDS, s);

/** The key a form and pattern read with (the form's first pattern unless given). Throws for a pattern the form doesn't have. */
export function formKey(form: FormName, pattern?: string): FormKey {
  const pats: readonly string[] = FORM_PATTERNS[form];
  if (!pats) throw new RangeError(`"${form}" is not a code form`);
  const p = pattern ?? pats[0];
  if (!pats.includes(p)) throw new RangeError(`the ${form} form has no "${p}" pattern; it has ${pats.join(', ')}`);
  return (KEYED.includes(form) ? `${form}-${p}` : form) as FormKey;
}

/** How a cell is read from a picture. */
export type CellRead =
  /** Ink at each point: the count of inked points is the value (one point for two levels, three for four). */
  | 'ink'
  /** Two points: 1 when the second is darker than the first. */
  | 'contrast'
  /** The mean ink of the points: 1 when more than half. */
  | 'mean';

/** One cell: where the scanner looks, and how many values it holds. */
export interface FormCell {
  /** Values the cell can show: 2 (one bit) or 4 (two bits, Gray-coded so a misread length flips one bit). */
  levels: 2 | 4;
  read: CellRead;
  /** Points in the form's units. */
  points: readonly Pt[];
}

/** A form's cells and frame. */
export interface FormLayout {
  key: FormKey;
  form: FormName;
  /** The box the form is drawn in, in its own units. */
  view: { x: number; y: number; w: number; h: number };
  /** Where a logo goes and how much bigger than in a round form (the clear middle is about 16 units across at scale 1). */
  logo: { x: number; y: number; scale: number };
  /** The cells in reading order. */
  cells: readonly FormCell[];
  /** Bits the cells hold, and whole bytes of them in the Reed-Solomon word. */
  bits: number;
  bytes: number;
  /** Repair bytes in the word. */
  repair: number;
  /** Bad bytes the reader fixes without unsure-cell erasures. */
  maxErrors: number;
}

/** A cell with what the drawing needs. */
export interface Cell extends FormCell {
  /** The track, ring, row or line it sits on, and its place along it. */
  ri?: number;
  k?: number;
  /** Grid column and row, a shape's cell index, or a tower's side. */
  i?: number;
  j?: number;
  c?: number;
  up?: boolean;
}

/**
 * A form's layout with everything the drawing and scanner use. `g` holds the
 * form's own geometry, as `drawForm` reads it.
 */
export interface Layout extends FormLayout {
  cells: Cell[];
  pattern: string;
  /** The point the scanner's frame is centred on. */
  origin: Pt;
  /** Whether a scan tries every turn (forms that look alike turned). */
  sweep: boolean;
  ring: RingLayout;
  pad: number[];
  payload: Payload<number>;
  g: Geometry;
}

/** The geometry each form keeps for its drawing. */
export interface Geometry {
  dot?: Pt;
  rings?: [number, number][];
  tracks?: [number, number, number][];
  rays?: number[];
  K?: number;
  X?: (i: number) => number;
  mid?: number;
  h0?: number;
  U?: number;
  base?: number;
  bw?: number;
  D?: number;
  d0?: number;
  rows?: number[];
  M?: number;
  m?: number;
  x0?: number;
  x1?: number;
  r0?: number;
  step?: number;
  ringR?: number[];
  counts?: number[];
  amp?: number;
  gaps?: [number, number][][];
  pitch?: number;
  big?: number;
  small?: number;
  cells?: Pt[];
  hexes?: { x: number; y: number; id: string }[];
  finder?: Record<string, 1>;
  accent?: string;
  z?: number;
  tris?: Tri[];
  side?: number;
  top?: number;
  bottom?: number;
  ticks?: [Pt, Pt][];
  segs?: [Pt, Pt, number, number][];
  at?: (s: number) => Pt;
  lattice?: { x: number; y: number; fixed: boolean; acc: boolean }[];
  bend?: (x: number) => number;
  dx?: number;
}

interface Tri {
  P: [Pt, Pt, Pt];
  c: Pt;
  k: number;
  j: number;
  up: boolean;
  fin: boolean;
  acc: boolean;
}

/** Degrees either side of the top kept clear on round tracks, for the start dot. */
const TOP_GAP = 13;

const pt = (x: number, y: number): Pt => [x, y];

/** Whether an angle in degrees falls in one of the gaps (each from–to, clockwise, in degrees). */
export function inGap(gaps: [number, number][], deg: number): boolean {
  const a = ((deg % 360) + 360) % 360;
  return gaps.some(([g0, g1]) => {
    const lo = (g0 + 360) % 360;
    const hi = (g1 + 360) % 360;
    return lo <= hi ? a >= lo && a <= hi : a >= lo || a <= hi;
  });
}

function build(key: FormKey): Layout {
  const [form, pattern = ''] = key.split('-') as [FormName, string?];
  const cells: Cell[] = [];
  const g: Geometry = {};
  let view: [number, number, number, number] = [-50, -50, 100, 100];
  let origin: Pt = [0, 0];
  let logo = { x: 0, y: 0, scale: 1 };
  const one = (points: Pt[], extra: Partial<Cell> = {}): Cell => ({ levels: 2, read: 'ink', points, ...extra });
  const four = (points: Pt[], extra: Partial<Cell> = {}): Cell => ({ levels: 4, read: 'ink', points, ...extra });

  if (form === 'arch') {
    const rings: [number, number][] = [
      [50.5, 61],
      [43, 52],
      [35.5, 43],
      [28, 34],
    ];
    const open = (deg: number) => {
      const a = ((((deg + 180) % 360) + 360) % 360) - 180;
      return Math.abs(a) >= TOP_GAP && Math.abs(a) <= 97;
    };
    view = [-58, -60, 116, 86];
    g.rings = rings;
    rings.forEach(([r, n], ri) => {
      const step = 360 / n;
      for (let k = 0; k < n; k++) {
        const a = k * step;
        if (open(a)) cells.push(one([polar(r, a)], { ri, k }));
      }
    });
    g.dot = [0, -50.5];
  } else if (form === 'hex' || form === 'shield' || form === 'pill') {
    const shape = form as TrackShape;
    const gap = (form === 'pill' ? 9 : TOP_GAP) / 360;
    const shut = (s: number) => Math.min(s, 1 - s) < gap;
    view = form === 'shield' ? [-50, -50, 100, 104] : form === 'pill' ? [-70, -38, 140, 76] : [-50, -50, 100, 100];
    g.tracks = [];
    [0, 7.5, 15].forEach((inset, ri) => {
      const len = trackLength(shape, -inset);
      const n = Math.round(len / 6.1);
      g.tracks!.push([inset, n, len]);
      for (let k = 0; k < n; k++) if (!shut(k / n)) cells.push(one([trackAt(shape, k / n, -inset)], { ri, k }));
    });
    g.dot = trackPoint(shape, 0, 0);
  } else if (form === 'wave') {
    view = [0, 0, 200, 100];
    origin = [100, 50];
    logo = { x: 36, y: 50, scale: 1.5 };
    const K = 21;
    const mid = 50;
    const X = (i: number) => 73 + i * 5.8;
    const h0 = 3.5;
    const U = 9.5;
    Object.assign(g, { K, mid, X, h0, U });
    for (let k = 0; k < K; k++) {
      cells.push(four([0, 1, 2].map((x) => pt(X(k), mid - (h0 + (x + 0.5) * U))), { k, up: true }));
      cells.push(four([0, 1, 2].map((x) => pt(X(k), mid + (h0 + (x + 0.5) * U))), { k, up: false }));
    }
  } else if (form === 'skyline') {
    view = [0, 0, 200, 110];
    origin = [100, 55];
    logo = { x: 36, y: 55, scale: 1.5 };
    const K = 20;
    const base = 57;
    const X = (i: number) => 70 + i * 6.1;
    const bw = 4.6;
    const U = 9;
    const D = 6;
    const h0 = 4;
    const d0 = 3;
    Object.assign(g, { K, base, X, bw, U, D, h0, d0 });
    for (let k = 0; k < K; k++) {
      cells.push(four([0, 1, 2].map((x) => pt(X(k) + bw / 2, base - 1 - (h0 + (x + 0.5) * U))), { k, up: true }));
      cells.push(four([0, 1, 2].map((x) => pt(X(k) + bw / 2, base + 1 + 3.2 + (d0 + (x + 0.5) * D))), { k, up: false }));
    }
  } else if (form === 'morse') {
    view = [0, 0, 240, 80];
    origin = [120, 40];
    logo = { x: 40, y: 40, scale: 1.5 };
    const M = 29;
    const X = (i: number) => 86 + i * 4.6;
    const rows = [27, 40, 53];
    Object.assign(g, { M, X, rows });
    rows.forEach((y, ri) => {
      for (let k = 0; k < M; k++) cells.push(one([[X(k), y]], { ri, k }));
    });
  } else if (form === 'matrix') {
    const X = (i: number) => (i - 6) * 6.2;
    g.X = X;
    for (let j = 0; j < 13; j++)
      for (let i = 0; i < 13; i++) {
        const corner = i <= 3 && j <= 3;
        const middle = Math.abs(i - 6) <= 3 && Math.abs(j - 6) <= 3;
        if (corner || middle || (i === 12 && j === 12)) continue;
        cells.push(one([[X(i), X(j)]], { i, j }));
      }
    g.dot = [X(12), X(12)];
  } else if (form === 'honey') {
    const z = 3.55;
    const finder: Record<string, 1> = { '0,-6': 1, '1,-6': 1, '0,-5': 1 };
    const accent = '0,6';
    const hexes: { x: number; y: number; id: string }[] = [];
    for (let r = -6; r <= 6; r++)
      for (let q = -6; q <= 6; q++) {
        const ring = Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r));
        if (ring > 6 || ring <= 3) continue;
        const x = z * Math.sqrt(3) * (q + r / 2);
        const y = 1.5 * z * r;
        const id = `${q},${r}`;
        hexes.push({ x, y, id });
        if (!finder[id] && id !== accent) cells.push(one([[x, y]], { c: hexes.length - 1 }));
      }
    Object.assign(g, { z, finder, accent, hexes });
  } else if (form === 'prism') {
    const a = 6.5;
    const K = 13;
    const hg = (a * Math.sqrt(3)) / 2;
    const top = (-2 / 3) * K * hg;
    const bottom = top + K * hg;
    view = [-56, top - 14, 112, bottom - top + 26];
    const tris: Tri[] = [];
    for (let k = 0; k < K; k++) {
      const y0 = top + k * hg;
      const y1 = y0 + hg;
      for (let j = 0; j <= k; j++) {
        const x = (j - k / 2) * a;
        tris.push({ P: [[x, y0], [x + a / 2, y1], [x - a / 2, y1]], k, j, up: true } as Tri);
      }
      for (let j = 0; j < k; j++) {
        const x = (j - k / 2) * a;
        tris.push({ P: [[x, y0], [x + a, y0], [x + a / 2, y1]], k, j, up: false } as Tri);
      }
    }
    tris.forEach((t, i) => {
      const c: Pt = [(t.P[0][0] + t.P[1][0] + t.P[2][0]) / 3, (t.P[0][1] + t.P[1][1] + t.P[2][1]) / 3];
      t.c = c;
      t.fin = t.k <= 2;
      t.acc = t.k === K - 1 && t.j === 0 && t.up;
      const clear = Math.hypot(c[0], c[1]) < 19.5;
      if (!t.fin && !t.acc && !clear) cells.push(one([c], { c: i }));
    });
    Object.assign(g, { side: a, K, top, bottom, tris });
  } else if (form === 'contour') {
    const M = 15;
    const x0 = -31;
    const m = 68 / 15;
    Object.assign(g, { M, x0, m });
    for (let r = 0; r < 9; r++) {
      const y = -34 + r * 8.5;
      for (let k = 0; k < M; k++) {
        const x = x0 + (k + 0.5) * m;
        if (!(Math.abs(y) <= 18 && Math.abs(x) < 22)) cells.push(one([[x, y]], { ri: r, k }));
      }
    }
    g.dot = [43, 34];
  } else if (form === 'ticks') {
    const ticks: [Pt, Pt][] = [];
    for (let side = 0; side < 4; side++)
      for (let k = 0; k < 11; k++) {
        const u = -20 + k * 4;
        const dir = ([[0, -1], [1, 0], [0, 1], [-1, 0]] as Pt[])[side];
        const at = ([[u, -26.5], [26.5, u], [-u, 26.5], [-26.5, -u]] as Pt[])[side];
        ticks.push([at, dir]);
        cells.push(four([2.5, 7.5, 12.5].map((d) => pt(at[0] + dir[0] * d, at[1] + dir[1] * d))));
      }
    g.ticks = ticks;
    g.dot = [40, 40];
  } else if (form === 'spiral') {
    const R = 22;
    const pitch = 7.5;
    const corners: Pt[] = [[4, -R]];
    const reach = (i: number) => R + (i * pitch) / 4;
    let x = 0;
    let y = -R;
    for (let i = 1; reach(i) <= 41.5; i++) {
      const r = reach(i);
      const side = (i - 1) % 4;
      if (side === 0) x = r;
      else if (side === 1) y = r;
      else if (side === 2) x = -r;
      else y = -r;
      corners.push([x, y]);
    }
    const segs: [Pt, Pt, number, number][] = [];
    let len = 0;
    for (let i = 1; i < corners.length; i++) {
      const d = Math.hypot(corners[i][0] - corners[i - 1][0], corners[i][1] - corners[i - 1][1]);
      segs.push([corners[i - 1], corners[i], len, d]);
      len += d;
    }
    const at = (s: number): Pt => {
      for (let i = 0; i < segs.length; i++) {
        const sg = segs[i];
        if (s <= sg[2] + sg[3] || i === segs.length - 1) {
          const f = (s - sg[2]) / sg[3];
          return [sg[0][0] + (sg[1][0] - sg[0][0]) * f, sg[0][1] + (sg[1][1] - sg[0][1]) * f];
        }
      }
      return corners[0];
    };
    const M = Math.floor(len / 6.2);
    const m = len / M;
    Object.assign(g, { segs, at, M, m });
    for (let k = 0; k < M; k++) cells.push(one([at((k + 0.5) * m)], { k }));
    g.dot = [-2, -R];
  } else if (form === 'sunburst') {
    const NR = 44;
    const r0 = 21.5;
    const step = pattern === 'beads' ? 5.6 : 5.8;
    const rays: number[] = [];
    for (let k = 0; k < NR; k++) {
      const a = (k * 360) / NR;
      rays.push(a);
      if (k !== 0) cells.push(four([0, 1, 2].map((x) => polar(r0 + (x + 0.5) * step + 0.6, a)), { k }));
    }
    Object.assign(g, { K: NR, r0, step, rays });
    g.dot = polar(r0 + 3 * step, 0);
  } else if (form === 'ripple') {
    const ringR = [23, 29.2, 35.4, 41.6];
    const amp = 1.45;
    const counts = ringR.map((r) => Math.round((2 * Math.PI * r) / 6.4));
    const gaps: [number, number][][] = [[[-14, 14]], [[118, 146]], [], [[236, 252]]];
    Object.assign(g, { ringR, amp, counts, gaps });
    ringR.forEach((r, ri) => {
      const n = counts[ri];
      for (let k = 0; k < n; k++) {
        const a = (k * 360) / n;
        if (inGap(gaps[ri], a - 180 / n) || inGap(gaps[ri], a) || inGap(gaps[ri], a + 180 / n)) continue;
        cells.push({ levels: 2, read: 'contrast', points: [polar(r - amp, a), polar(r + amp, a)], ri, k });
      }
    });
  } else if (form === 'halftone') {
    const pitch = 6.3;
    const pts: Pt[] = [];
    for (let r = -7; r <= 7; r++)
      for (let q = -7; q <= 7; q++) {
        const x = q * pitch + (r % 2 ? pitch / 2 : 0);
        const y = r * pitch * 0.88;
        const d = Math.hypot(x, y);
        if (d > 44 || d < 21.5) continue;
        pts.push([x, y]);
      }
    pts.sort((a, b) => Math.atan2(a[0], -a[1]) - Math.atan2(b[0], -b[1]) || Math.hypot(a[0], a[1]) - Math.hypot(b[0], b[1]));
    Object.assign(g, { pitch, big: 2.75, small: 1.05, cells: pts });
    pts.forEach((p, c) => {
      if (Math.abs(p[0]) < 1 && p[1] < 0) return;
      const corners = [0, 1, 2, 3].map((q) => {
        const a = (q * Math.PI) / 2 + Math.PI / 4;
        return pt(p[0] + 1.85 * Math.cos(a), p[1] + 1.85 * Math.sin(a));
      });
      cells.push({ levels: 2, read: 'mean', points: corners, c });
    });
  } else if (form === 'diamond') {
    const h = 3.2;
    const lattice: { x: number; y: number; fixed: boolean; acc: boolean }[] = [];
    for (let u = -14; u <= 14; u++)
      for (let w = -14; w <= 14; w++) {
        const x = (u - w) * h;
        const y = (u + w) * h - 0;
        if (Math.abs(x) + Math.abs(y) > 42.5 || Math.hypot(x, y) < 21) continue;
        const fixed = Math.abs(x) + Math.abs(y) > 32 && (y < -30 || x < -30 || x > 30);
        const acc = y > 38 && Math.abs(x) < 1;
        lattice.push({ x, y, fixed, acc });
      }
    g.lattice = lattice;
    lattice.forEach((p, c) => {
      if (!p.fixed && !p.acc) cells.push(one([[p.x, p.y]], { c }));
    });
  } else if (form === 'flow') {
    view = [0, 0, 200, 100];
    origin = [100, 50];
    logo = { x: 36, y: 50, scale: 1.5 };
    const rows = [30, 43.3, 56.7, 70];
    const M = 23;
    const amp = 3;
    const X = (i: number) => 74 + i * 5.2;
    const x0 = 66;
    const x1 = 196;
    const bend = (x: number) => 3.5 * Math.sin((Math.PI * 2 * (x - x0)) / (x1 - x0));
    Object.assign(g, { rows, M, amp, X, x0, x1, bend });
    rows.forEach((y, ri) => {
      for (let k = 0; k < M; k++) {
        const x = X(k);
        const b = bend(x);
        cells.push({ levels: 2, read: 'contrast', points: [[x, y + b + amp], [x, y + b - amp]], ri, k });
      }
    });
  } else if (form === 'chevron') {
    const K = 16;
    const x0 = -36;
    const dx = 72 / 16;
    Object.assign(g, { K, x0, dx, amp: 2.6 });
    for (let r = 0; r < 8; r++) {
      const y = -34.3 + r * 9.8;
      for (let k = 0; k < K; k++) {
        const x = x0 + (k + 0.5) * dx;
        const clear = (Math.abs(y) < 17.5 && Math.abs(x) < Math.sqrt(Math.max(0, 21 * 21 - y * y)) + 3) || (r === 0 && k === 0);
        if (!clear) cells.push(one([[x, y]], { ri: r, k }));
      }
    }
    g.dot = [41, 41];
  } else throw new RangeError(`"${key}" is not a form key`);

  const sweep = KEYED.includes(form) || form === 'halftone';
  const bits = cells.reduce((s, c) => s + Math.log2(c.levels), 0);
  const bytes = Math.floor(bits / 8);
  const repair = bytes - 6;
  const seed = 7e4 + KEY_IDS[key] * 1e3;
  const ring: RingLayout = {
    rings: [{ r: 1, n: bytes * 8 }],
    big: 0.04,
    small: 0.02,
    words: 1,
    symbol: 8,
    n: bytes,
    k: 6,
    mask: Array.from({ length: bytes * 8 }, (_, i) => (hash01(seed + i) < 0.5 ? 1 : 0)),
  };
  return {
    key,
    form,
    pattern,
    view: { x: view[0], y: view[1], w: view[2], h: view[3] },
    logo,
    cells,
    bits,
    bytes,
    repair,
    maxErrors: Math.min(repair >= 8 ? 4 : 3, Math.floor(repair / 2)),
    origin,
    sweep,
    ring,
    pad: Array.from({ length: bits - bytes * 8 }, (_, i) => (hash01(seed + 500 + i) < 0.5 ? 1 : 0)),
    payload: numberPayload(ring, { check: 8 }),
    g,
  };
}

const layouts = new Map<FormKey, Layout>();

/** A form key's layout with its geometry, for drawing and scanning. */
export function layoutOf(key: FormKey): Layout {
  if (!isFormKey(key)) throw new RangeError(`"${key}" is not a form key`);
  let lay = layouts.get(key);
  if (!lay) {
    lay = build(key);
    layouts.set(key, lay);
  }
  return lay;
}

/** A form key's layout: its cells in reading order, frame and word. Throws for an unknown key. */
export const formLayout = (key: FormKey): FormLayout => layoutOf(key);

/** The biggest number a form holds: 2^40 − 1. */
export const FORM_MAX = 2 ** 40 - 1;

/**
 * A number as the form's cell values in reading order: 0 or 1 for two-level
 * cells, 0 to 3 for four-level ones. Throws for a number past `FORM_MAX`.
 */
export function encodeForm(key: FormKey, value: number): number[] {
  const lay = layoutOf(key);
  if (!(Number.isSafeInteger(value) && value >= 0 && value <= FORM_MAX)) throw new RangeError(`${value} is not a whole number from 0 to 2^40 − 1`);
  const bits = layBits(lay.ring, lay.payload.encode(value)).concat(lay.pad);
  const out: number[] = [];
  let at = 0;
  for (const c of lay.cells) {
    let v = 0;
    for (let b = Math.log2(c.levels); b > 0; b--) v = (v << 1) | bits[at++];
    // Gray to plain: neighbouring lengths differ in one bit.
    let plain = v;
    for (let s = v >> 1; s; s >>= 1) plain ^= s;
    out.push(plain);
  }
  return out;
}

/**
 * Cell values back to the number, fixing bad bytes; with `sure` (each cell's
 * confidence, 0 to 1) the least sure are tried as erasures when that's not
 * enough. Null when they don't read.
 */
export function readForm(key: FormKey, values: readonly number[], sure?: readonly number[]): { value: number; err: number; erased?: number } | null {
  const lay = layoutOf(key);
  if (values.length !== lay.cells.length) throw new RangeError(`the ${key} form has ${lay.cells.length} cells, not ${values.length}`);
  const bits: number[] = [];
  const conf: number[] = [];
  lay.cells.forEach((c, i) => {
    const v = values[i] | 0;
    const gray = v ^ (v >> 1);
    for (let b = Math.log2(c.levels) - 1; b >= 0; b--) {
      bits.push((gray >> b) & 1);
      conf.push(sure ? sure[i] : 1);
    }
  });
  const n = lay.bytes * 8;
  const r = layRead(lay.ring, bits.slice(0, n), lay.maxErrors, sure ? { sure: conf.slice(0, n) } : {});
  if (!r) return null;
  const value = lay.payload.accept(r.data);
  if (value === null) return null;
  return r.erased ? { value, err: r.err, erased: r.erased } : { value, err: r.err };
}
