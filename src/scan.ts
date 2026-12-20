// Reading a ring code from pixels.
//
// The anchor is a dark band round a light middle: its inner edge is the unit
// circle the layout is measured in. The scanner finds dark regions shaped like
// a band, fits an ellipse to the inner edge (a code seen at a slant), guesses
// the slant from where the bubbles sit, then samples every slot at each turn
// and hands the bits to the layout's Reed-Solomon words.

import type { Anchor, RingAnchor } from './anchor.js';
import { BIT_THRESHOLD, layRead, type RingLayout } from './layout.js';

export type { Anchor, RingAnchor, SquareAnchor } from './anchor.js';

/** RGBA pixels, row by row (an ImageData, or the same shape). */
export interface Pixels {
  width: number;
  height: number;
  data: ArrayLike<number>;
}

export interface RingScanOptions {
  /** Bad digits each word may fix; 3 unless given. */
  maxErr?: number;
  /** Camera frames: try only the likeliest few rings and slants (the next frame is the retry). */
  quick?: boolean;
  /**
   * When nothing reads plainly, mark the digits of slots sampled close to the
   * threshold as erasures and try again at the likeliest slants. On unless
   * false.
   */
  erasures?: boolean;
}

/** What a look at a picture found: the ring (its centre and inner radius, in pixels), and what it holds if it read. */
export interface RingScan<T> {
  ring: { x: number; y: number; r: number } | null;
  /** `err` counts the digits fixed; `erased`, there only when used, the unsure digits that were decoded as erasures. */
  read: { value: T; err: number; erased?: number } | null;
}

type Affine = [number, number, number, number];

/** A ring found in a picture: the inner edge's centre, and M taking the unit circle onto it. */
interface Found {
  x: number;
  y: number;
  M: Affine;
  score: number;
}

/**
 * Finds a ring code laid out as `lay` round `anchor` and reads it. `accept`
 * turns the data digits into a value, or null to reject them (a failed check
 * of its own), and the scan goes on looking.
 */
export function scanRing<T>(
  img: Pixels,
  lay: RingLayout,
  anchor: Anchor,
  accept: (data: number[]) => T | null,
  opt: RingScanOptions = {},
): RingScan<T> {
  if (anchor.shape === 'square') throw new Error('square anchors are not scanned yet');
  const W = img.width;
  const H = img.height;
  const D = img.data;
  const n = W * H;
  const g = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const k = i * 4;
    g[i] = 0.299 * D[k] + 0.587 * D[k + 1] + 0.114 * D[k + 2];
  }
  const I = new Float64Array((W + 1) * (H + 1));
  for (let y = 0; y < H; y++) {
    let s = 0;
    for (let x = 0; x < W; x++) {
      s += g[y * W + x];
      I[(y + 1) * (W + 1) + x + 1] = I[y * (W + 1) + x + 1] + s;
    }
  }
  const hw = Math.max(6, Math.round(Math.min(W, H) / 12));
  const dk = new Uint8Array(n);
  for (let y = 0; y < H; y++) {
    const y0 = Math.max(0, y - hw);
    const y1 = Math.min(H, y + hw + 1);
    for (let x = 0; x < W; x++) {
      const x0 = Math.max(0, x - hw);
      const x1 = Math.min(W, x + hw + 1);
      const a = (y1 - y0) * (x1 - x0);
      const m = (I[y1 * (W + 1) + x1] - I[y0 * (W + 1) + x1] - I[y1 * (W + 1) + x0] + I[y0 * (W + 1) + x0]) / a;
      dk[y * W + x] = g[y * W + x] < m * 0.84 - 4 ? 1 : 0;
    }
  }
  // Connected dark regions; the anchor's band is a big ring-shaped one.
  const lab = new Int32Array(n);
  const st = new Int32Array(n);
  const C: { L: number; cnt: number; mx: number; my: number; A: Affine; score?: number }[] = [];
  let L = 0;
  const spots: number[] = [];
  for (let p0 = 0; p0 < n; p0++) {
    if (!dk[p0] || lab[p0]) continue;
    L++;
    let sp = 0;
    let cnt = 0;
    let x0 = W;
    let x1 = 0;
    let y0 = H;
    let y1 = 0;
    let sx = 0;
    let sy = 0;
    let sxx = 0;
    let syy = 0;
    let sxy = 0;
    st[sp++] = p0;
    lab[p0] = L;
    while (sp) {
      const p = st[--sp];
      const x = p % W;
      const y = (p - x) / W;
      cnt++;
      sx += x;
      sy += y;
      sxx += x * x;
      syy += y * y;
      sxy += x * y;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (x > 0 && dk[p - 1] && !lab[p - 1]) {
        lab[p - 1] = L;
        st[sp++] = p - 1;
      }
      if (x < W - 1 && dk[p + 1] && !lab[p + 1]) {
        lab[p + 1] = L;
        st[sp++] = p + 1;
      }
      if (y > 0 && dk[p - W] && !lab[p - W]) {
        lab[p - W] = L;
        st[sp++] = p - W;
      }
      if (y < H - 1 && dk[p + W] && !lab[p + W]) {
        lab[p + W] = L;
        st[sp++] = p + W;
      }
    }
    const bw = x1 - x0 + 1;
    const bh = y1 - y0 + 1;
    // Small dark spots: maybe the code's bubbles, which show how the code is tilted.
    if (cnt >= 3 && bw < Math.min(W, H) * 0.1 && bh < Math.min(W, H) * 0.1) spots.push(sx / cnt, sy / cnt);
    if (bw < Math.min(W, H) * 0.16 || bh < Math.min(W, H) * 0.16) continue;
    const asp = bw / bh;
    const fill = cnt / (bw * bh);
    const mx = (x0 + x1) / 2;
    const my = (y0 + y1) / 2;
    if (asp < 0.6 || asp > 1.67 || fill < 0.05 || fill > 0.45) continue;
    if (lab[Math.round(my) * W + Math.round(mx)] === L) continue;
    const ux = sx / cnt;
    const uy = sy / cnt;
    const cxx = sxx / cnt - ux * ux;
    const cyy = syy / cnt - uy * uy;
    const cxy = sxy / cnt - ux * uy;
    const s2 = (1 + anchor.outer * anchor.outer) / 4;
    // The band's affine shape from its second moments: A = sqrt(cov/s2), symmetric.
    const a = cxx / s2;
    const b = cxy / s2;
    const d = cyy / s2;
    const dt = a * d - b * b;
    if (dt <= 0) continue;
    const sd = Math.sqrt(dt);
    const tt = Math.sqrt(a + d + 2 * sd);
    C.push({ L, cnt, mx: ux, my: uy, A: [(a + sd) / tt, b / tt, b / tt, (d + sd) / tt] });
  }
  C.sort((a, b) => b.cnt - a.cnt);
  const at = (x: number, y: number) => {
    const X = Math.round(x);
    const Y = Math.round(y);
    return X < 0 || Y < 0 || X >= W || Y >= H ? 0 : dk[Y * W + X];
  };
  const found: Found[] = [];
  for (const c of C.slice(0, 10)) {
    // The band's inner edge, where the light middle meets the dark band, is radius 1. It stays
    // sharp whatever is round the code: the outer edge runs into a dark page. Walk out to it.
    const s0 = Math.sqrt(Math.abs(c.A[0] * c.A[3] - c.A[1] * c.A[2])) || 1;
    const U = c.A.map((v) => v / s0) as Affine;
    const px: number[] = [];
    const py: number[] = [];
    for (let k = 0; k < 96; k++) {
      const t = (k * Math.PI) / 48;
      const dx = (U[0] * Math.cos(t) + U[1] * Math.sin(t)) * s0;
      const dy = (U[2] * Math.cos(t) + U[3] * Math.sin(t)) * s0;
      for (let r = 0.3; r < 1.6; r += 0.004) {
        const X = Math.round(c.mx + dx * r);
        const Y = Math.round(c.my + dy * r);
        if (X < 0 || Y < 0 || X >= W || Y >= H) break;
        if (lab[Y * W + X] === c.L) {
          px.push(c.mx + dx * (r - 0.002));
          py.push(c.my + dy * (r - 0.002));
          break;
        }
      }
    }
    if (px.length < 60) continue;
    const e = fitEllipse(px, py, c.mx, c.my, s0);
    if (!e) continue;
    // A real code: dark band all the way round, light inside it.
    const ring = (r: number) => {
      let v = 0;
      for (let k = 0; k < 96; k++) {
        const t = (k * Math.PI) / 48;
        const u = r * Math.cos(t);
        const w = r * Math.sin(t);
        v += at(e.x + e.M[0] * u + e.M[1] * w, e.y + e.M[2] * u + e.M[3] * w);
      }
      return v / 96;
    };
    const score = ring(1.07) - ring(0.9);
    if (score > 0.5) found.push({ ...e, score });
  }
  found.sort((a, b) => b.score - a.score);
  const me = opt.maxErr == null ? 3 : opt.maxErr;
  let best: { value: T; err: number; at: Found } | null = null;
  // Reads that needed erasures: used only when nothing reads without them.
  const unsure: { best: { value: T; err: number; erased: number; at: Found } | null } = { best: null };
  for (const c of found.slice(0, opt.quick ? 2 : 4)) {
    const guess = slant(c, spots, opt.quick ? 2 : 4, lay, anchor);
    // The bubbles' best guesses first; a photo then tries every slant, a camera frame leaves it to the next frame.
    const tries = opt.quick ? guess : [...guess, ...TILTS.map((v) => ({ v, sc: SCALES }))];
    for (let t = 0; t < tries.length; t++) {
      const { v, sc } = tries[t];
      // Erasures only at the likeliest slants, where a wrong read is least likely.
      const r = readAt(ringLook(at, c, v), sc, lay, accept, opt.erasures !== false && t < guess.length ? { found: c, out: unsure } : null, me);
      if (r && (!best || r.err < best.err)) best = { ...r, at: c };
      if (best && best.err === 0) break;
    }
    if (best && best.err === 0) break;
  }
  const top = best?.at ?? unsure.best?.at ?? found[0];
  const ring = top ? { x: top.x, y: top.y, r: Math.sqrt(Math.abs(top.M[0] * top.M[3] - top.M[1] * top.M[2])) } : null;
  if (best) return { ring, read: { value: best.value, err: best.err } };
  const u = unsure.best;
  return { ring, read: u ? { value: u.value, err: u.err, erased: u.erased } : null };
}

/**
 * The ellipse through edge points (a conic fit, refitted without the worst
 * fifth), as its centre and the symmetric M taking the unit circle onto it.
 * Points are measured from ox,oy in units of s for a well-sized fit.
 */
function fitEllipse(px: number[], py: number[], ox: number, oy: number, s: number): { x: number; y: number; M: Affine } | null {
  let use = px.map((_, i) => i);
  let out: { x: number; y: number; M: Affine } | null = null;
  for (let pass = 0; pass < 2; pass++) {
    // a x² + b xy + c y² + d x + e y = 1, least squares.
    const N = Array.from({ length: 5 }, () => new Array<number>(6).fill(0));
    for (const i of use) {
      const x = (px[i] - ox) / s;
      const y = (py[i] - oy) / s;
      const row = [x * x, x * y, y * y, x, y];
      for (let r = 0; r < 5; r++) {
        for (let k = 0; k < 5; k++) N[r][k] += row[r] * row[k];
        N[r][5] += row[r];
      }
    }
    const q = solve(N);
    if (!q) return out;
    const [a, b, c, d, e] = q;
    const det = 4 * a * c - b * b;
    if (det <= 0) return out;
    // Centre: grad = 0.
    const x0 = (b * e - 2 * c * d) / det;
    const y0 = (b * d - 2 * a * e) / det;
    const k = 1 - (a * x0 * x0 + b * x0 * y0 + c * y0 * y0 + d * x0 + e * y0);
    if (k <= 0) return out;
    // Q = [[a, b/2], [b/2, c]] / k; M = sqrt(Q⁻¹), in pixels.
    const qa = a / k;
    const qb = b / 2 / k;
    const qc = c / k;
    const qd = qa * qc - qb * qb;
    if (qd <= 0) return out;
    const pa = qc / qd;
    const pb = -qb / qd;
    const pc = qa / qd;
    const sd = Math.sqrt(pa * pc - pb * pb);
    const tt = Math.sqrt(pa + pc + 2 * sd);
    out = { x: ox + x0 * s, y: oy + y0 * s, M: [((pa + sd) / tt) * s, (pb / tt) * s, (pb / tt) * s, ((pc + sd) / tt) * s] };
    // How far each point is off the ellipse, in inner radii; drop the worst fifth and fit again.
    const res = use.map((i) => {
      const x = (px[i] - ox) / s - x0;
      const y = (py[i] - oy) / s - y0;
      return { i, d: Math.abs(Math.sqrt(qa * x * x + 2 * qb * x * y + qc * y * y) - 1) };
    });
    res.sort((u, w) => u.d - w.d);
    use = res.slice(0, Math.ceil(res.length * 0.8)).map((r) => r.i);
  }
  return out;
}

/** Gaussian elimination on an n×(n+1) system, or null when it's singular. */
function solve(N: number[][]): number[] | null {
  const n = N.length;
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(N[r][i]) > Math.abs(N[p][i])) p = r;
    if (Math.abs(N[p][i]) < 1e-12) return null;
    [N[i], N[p]] = [N[p], N[i]];
    for (let r = 0; r < n; r++) {
      if (r === i) continue;
      const f = N[r][i] / N[i][i];
      for (let k = i; k <= n; k++) N[r][k] -= f * N[i][k];
    }
  }
  return N.map((row, i) => row[n] / row[i]);
}

const SCALES = [1, 0.97, 1.03, 0.94, 1.06];
const QUICK = [1, 0.97, 1.03];

/**
 * A camera at a slant sees the inner edge as an ellipse but the code's middle
 * off the ellipse's centre, nearer the far side. Each tilt [vx, vy] is a
 * projective map that keeps the unit circle and moves the middle to v
 * (a Lorentz boost, as in the Klein disc), tried before the edge's ellipse:
 * straight on first, then more and more slant all round.
 */
const tiltsTo = (steps: number[], dirs: number) => {
  const o: [number, number][] = [[0, 0]];
  for (const m of steps) for (let k = 0; k < dirs; k++) o.push([m * Math.cos((2 * Math.PI * k) / dirs), m * Math.sin((2 * Math.PI * k) / dirs)]);
  return o;
};
const TILTS = tiltsTo([0.04, 0.08, 0.12, 0.16], 12);
const FINE = tiltsTo([0.02, 0.04, 0.06, 0.08, 0.1, 0.12, 0.14, 0.16, 0.18, 0.2], 24);
const SIZES = [0.94, 0.97, 1, 1.03, 1.06];

/** The code's middle as the tilt [vx, vy] moves it: a point on the unit circle taken back by -v. */
function unboost(x: number, y: number, vx: number, vy: number): [number, number] {
  const vv = vx * vx + vy * vy;
  if (!vv) return [x, y];
  const g = 1 / Math.sqrt(1 - vv);
  const vd = -(vx * x + vy * y);
  const w = g * (vd + 1);
  return [(x + ((g - 1) * vd * -vx) / vv - g * vx) / w, (y + ((g - 1) * vd * -vy) / vv - g * vy) / w];
}

/**
 * The likeliest few slants and sizes for a ring, from the dark spots inside
 * it: the code's bubbles sit on the layout's rings, so the right slant puts
 * them back on those rings. Straight on is always among them.
 */
function slant(c: Found, spots: number[], k: number, lay: RingLayout, anchor: RingAnchor): { v: [number, number]; sc: number[] }[] {
  const M = c.M;
  const d = M[0] * M[3] - M[1] * M[2];
  const P: [number, number][] = [];
  for (let i = 0; i < spots.length; i += 2) {
    const X = spots[i] - c.x;
    const Y = spots[i + 1] - c.y;
    const x = (M[3] * X - M[1] * Y) / d;
    const y = (-M[2] * X + M[0] * Y) / d;
    const r = Math.hypot(x, y);
    if (r > anchor.clear && r < lay.rings[lay.rings.length - 1].r + 0.1) P.push([x, y]);
  }
  const straight = { v: [0, 0] as [number, number], sc: QUICK };
  if (P.length < 12) return [straight];
  const scored: { v: [number, number]; s: number; cost: number }[] = [];
  for (const v of FINE) {
    const Q = P.map(([x, y]) => Math.hypot(...unboost(x, y, v[0], v[1])));
    for (const s of SIZES) {
      let cost = 0;
      for (const r of Q) {
        let m = 1;
        for (const g of lay.rings) m = Math.min(m, Math.abs(r - g.r * s));
        cost += Math.min(m, 0.04) ** 2;
      }
      scored.push({ v, s, cost });
    }
  }
  scored.sort((a, b) => a.cost - b.cost);
  const out: { v: [number, number]; sc: number[] }[] = [];
  for (const h of scored) {
    if (out.some((o) => o.v[0] === h.v[0] && o.v[1] === h.v[1])) continue;
    out.push({ v: h.v, sc: [h.s, h.s * 0.98, h.s * 1.02] });
    if (out.length >= k) break;
  }
  if (!out.some((o) => !o.v[0] && !o.v[1])) out.push(straight);
  return out;
}

/** The big-bubble radius the sampling patch was tuned for; a layout's patch is scaled from it. */
const PATCH_BIG = 0.066;


/** How dark the picture is at a point in the code's units (0 or 1), for a ring fit at the slant v. */
function ringLook(at: (x: number, y: number) => number, c: Found, v: [number, number]): (x: number, y: number) => number {
  const [vx, vy] = v;
  const vv = vx * vx + vy * vy;
  const g = 1 / Math.sqrt(1 - vv);
  const gk = vv ? (g - 1) / vv : 0;
  const M = c.M;
  return (x, y) => {
    // The boost: x' = (x + (γ-1)(v·x)v/|v|² + γv) / (γ(v·x) + γ).
    const vd = vx * x + vy * y;
    const w = g * (vd + 1);
    const u = (x + gk * vd * vx + g * vx) / w;
    const z = (y + gk * vd * vy + g * vy) / w;
    return at(c.x + M[0] * u + M[1] * z, c.y + M[2] * u + M[3] * z);
  };
}

/** Samples every slot at each turn through `look` and decodes; the best read, or null. */
function readAt<T>(
  look: (x: number, y: number) => number,
  scales: number[],
  lay: RingLayout,
  accept: (data: number[]) => T | null,
  unsure: { found: Found; out: { best: { value: T; err: number; erased: number; at: Found } | null } } | null,
  maxErr = 3,
): { value: T; err: number } | null {
  const A = 360;
  const PH: [number, number][] = [[0, 0]];
  // The patch a bubble is sampled over, sized to the layout's big bubble.
  const pk = lay.big / PATCH_BIG;
  // Share of a slot's patch that must be dark for a 1.
  const cut = BIT_THRESHOLD[lay.style ?? 'size'];
  for (const [q, m] of [[0.022 * pk, 6], [0.044 * pk, 10], [0.064 * pk, 12]]) {
    for (let k = 0; k < m; k++) PH.push([q * Math.cos((2 * Math.PI * k) / m), q * Math.sin((2 * Math.PI * k) / m)]);
  }
  const NP = PH.length;
  let best: { value: T; err: number } | null = null;
  for (const sc of scales) {
    const S = lay.rings.map((gr) => {
      const s = new Float32Array(A);
      const r = gr.r * sc;
      for (let a = 0; a < A; a++) {
        const t = (2 * Math.PI * a) / A;
        const bx = r * Math.cos(t);
        const by = r * Math.sin(t);
        let n = 0;
        for (const q of PH) n += look(bx + sc * q[0], by + sc * q[1]);
        s[a] = n / NP;
      }
      return s;
    });
    const off = lay.rings.map((gr) => {
      const o: number[] = [];
      for (let j = 0; j < gr.n; j++) o.push(Math.round((A * (j + 0.5)) / gr.n));
      return o;
    });
    for (let a = 0; a < A; a++) {
      const bits: number[] = [];
      const sure: number[] = [];
      lay.rings.forEach((gr, ri) => {
        for (let j = 0; j < gr.n; j++) {
          const s = S[ri][(a + off[ri][j]) % A];
          bits.push(s > cut ? 1 : 0);
          sure.push(Math.abs(s - cut));
        }
      });
      const d = layRead(lay, bits, maxErr, unsure ? { sure } : {});
      if (d?.erased) {
        // Read only by treating unsure digits as erasures: kept aside, in case nothing reads plainly.
        const o = unsure!.out;
        if (!o.best || d.err < o.best.err || (d.err === o.best.err && d.erased < o.best.erased)) {
          const value = accept(d.data);
          if (value !== null) o.best = { value, err: d.err, erased: d.erased, at: unsure!.found };
        }
        continue;
      }
      if (d && (!best || d.err < best.err)) {
        const value = accept(d.data);
        if (value !== null) best = { value, err: d.err };
        if (best && best.err === 0) return best;
      }
    }
  }
  return best;
}
