// Scanning code forms in a photo. The picture is flattened to ink (dark
// against its own local paper), the form is found by its fingerprint (the
// points that are ink, or paper, on every code of the form), the fit is
// refined, and each cell is read through the perspective fit. Wrong fits
// fail the Reed-Solomon word and its CRC, so the search tries several.

import { drawForm } from './form-draw.js';
import { layoutOf, readForm, type FormKey, type Layout } from './forms.js';
import { rasterize } from './raster.js';
import { checkPixels, type Pixels } from './scan.js';

type Pt = [number, number];
type H = number[];

/** A picture as ink: 0 paper to 1 ink, with where the ink sits and how far it spreads. */
interface Ink {
  w: number;
  h: number;
  p: Float32Array;
  cx: number;
  cy: number;
  rms: number;
}

/** Ink in a picture, from 0 (paper) to 1, against the brightest paper near each pixel. */
function inkOf(img: Pixels): Ink {
  const w = img.width;
  const h = img.height;
  const n = w * h;
  const d = img.data;
  const lum = new Float32Array(n);
  for (let i = 0; i < n; i++) lum[i] = (d[i * 4] * 0.2126 + d[i * 4 + 1] * 0.7152 + d[i * 4 + 2] * 0.0722) / 255;
  // The paper's brightness: the picture shrunk 4×, the brightest near each pixel, smoothed.
  const B = 4;
  const sw = Math.ceil(w / B);
  const sh = Math.ceil(h / B);
  const small = new Float32Array(sw * sh);
  for (let y = 0; y < sh; y++)
    for (let x = 0; x < sw; x++) {
      let s = 0;
      let c = 0;
      for (let j = 0; j < B; j++)
        for (let i = 0; i < B; i++) {
          const px = x * B + i;
          const py = y * B + j;
          if (px < w && py < h) {
            s += lum[py * w + px];
            c++;
          }
        }
      small[y * sw + x] = s / c;
    }
  const r = Math.max(2, Math.round(Math.min(sw, sh) / 9));
  const pass = (src: Float32Array, along: boolean, max: boolean) => {
    const out = new Float32Array(sw * sh);
    for (let y = 0; y < sh; y++)
      for (let x = 0; x < sw; x++) {
        let v = 0;
        let c = 0;
        for (let k = -r; k <= r; k++) {
          const px = along ? x + k : x;
          const py = along ? y : y + k;
          if (px < 0 || py < 0 || px >= sw || py >= sh) continue;
          const s = src[py * sw + px];
          if (max) {
            if (s > v) v = s;
          } else {
            v += s;
            c++;
          }
        }
        out[y * sw + x] = max ? v : v / c;
      }
    return out;
  };
  const paper = pass(pass(pass(pass(small, true, true), false, true), true, false), false, false);
  const rel = new Float32Array(n);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const pp = paper[Math.min(sh - 1, (y / B) | 0) * sw + Math.min(sw - 1, (x / B) | 0)];
      rel[y * w + x] = Math.min(1.2, lum[y * w + x] / Math.max(0.03, pp));
    }
  // Otsu's threshold between ink and paper.
  const hist = new Float64Array(256);
  for (let i = 0; i < n; i++) hist[Math.min(255, Math.round((rel[i] / 1.2) * 255))]++;
  let total = 0;
  for (let i = 0; i < 256; i++) total += i * hist[i];
  let below = 0;
  let count = 0;
  let best = 0;
  let cut = 200;
  for (let i = 0; i < 256; i++) {
    count += hist[i];
    if (!count) continue;
    const rest = n - count;
    if (!rest) break;
    below += i * hist[i];
    const m0 = below / count;
    const m1 = (total - below) / rest;
    const between = count * rest * (m0 - m1) * (m0 - m1);
    if (between > best) {
      best = between;
      cut = i;
    }
  }
  const t = (cut / 255) * 1.2;
  let dark = 0;
  let darkN = 0;
  for (let i = 0; i < n; i++)
    if (rel[i] < t) {
      dark += rel[i];
      darkN++;
    }
  dark /= darkN || 1;
  const span = Math.max(0.08, 1 - dark);
  const raw = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const v = (1 - rel[i]) / span;
    raw[i] = v < 0 ? 0 : v > 1 ? 1 : v;
  }
  const p = new Float32Array(n);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let s = 0;
      let c = 0;
      for (let j = Math.max(0, y - 1); j <= Math.min(h - 1, y + 1); j++)
        for (let i = Math.max(0, x - 1); i <= Math.min(w - 1, x + 1); i++) {
          s += raw[j * w + i];
          c++;
        }
      p[y * w + x] = s / c;
    }
  let cx = 0;
  let cy = 0;
  let mass = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (p[y * w + x] > 0.5) {
        cx += x;
        cy += y;
        mass++;
      }
  cx /= mass || 1;
  cy /= mass || 1;
  let spread = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (p[y * w + x] > 0.5) spread += (x - cx) * (x - cx) + (y - cy) * (y - cy);
  return { w, h, p, cx, cy, rms: Math.sqrt(spread / (mass || 1)) };
}

/** Ink at a point, between pixels. */
function smooth(ink: Ink, x: number, y: number): number {
  if (!(x >= 0 && y >= 0 && x < ink.w - 1 && y < ink.h - 1)) return 0;
  const i = x | 0;
  const j = y | 0;
  const fx = x - i;
  const fy = y - j;
  const at = j * ink.w + i;
  const p = ink.p;
  return p[at] * (1 - fx) * (1 - fy) + p[at + 1] * fx * (1 - fy) + p[at + ink.w] * (1 - fx) * fy + p[at + ink.w + 1] * fx * fy;
}

/** Ink at the nearest pixel. */
function nearest(ink: Ink, x: number, y: number): number {
  const i = Math.round(x);
  const j = Math.round(y);
  return i < 0 || j < 0 || i >= ink.w || j >= ink.h ? 0 : ink.p[j * ink.w + i];
}

/**
 * The points every code of a form has ink at (1) or paper at (0), with
 * where its ink sits and how far it spreads.
 */
interface Fingerprint {
  pts: [number, number, 0 | 1][];
  c: Pt;
  rms: number;
}

/** A small, fast generator of numbers in [0, 1) (xorshift). */
function xorshift(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

/** FNV-1a of a string. */
function fnv(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h || 1;
}

const prints = new Map<string, Fingerprint>();

/**
 * A form's fingerprint, from its drawings with every cell at 0 and every
 * cell at its most. With a logo, a filled disc in the clear middle is part
 * of it; without, the middle is left out.
 */
function fingerprint(key: FormKey, withLogo: boolean): Fingerprint {
  const id = `${key}:${withLogo ? 1 : 0}`;
  const hit = prints.get(id);
  if (hit) return hit;
  const lay = layoutOf(key);
  const v = lay.view;
  const K = 6;
  const W = Math.round(v.w * K);
  const Hh = Math.round(v.h * K);
  const size = Math.max(W, Hh);
  const logo = (at: { x: number; y: number; scale: number }) => [
    { kind: 'circle' as const, x: at.x, y: at.y, r: 16 * at.scale, fill: '#000000', role: 'decoration' as const },
    {
      kind: 'path' as const,
      d: `M${at.x - 6 * at.scale} ${at.y - 6 * at.scale}L${at.x + 6 * at.scale} ${at.y - 6 * at.scale}L${at.x} ${at.y + 7 * at.scale}Z`,
      fill: '#ffffff',
      role: 'decoration' as const,
    },
  ];
  const look = (on: boolean) => {
    const img = rasterize(
      drawForm(
        key,
        lay.cells.map((c) => (on ? c.levels - 1 : 0)),
        { logo },
      ),
      { size, rows: 2 },
    );
    const k = img.width / v.w;
    return (x: number, y: number) => {
      const X = Math.round((x - v.x) * k);
      const Y = Math.round((y - v.y) * k);
      if (X < 0 || Y < 0 || X >= img.width || Y >= img.height) return 0;
      const at = (Y * img.width + X) * 4;
      return 1 - (img.data[at] + img.data[at + 1] + img.data[at + 2]) / 765;
    };
  };
  const off = look(false);
  const on = look(true);
  const rnd = xorshift(fnv(`fx-${key}`));
  const ink: [number, number, 1][] = [];
  const paper: [number, number, 0][] = [];
  const step = 1.25;
  const middle = (x: number, y: number, r: number) => Math.hypot(x - lay.logo.x, y - lay.logo.y) < r * lay.logo.scale;
  for (let y = v.y + step / 2; y < v.y + v.h; y += step)
    for (let x = v.x + step / 2; x < v.x + v.w; x += step) {
      const a = off(x, y);
      const b = on(x, y);
      if (middle(x, y, withLogo ? 11.5 : 17)) continue;
      if (a > 0.85 && b > 0.85) ink.push([x, y, 1]);
      else if (a < 0.15 && b < 0.15) paper.push([x, y, 0]);
    }
  // Where the ink sits and how far it spreads.
  const spot = () => {
    let sx = 0;
    let sy = 0;
    let sw = 0;
    const each = (fn: (x: number, y: number, m: number) => void) => {
      for (let y = v.y + step / 2; y < v.y + v.h; y += step)
        for (let x = v.x + step / 2; x < v.x + v.w; x += step) {
          if (!withLogo && middle(x, y, 16)) continue;
          fn(x, y, (off(x, y) + on(x, y)) / 2);
        }
    };
    each((x, y, m) => {
      sx += x * m;
      sy += y * m;
      sw += m;
    });
    const c: Pt = [sx / sw, sy / sw];
    let spread = 0;
    each((x, y, m) => {
      spread += m * ((x - c[0]) * (x - c[0]) + (y - c[1]) * (y - c[1]));
    });
    return { c, rms: Math.sqrt(spread / sw) };
  };
  const pick = <T>(list: T[], count: number): T[] => {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a.slice(0, count);
  };
  // Paper close to ink says the most about where the edges are.
  const edge = paper.filter((q) => ink.some((p) => Math.abs(p[0] - q[0]) < 5 && Math.abs(p[1] - q[1]) < 5));
  const open = paper.filter((q) => !edge.includes(q));
  const fp: Fingerprint = { pts: [...pick(ink, 160), ...pick(edge, 120), ...pick(open, 40)], ...spot() };
  prints.set(id, fp);
  return fp;
}

/** Solves an 8×8 linear system; null when singular. */
function solve(A: number[][], b: number[]): number[] | null {
  const N = 8;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < N; c++) {
    let piv = c;
    for (let r = c + 1; r < N; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
    [M[c], M[piv]] = [M[piv], M[c]];
    if (Math.abs(M[c][c]) < 1e-12) return null;
    for (let r = 0; r < N; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= N; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((row, i) => row[N] / row[i]);
}

/** The perspective map taking four points onto four others. */
function homography(src: Pt[], dst: Pt[]): H | null {
  const A: number[][] = [];
  const b: number[] = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = src[i];
    const [u, v] = dst[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    b.push(v);
  }
  const h = solve(A, b);
  return h ? [...h, 1] : null;
}

const apply = (h: H, x: number, y: number): Pt => {
  const w = h[6] * x + h[7] * y + 1;
  return [(h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w];
};

/** Four corners round the form's origin, 40% of its view out each way. */
function corners(lay: Layout): Pt[] {
  const [ox, oy] = lay.origin;
  const dx = lay.view.w * 0.4;
  const dy = lay.view.h * 0.4;
  return [
    [ox - dx, oy - dy],
    [ox + dx, oy - dy],
    [ox + dx, oy + dy],
    [ox - dx, oy + dy],
  ];
}

/** Where the corners land for the form at centre C, scale s and turn th. */
function placed(lay: Layout, C: Pt, s: number, th: number): Pt[] {
  const c = Math.cos(th);
  const sn = Math.sin(th);
  const [ox, oy] = lay.origin;
  return corners(lay).map(([x, y]) => {
    const dx = x - ox;
    const dy = y - oy;
    return [C[0] + s * (c * dx - sn * dy), C[1] + s * (sn * dx + c * dy)] as Pt;
  });
}

/** How well the fingerprint fits through h: 1 when every point agrees. */
function fit(ink: Ink, fp: Fingerprint, h: H, fine: boolean): number {
  const read = fine ? smooth : nearest;
  let s = 0;
  for (const [x, y, want] of fp.pts) {
    const [u, v] = apply(h, x, y);
    const k = read(ink, u, v);
    s += want ? k : 1 - k;
  }
  return s / fp.pts.length;
}

/** The fingerprint's fit for a similarity (no slant): quick, for the coarse search. */
function quickFit(ink: Ink, fp: Fingerprint, origin: Pt, C: Pt, s: number, th: number): number {
  const c = Math.cos(th);
  const sn = Math.sin(th);
  let sum = 0;
  for (const [x, y, want] of fp.pts) {
    const dx = x - origin[0];
    const dy = y - origin[1];
    const k = nearest(ink, C[0] + s * (c * dx - sn * dy), C[1] + s * (sn * dx + c * dy));
    sum += want ? k : 1 - k;
  }
  return sum / fp.pts.length;
}

/** Each cell's value through h, and how sure it is (0 to 1). */
function readCells(ink: Ink, lay: Layout, h: H): { values: number[]; sure: number[] } {
  const values: number[] = [];
  const sure: number[] = [];
  for (const c of lay.cells) {
    if (c.read === 'contrast') {
      const a = apply(h, c.points[0][0], c.points[0][1]);
      const b = apply(h, c.points[1][0], c.points[1][1]);
      const ka = smooth(ink, a[0], a[1]);
      const kb = smooth(ink, b[0], b[1]);
      values.push(kb > ka ? 1 : 0);
      sure.push(Math.min(1, Math.abs(kb - ka) * 1.5));
      continue;
    }
    if (c.read === 'mean') {
      let m = 0;
      for (const p of c.points) {
        const q = apply(h, p[0], p[1]);
        m += smooth(ink, q[0], q[1]);
      }
      m /= c.points.length;
      values.push(m > 0.5 ? 1 : 0);
      sure.push(Math.min(1, Math.abs(m - 0.5) * 2));
      continue;
    }
    let count = 0;
    let least = 1;
    for (const p of c.points) {
      const q = apply(h, p[0], p[1]);
      const k = smooth(ink, q[0], q[1]);
      if (k > 0.5) count++;
      least = Math.min(least, Math.abs(k - 0.5) * 2);
    }
    values.push(Math.min(c.levels - 1, count));
    sure.push(least);
  }
  return { values, sure };
}

interface Pose {
  C: Pt;
  s: number;
  th: number;
  sc: number;
}

/** Hill-climbs a similarity (centre, scale, turn) to fit the fingerprint better. */
function refinePose(ink: Ink, fp: Fingerprint, lay: Layout, start: Pose): Pose & { dst: Pt[] } {
  const src = corners(lay);
  const score = (p: Pose) => {
    const h = homography(src, placed(lay, p.C, p.s, p.th));
    return h ? fit(ink, fp, h, true) : 0;
  };
  let cur: Pose = { C: [start.C[0], start.C[1]], s: start.s, th: start.th, sc: 0 };
  cur.sc = score(cur);
  const step = { a: (2 * Math.PI) / 180, s: 0.03, c: 1.5 * start.s };
  for (let i = 0; i < 50; i++) {
    let moved = false;
    for (const [what, sign] of [['th', 1], ['th', -1], ['s', 1], ['s', -1], ['x', 1], ['x', -1], ['y', 1], ['y', -1]] as const) {
      const next: Pose = { C: [cur.C[0], cur.C[1]], s: cur.s, th: cur.th, sc: 0 };
      if (what === 'th') next.th += sign * step.a;
      else if (what === 's') next.s *= 1 + sign * step.s;
      else if (what === 'x') next.C[0] += sign * step.c;
      else next.C[1] += sign * step.c;
      next.sc = score(next);
      if (next.sc > cur.sc) {
        cur = next;
        moved = true;
      }
    }
    if (!moved) {
      step.a /= 2;
      step.s /= 2;
      step.c /= 2;
      if (step.a < (0.03 * Math.PI) / 180) break;
    }
  }
  return { ...cur, dst: placed(lay, cur.C, cur.s, cur.th) };
}

/** Hill-climbs the four corners one at a time (and together: moved, turned, scaled) for slant. */
function refineCorners(ink: Ink, fp: Fingerprint, lay: Layout, start: Pt[], reach: number): Pt[] {
  const src = corners(lay);
  let dst = start.map((p) => [p[0], p[1]] as Pt);
  let h = homography(src, dst);
  let best = h ? fit(ink, fp, h, true) : 0;
  const tryDst = (next: Pt[]) => {
    const hh = homography(src, next);
    if (!hh) return false;
    const s = fit(ink, fp, hh, true);
    if (s <= best) return false;
    best = s;
    dst = next;
    h = hh;
    return true;
  };
  let step = reach;
  for (let i = 0; i < 60 && step > 0.08; i++) {
    let moved = false;
    for (let c = 0; c < 4; c++)
      for (let axis = 0; axis < 2; axis++)
        for (const sign of [-1, 1]) {
          const next = dst.map((p) => [p[0], p[1]] as Pt);
          next[c][axis] += sign * step;
          if (tryDst(next)) moved = true;
        }
    const mx = (dst[0][0] + dst[2][0]) / 2;
    const my = (dst[0][1] + dst[2][1]) / 2;
    for (const [kind, a] of [[step, 0], [-step, 0], [0, step], [0, -step], ['r', 1], ['r', -1], ['s', 1], ['s', -1]] as const) {
      const next = dst.map(([x, y]): Pt => {
        if (kind === 'r') {
          const t = (a * step) / 80;
          const c = Math.cos(t);
          const s = Math.sin(t);
          return [mx + c * (x - mx) - s * (y - my), my + s * (x - mx) + c * (y - my)];
        }
        if (kind === 's') {
          const f = 1 + (a * step) / 120;
          return [mx + f * (x - mx), my + f * (y - my)];
        }
        return [x + kind, y + a];
      });
      if (tryDst(next)) moved = true;
    }
    if (!moved) step /= 2;
  }
  return dst;
}

/** How `scanForm` searches. */
export interface FormScanOptions {
  /** Distinct coarse fits to refine and read; 10 unless given. */
  tops?: number;
  /** For forms that look alike turned, try every turn of the best fits when nothing else reads; true unless given. */
  sweep?: boolean;
  /**
   * Whether the code has a filled logo in its clear middle, as most do: the
   * scanner then uses it to find the code. True unless given; with false
   * the middle is ignored, for codes with an empty or open logo.
   */
  logo?: boolean;
}

/** What `scanForm` found. */
export interface FormScan {
  /** The number read, the bytes fixed and the unsure cells decoded as erasures (when used); null when nothing read. */
  read: { value: number; err: number; erased?: number } | null;
  /** Where the form's frame corners land in the picture when it read: top-left, top-right, bottom-right, bottom-left of the box 80% of its view round its origin. */
  corners: Pt[] | null;
  /** How well the best coarse fit matched the form's fingerprint, 0 to 1. */
  score: number;
}

/**
 * Finds and reads a code form in a picture (RGBA pixels, as `shoot` and
 * canvas image data give). The code may be turned any way, slanted, small
 * or large in the frame.
 */
export function scanForm(img: Pixels, key: FormKey, opt: FormScanOptions = {}): FormScan {
  checkPixels(img);
  const lay = layoutOf(key);
  const fp = fingerprint(key, opt.logo ?? true);
  const ink = inkOf(img);
  const origin = lay.origin;
  // Coarse search: turns every 4°, five scales, a 5×5 grid of shifts round the ink's centre.
  const tries: Pose[] = [];
  for (let a = 0; a < 90; a++) {
    const th = (a * 4 * Math.PI) / 180;
    const c = Math.cos(th);
    const sn = Math.sin(th);
    for (const f of [0.86, 0.93, 1, 1.07, 1.14]) {
      const s = (ink.rms / fp.rms) * f;
      const dx = fp.c[0] - origin[0];
      const dy = fp.c[1] - origin[1];
      const base: Pt = [ink.cx - s * (c * dx - sn * dy), ink.cy - s * (sn * dx + c * dy)];
      for (let j = -2; j <= 2; j++)
        for (let i = -2; i <= 2; i++) {
          const C: Pt = [base[0] + i * 3 * s, base[1] + j * 3 * s];
          tries.push({ C, s, th, sc: quickFit(ink, fp, origin, C, s, th) });
        }
    }
  }
  tries.sort((a, b) => b.sc - a.sc);
  const tops: Pose[] = [];
  for (const t of tries) {
    if (tops.length >= (opt.tops ?? 10)) break;
    const apart = tops.every((u) => {
      const turn = Math.abs(((((t.th - u.th) * 180) / Math.PI + 540) % 360) - 180);
      return turn > 6 || Math.hypot(t.C[0] - u.C[0], t.C[1] - u.C[1]) > 3 * t.s || Math.abs(t.s / u.s - 1) > 0.04;
    });
    if (apart) tops.push(t);
  }
  const fits = tops.map((t) => refinePose(ink, fp, lay, t)).sort((a, b) => b.sc - a.sc);
  const src = corners(lay);
  const attempt = (dst: Pt[]): FormScan | null => {
    const h = homography(src, dst);
    if (!h) return null;
    const { values, sure } = readCells(ink, lay, h);
    const read = readForm(key, values, sure);
    return read ? { read, corners: dst, score: tops[0]?.sc ?? 0 } : null;
  };
  const turned = (dst: Pt[], th: number, f: number): Pt[] => {
    let mx = 0;
    let my = 0;
    for (const p of dst) {
      mx += p[0] / 4;
      my += p[1] / 4;
    }
    const c = Math.cos(th);
    const s = Math.sin(th);
    return dst.map(([x, y]) => {
      const dx = (x - mx) * f;
      const dy = (y - my) * f;
      return [mx + c * dx - s * dy, my + s * dx + c * dy] as Pt;
    });
  };
  for (let i = 0; i < fits.length; i++) {
    const t = fits[i];
    let r = attempt(t.dst);
    if (r) return r;
    if (i < 4)
      for (let a = -10; a <= 10; a += 0.5)
        for (const f of [1, 0.98, 1.02]) {
          if (!a && f === 1) continue;
          if ((r = attempt(turned(t.dst, (a * Math.PI) / 180, f)))) return r;
        }
    if (opt.sweep !== false && lay.sweep && i < 2)
      for (let a = 1; a < 360; a++) if ((r = attempt(turned(t.dst, (a * Math.PI) / 180, 1)))) return r;
    if (i < 3) {
      const dst = refineCorners(ink, fp, lay, t.dst, 1.5 * t.s);
      if ((r = attempt(dst))) return r;
      for (let a = -6; a <= 6; a += 0.5) if (a && (r = attempt(turned(dst, (a * Math.PI) / 180, 1)))) return r;
    }
  }
  return { read: null, corners: null, score: tops.length ? tops[0].sc : 0 };
}
