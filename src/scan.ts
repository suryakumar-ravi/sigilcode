// Reading a code from pixels.
//
// The anchor is a dark band round a light middle: its inner edge is the unit
// the layout is measured in. The scanner finds dark regions shaped like a
// band. A round band's inner edge is fitted with an ellipse (a code seen at a
// slant) and the slant guessed from where the bubbles sit; a square band's
// four sides are fitted with lines, whose crossings give the slant outright.
// Then it samples every slot at each turn and hands the bits to the layout's
// Reed-Solomon words.

import { anchoredLayout, checkAnchor, squareOutlines, type Anchor, type RingAnchor } from './anchor.js';
import { BIT_THRESHOLD, layRead, type RingLayout } from './layout.js';

export type { Anchor, RingAnchor, SquareAnchor } from './anchor.js';

/** RGBA pixels, row by row (an ImageData, or the same shape). */
export interface Pixels {
  width: number;
  height: number;
  data: ArrayLike<number>;
}

/** How hard `scanRing` and `scanDesign` look. */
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

/** Checks a picture's shape: whole, non-negative sizes and four bytes for every pixel. */
export function checkPixels(img: Pixels): void {
  const { width: w, height: h } = img;
  if (!Number.isInteger(w) || !Number.isInteger(h) || w < 0 || h < 0) throw new RangeError(`a picture's width and height must be whole numbers from 0, not ${w}×${h}`);
  if (!img.data || img.data.length < w * h * 4) throw new RangeError(`a ${w}×${h} picture needs ${w * h * 4} RGBA bytes, not ${img.data?.length ?? 0}`);
}

/**
 * What a look at a picture found: the anchor (its centre and inner radius, or
 * a square's inner half-width, in pixels), and what it holds if it read.
 */
export interface RingScan<T> {
  ring: { x: number; y: number; r: number } | null;
  /** `err` counts the digits fixed; `erased`, there only when used, the unsure digits that were decoded as erasures. */
  read: { value: T; err: number; erased?: number } | null;
}

type Affine = [number, number, number, number];

/**
 * An anchor found in a picture: the inner edge's centre, and M taking the
 * unit circle onto it (for a square, the fit's slope at the centre). A
 * square's fit also has H, the perspective map from the code's units onto
 * the picture, relative to ox,oy in units of s.
 */
interface Found {
  x: number;
  y: number;
  M: Affine;
  score: number;
  H?: { h: number[]; ox: number; oy: number; s: number };
}

/**
 * Finds a code laid out as `lay` round `anchor` (round or square) and reads it. `accept`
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
  checkPixels(img);
  checkAnchor(anchor);
  // A square anchor: its outlines, and its slots' bits under their second mask.
  const square = anchor.shape === 'square' ? squareOutlines(anchor) : null;
  const read = anchoredLayout(lay, anchor);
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
    // A square band fills more of its box than a round one, most when it sits square to the frame.
    if (asp < 0.6 || asp > 1.67 || fill < 0.05 || fill > (square ? 0.62 : 0.45)) continue;
    if (lab[Math.round(my) * W + Math.round(mx)] === L) continue;
    const ux = sx / cnt;
    const uy = sy / cnt;
    const cxx = sxx / cnt - ux * ux;
    const cyy = syy / cnt - uy * uy;
    const cxy = sxy / cnt - ux * uy;
    // An annulus's spread along each axis, or a square band's.
    const s2 = square ? (1 + anchor.outer * anchor.outer) / 3 : (1 + anchor.outer * anchor.outer) / 4;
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
  if (square) {
    for (const c of C.slice(0, 10)) {
      const f = fitSquare(c, lab, W, H, at, square.inner.c);
      if (f) found.push(f);
    }
  } else for (const c of C.slice(0, 10)) {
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
    if (c.H) {
      // The fit already holds the slant: read it as found, at a few sizes.
      const r = readAt(squareLook(at, c), opt.quick ? QUICK : SCALES, read, accept, opt.erasures !== false ? { found: c, out: unsure } : null, me);
      if (r && (!best || r.err < best.err)) best = { ...r, at: c };
      if (best && best.err === 0) break;
      continue;
    }
    const guess = slant(c, spots, opt.quick ? 2 : 4, lay, anchor as RingAnchor);
    // The bubbles' best guesses first; a photo then tries every slant, a camera frame leaves it to the next frame.
    const tries = opt.quick ? guess : [...guess, ...TILTS.map((v) => ({ v, sc: SCALES }))];
    for (let t = 0; t < tries.length; t++) {
      const { v, sc } = tries[t];
      // Erasures only at the likeliest slants, where a wrong read is least likely.
      const r = readAt(ringLook(at, c, v), sc, read, accept, opt.erasures !== false && t < guess.length ? { found: c, out: unsure } : null, me);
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

/** One of the inner edge's straight sides: points on it, and the line through them, n·p = d with |n| = 1. */
interface Side {
  x: number[];
  y: number[];
  n: [number, number];
  d: number;
  rms: number;
}

/** The line through points, least squares across it (the points' main axis); null for too few. */
function fitLine(x: number[], y: number[]): Side | null {
  const m = x.length;
  if (m < 5) return null;
  let mx = 0;
  let my = 0;
  for (let i = 0; i < m; i++) {
    mx += x[i];
    my += y[i];
  }
  mx /= m;
  my /= m;
  let a = 0;
  let b = 0;
  let c = 0;
  for (let i = 0; i < m; i++) {
    const dx = x[i] - mx;
    const dy = y[i] - my;
    a += dx * dx;
    b += dx * dy;
    c += dy * dy;
  }
  // The normal: the covariance's smaller axis.
  const t = 0.5 * Math.atan2(2 * b, a - c) + Math.PI / 2;
  const n: [number, number] = [Math.cos(t), Math.sin(t)];
  const d = n[0] * mx + n[1] * my;
  let e = 0;
  for (let i = 0; i < m; i++) e += (n[0] * x[i] + n[1] * y[i] - d) ** 2;
  return { x, y, n, d, rms: Math.sqrt(e / m) };
}

/** The line again without its worst fifth of points. */
function refitLine(s: Side): Side | null {
  const keep = s.x.map((_, i) => ({ i, e: Math.abs(s.n[0] * s.x[i] + s.n[1] * s.y[i] - s.d) })).sort((u, w) => u.e - w.e);
  const use = keep.slice(0, Math.ceil(keep.length * 0.8)).map((k) => k.i);
  return fitLine(
    use.map((i) => s.x[i]),
    use.map((i) => s.y[i]),
  );
}

/** Where two lines cross, or null when they nearly run together. */
function cross(a: Side, b: Side): [number, number] | null {
  const det = a.n[0] * b.n[1] - a.n[1] * b.n[0];
  if (Math.abs(det) < 0.2) return null;
  return [(a.d * b.n[1] - b.d * a.n[1]) / det, (a.n[0] * b.d - b.n[0] * a.d) / det];
}

/** The perspective map taking each (u, v) to (X, Y): h0..h7 of X = (h0 u + h1 v + h2)/w, Y = (h3 u + h4 v + h5)/w, w = h6 u + h7 v + 1. */
function homography(from: [number, number][], to: [number, number][]): number[] | null {
  const N: number[][] = [];
  for (let i = 0; i < 4; i++) {
    const [u, v] = from[i];
    const [X, Y] = to[i];
    N.push([u, v, 1, 0, 0, 0, -u * X, -v * X, X]);
    N.push([0, 0, 0, u, v, 1, -u * Y, -v * Y, Y]);
  }
  return solve(N);
}

/** The code's units at a picture point, by the map h taken back. */
function unmap(h: number[], X: number, Y: number): [number, number] {
  // The inverse of [[h0 h1 h2] [h3 h4 h5] [h6 h7 1]], up to scale.
  const a = h[4] - h[5] * h[7];
  const b = h[2] * h[7] - h[1];
  const c = h[1] * h[5] - h[2] * h[4];
  const d = h[5] * h[6] - h[3];
  const e = h[0] - h[2] * h[6];
  const f = h[2] * h[3] - h[0] * h[5];
  const g = h[3] * h[7] - h[4] * h[6];
  const k = h[1] * h[6] - h[0] * h[7];
  const l = h[0] * h[4] - h[1] * h[3];
  const w = g * X + k * Y + l;
  return [(a * X + b * Y + c) / w, (d * X + e * Y + f) / w];
}

/** The code's corners, side by side: the corner after side j (right, bottom, left, top). */
const CORNERS: [number, number][] = [
  [1, 1],
  [-1, 1],
  [-1, -1],
  [1, -1],
];

/** Points evenly round a rounded square (half-width 1, corner radius k), each with its outward normal. */
function outline(k: number, count: number): { x: number; y: number; nx: number; ny: number }[] {
  const a = 1 - k;
  const side = 2 * a;
  const arc = (Math.PI / 2) * k;
  const quarter = side + arc;
  const out: { x: number; y: number; nx: number; ny: number }[] = [];
  for (let i = 0; i < count; i++) {
    let t = ((i + 0.5) / count) * 4 * quarter;
    const j = Math.floor(t / quarter);
    t -= j * quarter;
    // Along the right side downwards from (1, -a), then round the corner at (a, a); turned j quarters.
    let x: number;
    let y: number;
    let nx: number;
    let ny: number;
    if (t < side) {
      [x, y, nx, ny] = [1, -a + t, 1, 0];
    } else {
      const th = (t - side) / (k || 1);
      [nx, ny] = [Math.cos(th), Math.sin(th)];
      [x, y] = [a + k * nx, a + k * ny];
    }
    for (let q = 0; q < j; q++) [x, y, nx, ny] = [-y, x, -ny, nx];
    out.push({ x, y, nx, ny });
  }
  return out;
}

/**
 * A square band's inner edge, from the dark region `c`: walk out from its
 * middle to the band, split the edge into its four straight sides (corners
 * left out), fit a line to each, and take the perspective map that sends
 * the code's square onto the four lines' crossings. A real code is dark just
 * outside that edge all the way round and light just inside it.
 */
function fitSquare(
  c: { L: number; mx: number; my: number; A: Affine },
  lab: Int32Array,
  W: number,
  H: number,
  at: (x: number, y: number) => number,
  k: number,
): Found | null {
  const s0 = Math.sqrt(Math.abs(c.A[0] * c.A[3] - c.A[1] * c.A[2])) || 1;
  const U = c.A.map((v) => v / s0) as Affine;
  // Edge points, measured from the middle in units of s0; t and r in the band's own (squared-up) frame.
  const R = 192;
  const px: number[] = [];
  const py: number[] = [];
  const pt: number[] = [];
  const pr: number[] = [];
  for (let i = 0; i < R; i++) {
    const t = (2 * Math.PI * i) / R;
    const dx = (U[0] * Math.cos(t) + U[1] * Math.sin(t)) * s0;
    const dy = (U[2] * Math.cos(t) + U[3] * Math.sin(t)) * s0;
    for (let r = 0.3; r < 2.2; r += 0.004) {
      const X = Math.round(c.mx + dx * r);
      const Y = Math.round(c.my + dy * r);
      if (X < 0 || Y < 0 || X >= W || Y >= H) break;
      if (lab[Y * W + X] === c.L) {
        px.push((dx * (r - 0.002)) / s0);
        py.push((dy * (r - 0.002)) / s0);
        pt.push(t);
        pr.push(r);
        break;
      }
    }
  }
  if (px.length < R * 0.6) return null;
  // The corners stick out furthest: the edge's four-fold turn points at them.
  let zr = 0;
  let zi = 0;
  for (let i = 0; i < pt.length; i++) {
    zr += pr[i] * pr[i] * Math.cos(4 * pt[i]);
    zi += pr[i] * pr[i] * Math.sin(4 * pt[i]);
  }
  const corner = Math.atan2(zi, zr) / 4;
  // First guess at the sides: points near the middle of each, by angle.
  const reach = Math.atan(1 - k) - 0.1;
  let groups: number[][] = [[], [], [], []];
  for (let i = 0; i < pt.length; i++) {
    let d = pt[i] - corner - Math.PI / 4;
    d -= Math.floor(d / (Math.PI / 2) + 0.5) * (Math.PI / 2);
    if (Math.abs(d) > reach) continue;
    const j = (((Math.round((pt[i] - corner - Math.PI / 4 - d) / (Math.PI / 2)) % 4) + 4) % 4);
    groups[j].push(i);
  }
  let h: number[] | null = null;
  let sides: Side[] = [];
  for (let pass = 0; pass < 2; pass++) {
    sides = [];
    for (const g of groups) {
      const line = fitLine(
        g.map((i) => px[i]),
        g.map((i) => py[i]),
      );
      const better = line && refitLine(line);
      if (!better) return null;
      sides.push(better);
    }
    const to: [number, number][] = [];
    for (let j = 0; j < 4; j++) {
      const p = cross(sides[j], sides[(j + 1) % 4]);
      if (!p) return null;
      to.push(p);
    }
    // Side j is the code's side j only up to a quarter turn, which the read finds by itself.
    h = homography(CORNERS, to);
    if (!h) return null;
    // Again, now that the fit says which side each point is on and where the corners start.
    groups = [[], [], [], []];
    for (let i = 0; i < px.length; i++) {
      const [u, v] = unmap(h, px[i], py[i]);
      const along = Math.abs(u) > Math.abs(v) ? v : u;
      const across = Math.abs(u) > Math.abs(v) ? Math.abs(u) : Math.abs(v);
      if (Math.abs(along) > 1 - k - 0.05 || Math.abs(across - 1) > 0.15) continue;
      groups[Math.abs(u) > Math.abs(v) ? (u > 0 ? 0 : 2) : v > 0 ? 1 : 3].push(i);
    }
  }
  if (!h) return null;
  // Straight sides: a rounded edge (a ring's) bends away from its lines.
  if (sides.some((side) => side.rms > 0.02)) return null;
  const look = (x: number, y: number) => {
    const w = h![6] * x + h![7] * y + 1;
    return at(c.mx + (s0 * (h![0] * x + h![1] * y + h![2])) / w, c.my + (s0 * (h![3] * x + h![4] * y + h![5])) / w);
  };
  let score = 0;
  const edge = outline(k, 96);
  for (const p of edge) score += look(p.x + 0.07 * p.nx, p.y + 0.07 * p.ny) - look(p.x - 0.1 * p.nx, p.y - 0.1 * p.ny);
  score /= edge.length;
  if (score <= 0.5) return null;
  // The centre, and the map's slope there.
  const M: Affine = [s0 * (h[0] - h[2] * h[6]), s0 * (h[1] - h[2] * h[7]), s0 * (h[3] - h[5] * h[6]), s0 * (h[4] - h[5] * h[7])];
  return { x: c.mx + s0 * h[2], y: c.my + s0 * h[5], M, score, H: { h, ox: c.mx, oy: c.my, s: s0 } };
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

/** How dark the picture is at a point in the code's units, for a square's perspective fit. */
function squareLook(at: (x: number, y: number) => number, c: Found): (x: number, y: number) => number {
  const { h, ox, oy, s } = c.H!;
  return (x, y) => {
    const w = h[6] * x + h[7] * y + 1;
    return at(ox + (s * (h[0] * x + h[1] * y + h[2])) / w, oy + (s * (h[3] * x + h[4] * y + h[5])) / w);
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
