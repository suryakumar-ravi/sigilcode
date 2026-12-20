// Tracks round an outline: the hexagon, shield and capsule forms lay their
// cells along lines that run a fixed distance outside a polygon, with round
// corners. A track is measured by its share of the way round (0 to 1, from
// the top, clockwise) and by its distance in or out from the base line.

type Pt = [number, number];

/** The polygons the tracks run round, and how far out the base line runs. */
const OUTLINES: Record<TrackShape, { out: number; points: Pt[] }> = {
  hex: { out: 18, points: [[0, -22.1], [12.75, -22.1], [25.5, 0], [12.75, 22.1], [-12.75, 22.1], [-25.5, 0], [-12.75, -22.1]] },
  shield: { out: 20, points: [[0, -22], [22, -22], [22, 0], [0, 26], [-22, 0], [-22, -22]] },
  pill: { out: 34, points: [[0, 0], [32, 0], [-32, 0]] },
};

/** The outlines a track can run round. */
export type TrackShape = 'hex' | 'shield' | 'pill';

/** A point at `deg` degrees clockwise from the top, `r` from the centre. */
export function polar(r: number, deg: number): Pt {
  const a = (deg * Math.PI) / 180;
  return [r * Math.sin(a), -r * Math.cos(a)];
}

interface Outline {
  /** Evenly spaced points round the polygon, and the outward normal at each. */
  p: Pt[];
  n: Pt[];
  /** How far the base line runs outside the polygon. */
  out: number;
}

const outlines = new Map<TrackShape, Outline>();

/** The polygon walked in small steps, its corners turned as arcs, resampled to 720 points. */
function outline(shape: TrackShape): Outline {
  const hit = outlines.get(shape);
  if (hit) return hit;
  const { out, points: v } = OUTLINES[shape];
  const walk: { c: Pt; n: Pt; l: number }[] = [];
  let len = 0;
  const normal = (a: Pt, b: Pt): Pt => {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const d = Math.hypot(dx, dy);
    return [dy / d, -dx / d];
  };
  for (let i = 0; i < v.length; i++) {
    const a = v[i];
    const b = v[(i + 1) % v.length];
    const c = v[(i + 2) % v.length];
    const na = normal(a, b);
    const nb = normal(b, c);
    const side = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const steps = Math.max(1, Math.ceil(side / 0.25));
    for (let j = 0; j < steps; j++) {
      walk.push({ c: [a[0] + ((b[0] - a[0]) * j) / steps, a[1] + ((b[1] - a[1]) * j) / steps], n: na, l: len });
      len += side / steps;
    }
    // The corner at b, as an arc of normals from one side's to the next.
    const from = Math.atan2(na[1], na[0]);
    let turn = Math.atan2(nb[1], nb[0]) - from;
    while (turn < 0) turn += 2 * Math.PI;
    while (turn > Math.PI) turn -= 2 * Math.PI;
    if (Math.abs(turn) > 1e-6) {
      const m = Math.max(1, Math.ceil((Math.abs(turn) * out) / 0.25));
      for (let j = 0; j < m; j++) {
        const t = from + (turn * j) / m;
        walk.push({ c: b, n: [Math.cos(t), Math.sin(t)], l: len });
        len += (Math.abs(turn) * out) / m;
      }
    }
  }
  const p: Pt[] = [];
  const n: Pt[] = [];
  const COUNT = 720;
  let d = 0;
  for (let i = 0; i < COUNT; i++) {
    const at = (len * i) / COUNT;
    while (d + 1 < walk.length && walk[d + 1].l <= at) d++;
    const A = walk[d];
    const B = walk[(d + 1) % walk.length];
    const end = d + 1 < walk.length ? B.l : len;
    const f = (at - A.l) / (end - A.l || 1);
    const nx = A.n[0] + (B.n[0] - A.n[0]) * f;
    const ny = A.n[1] + (B.n[1] - A.n[1]) * f;
    const nl = Math.hypot(nx, ny) || 1;
    p.push([A.c[0] + (B.c[0] - A.c[0]) * f, A.c[1] + (B.c[1] - A.c[1]) * f]);
    n.push([nx / nl, ny / nl]);
  }
  const o = { p, n, out };
  outlines.set(shape, o);
  return o;
}

/**
 * The point `share` of the way round the outline's resampled points (not
 * its length), `offset` out from the base line (negative is inward).
 */
export function trackPoint(shape: TrackShape, share: number, offset = 0): Pt {
  const o = outline(shape);
  const N = o.p.length;
  const s = (((share % 1) + 1) % 1) * N;
  const i = Math.floor(s);
  const f = s - i;
  const a = o.p[i % N];
  const b = o.p[(i + 1) % N];
  const na = o.n[i % N];
  const nb = o.n[(i + 1) % N];
  const r = o.out + offset;
  const nx = na[0] + (nb[0] - na[0]) * f;
  const ny = na[1] + (nb[1] - na[1]) * f;
  const nl = Math.hypot(nx, ny) || 1;
  return [a[0] + (b[0] - a[0]) * f + (nx / nl) * r, a[1] + (b[1] - a[1]) * f + (ny / nl) * r];
}

interface Measured {
  pts: Pt[];
  cum: number[];
  len: number;
}

const measured = new Map<string, Measured>();

function measure(shape: TrackShape, offset: number): Measured {
  const key = `${shape}:${offset}`;
  let m = measured.get(key);
  if (!m) {
    const COUNT = 1440;
    const pts: Pt[] = [];
    const cum = [0];
    let len = 0;
    for (let i = 0; i < COUNT; i++) pts.push(trackPoint(shape, i / COUNT, offset));
    for (let i = 1; i <= COUNT; i++) {
      const a = pts[i - 1];
      const b = pts[i % COUNT];
      len += Math.hypot(b[0] - a[0], b[1] - a[1]);
      cum.push(len);
    }
    m = { pts, cum, len };
    measured.set(key, m);
  }
  return m;
}

/** The point `share` of the way along the track `offset` out from the base line, by length. */
export function trackAt(shape: TrackShape, share: number, offset: number): Pt {
  const m = measure(shape, offset);
  const want = (((share % 1) + 1) % 1) * m.len;
  let lo = 0;
  let hi = m.cum.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (m.cum[mid] <= want) lo = mid;
    else hi = mid;
  }
  const f = (want - m.cum[lo]) / (m.cum[hi] - m.cum[lo] || 1);
  const a = m.pts[lo % m.pts.length];
  const b = m.pts[hi % m.pts.length];
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
}

/** The length of the track `offset` out from the base line. */
export const trackLength = (shape: TrackShape, offset: number): number => measure(shape, offset).len;
