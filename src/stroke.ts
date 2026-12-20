// Strokes as filled outlines: the code forms draw lines, arcs and outlined
// polygons, and a drawing only fills shapes, so each stroke becomes the
// SVG path of its outline. Outlines fill non-zero.

type Pt = [number, number];

/** A number for path data: at most two decimals. */
export const n2 = (v: number): string => String(Math.round(v * 100) / 100 || 0);

const at = (p: Pt): string => `${n2(p[0])} ${n2(p[1])}`;

/** Whether the arc of radius r from a to b that bulges towards `towards` (a direction) runs clockwise on screen. */
function sweepTowards(a: Pt, b: Pt, towards: Pt): 0 | 1 {
  // From a's side of the centre to the bulge: clockwise when the cross product is positive (y runs down).
  const mx = (a[0] + b[0]) / 2;
  const my = (a[1] + b[1]) / 2;
  const cross = (a[0] - mx) * towards[1] - (a[1] - my) * towards[0];
  return cross > 0 ? 1 : 0;
}

const unit = (dx: number, dy: number): Pt => {
  const d = Math.hypot(dx, dy) || 1;
  return [dx / d, dy / d];
};

export interface LineStyle {
  /** Line ends: round (the default) or cut square at the end points. */
  cap?: 'round' | 'butt';
  /** Corners: round (the default) or mitred. */
  join?: 'round' | 'miter';
  /** Joins the last point back to the first. */
  closed?: boolean;
}

/** One side of a polyline, offset by h along its normals, with joins. */
function side(pts: Pt[], h: number, sign: 1 | -1, join: 'round' | 'miter', closed: boolean): Pt[] {
  const n = pts.length;
  const segs = closed ? n : n - 1;
  const dir = (i: number): Pt => {
    const a = pts[i % n];
    const b = pts[(i + 1) % n];
    return unit(b[0] - a[0], b[1] - a[1]);
  };
  const norm = (d: Pt): Pt => [-d[1] * sign, d[0] * sign];
  const out: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const v = pts[i];
    const hasIn = closed || i > 0;
    const hasOut = closed || i < n - 1;
    if (!hasIn || !hasOut) {
      const nn = norm(dir(hasOut ? i : i - 1));
      out.push([v[0] + nn[0] * h, v[1] + nn[1] * h]);
      continue;
    }
    const d1 = dir((i - 1 + segs) % segs);
    const d2 = dir(i % segs);
    const n1 = norm(d1);
    const n2v = norm(d2);
    const cross = d1[0] * d2[1] - d1[1] * d2[0];
    if (Math.abs(cross) < 1e-9 && d1[0] * d2[0] + d1[1] * d2[1] > 0) {
      out.push([v[0] + n1[0] * h, v[1] + n1[1] * h]);
      continue;
    }
    // This side is on the outside of the turn when the next segment heads away from it.
    const outer = n1[0] * d2[0] + n1[1] * d2[1] < 0;
    if (!outer) {
      // Inside: through the corner itself, which a non-zero fill covers.
      out.push([v[0] + n1[0] * h, v[1] + n1[1] * h], v, [v[0] + n2v[0] * h, v[1] + n2v[1] * h]);
      continue;
    }
    if (join === 'miter') {
      const m = unit(n1[0] + n2v[0], n1[1] + n2v[1]);
      const cos = m[0] * n1[0] + m[1] * n1[1];
      if (cos > 0.25) {
        out.push([v[0] + (m[0] * h) / cos, v[1] + (m[1] * h) / cos]);
        continue;
      }
    }
    const a1 = Math.atan2(n1[1], n1[0]);
    let turn = Math.atan2(n2v[1], n2v[0]) - a1;
    while (turn > Math.PI) turn -= 2 * Math.PI;
    while (turn < -Math.PI) turn += 2 * Math.PI;
    const steps = Math.max(1, Math.ceil(Math.abs(turn) / (Math.PI / 12)));
    for (let s = 0; s <= steps; s++) {
      const a = a1 + (turn * s) / steps;
      out.push([v[0] + Math.cos(a) * h, v[1] + Math.sin(a) * h]);
    }
  }
  return out;
}

/** Drops points that repeat the one before. */
function distinct(pts: Pt[]): Pt[] {
  const out: Pt[] = [];
  for (const p of pts) {
    const q = out[out.length - 1];
    if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-6) out.push(p);
  }
  return out;
}

/** The outline of a line through `points`, `width` wide, as path data. */
export function strokeLine(points: Pt[], width: number, style: LineStyle = {}): string {
  const h = width / 2;
  const cap = style.cap ?? 'round';
  const join = style.join ?? 'round';
  const closed = !!style.closed;
  let pts = distinct(points);
  if (closed && pts.length > 2) {
    const f = pts[0];
    const l = pts[pts.length - 1];
    if (Math.hypot(f[0] - l[0], f[1] - l[1]) < 1e-6) pts = pts.slice(0, -1);
  }
  if (pts.length < 2) {
    const p = pts[0] ?? points[0];
    return circleD(p[0], p[1], h);
  }
  const left = side(pts, h, 1, join, closed);
  const right = side(pts, h, -1, join, closed);
  if (closed && pts.length > 2) return `M${left.map(at).join('L')}Z M${right.reverse().map(at).join('L')}Z`;
  const a = pts[pts.length - 2];
  const b = pts[pts.length - 1];
  const endDir = unit(b[0] - a[0], b[1] - a[1]);
  const s0 = pts[0];
  const s1 = pts[1];
  const startDir = unit(s0[0] - s1[0], s0[1] - s1[1]);
  const rightBack = right.slice().reverse();
  const lEnd = left[left.length - 1];
  const rEnd = rightBack[0];
  const rStart = rightBack[rightBack.length - 1];
  const lStart = left[0];
  const capD = (from: Pt, to: Pt, ahead: Pt) => (cap === 'round' ? `A${n2(h)} ${n2(h)} 0 0 ${sweepTowards(from, to, ahead)} ${at(to)}` : `L${at(to)}`);
  return `M${left.map(at).join('L')}${capD(lEnd, rEnd, endDir)}L${rightBack.slice(1).map(at).join('L')}${capD(rStart, lStart, startDir)}Z`;
}

/** The outline of a circular arc's stroke, from `from` to `to` degrees clockwise from the top, with round ends. */
export function strokeArc(r: number, from: number, to: number, width: number): string {
  const h = width / 2;
  const p = (rr: number, deg: number): Pt => {
    const a = (deg * Math.PI) / 180;
    return [rr * Math.sin(a), -rr * Math.cos(a)];
  };
  const big = to - from > 180 ? 1 : 0;
  const o0 = p(r + h, from);
  const o1 = p(r + h, to);
  const i1 = p(r - h, to);
  const i0 = p(r - h, from);
  return `M${at(o0)}A${n2(r + h)} ${n2(r + h)} 0 ${big} 1 ${at(o1)}A${n2(h)} ${n2(h)} 0 0 1 ${at(i1)}A${n2(r - h)} ${n2(r - h)} 0 ${big} 0 ${at(i0)}A${n2(h)} ${n2(h)} 0 0 1 ${at(o0)}Z`;
}

/** A circle as path data. */
export function circleD(x: number, y: number, r: number): string {
  return `M${n2(x + r)} ${n2(y)}A${n2(r)} ${n2(r)} 0 1 1 ${n2(x - r)} ${n2(y)}A${n2(r)} ${n2(r)} 0 1 1 ${n2(x + r)} ${n2(y)}Z`;
}

/** A polygon as path data. */
export const polygonD = (pts: Pt[]): string => `M${pts.map(at).join('L')}Z`;

/**
 * A convex polygon grown by `d` all round with round corners: the polygon
 * filled and stroked `2d` wide with round joins.
 */
export function inflate(pts: Pt[], d: number): Pt[] {
  const P = distinct(pts);
  if (P.length > 2 && Math.hypot(P[0][0] - P[P.length - 1][0], P[0][1] - P[P.length - 1][1]) < 1e-6) P.pop();
  if (d <= 0 || P.length < 3) return P;
  let area = 0;
  for (let i = 0; i < P.length; i++) {
    const a = P[i];
    const b = P[(i + 1) % P.length];
    area += a[0] * b[1] - b[0] * a[1];
  }
  // Outward normals: to the right of travel when the shoelace area is positive (clockwise on screen, as y runs down).
  const s = area > 0 ? 1 : -1;
  const normal = (a: Pt, b: Pt): Pt => {
    const u = unit(b[0] - a[0], b[1] - a[1]);
    return [u[1] * s, -u[0] * s];
  };
  const out: Pt[] = [];
  for (let i = 0; i < P.length; i++) {
    const prev = P[(i - 1 + P.length) % P.length];
    const v = P[i];
    const next = P[(i + 1) % P.length];
    const n1 = normal(prev, v);
    const n2v = normal(v, next);
    const a1 = Math.atan2(n1[1], n1[0]);
    let turn = Math.atan2(n2v[1], n2v[0]) - a1;
    while (turn > Math.PI) turn -= 2 * Math.PI;
    while (turn < -Math.PI) turn += 2 * Math.PI;
    const steps = Math.max(1, Math.ceil(Math.abs(turn) / (Math.PI / 12)));
    for (let k = 0; k <= steps; k++) {
      const a = a1 + (turn * k) / steps;
      out.push([v[0] + Math.cos(a) * d, v[1] + Math.sin(a) * d]);
    }
  }
  return out;
}

/**
 * A rectangle with corners of radius rx as path data, turned `deg` degrees
 * about cx,cy when given.
 */
export function roundRect(x: number, y: number, w: number, h: number, rx: number, turn?: { deg: number; cx: number; cy: number }): string {
  const r = Math.max(0, Math.min(rx, w / 2, h / 2));
  const c = turn ? Math.cos((turn.deg * Math.PI) / 180) : 1;
  const s = turn ? Math.sin((turn.deg * Math.PI) / 180) : 0;
  const T = (px: number, py: number): string => {
    if (!turn) return at([px, py]);
    const dx = px - turn.cx;
    const dy = py - turn.cy;
    return at([turn.cx + dx * c - dy * s, turn.cy + dx * s + dy * c]);
  };
  if (r === 0) return `M${T(x, y)}L${T(x + w, y)}L${T(x + w, y + h)}L${T(x, y + h)}Z`;
  const A = (px: number, py: number) => `A${n2(r)} ${n2(r)} 0 0 1 ${T(px, py)}`;
  return (
    `M${T(x + r, y)}L${T(x + w - r, y)}${A(x + w, y + r)}L${T(x + w, y + h - r)}${A(x + w - r, y + h)}` +
    `L${T(x + r, y + h)}${A(x, y + h - r)}L${T(x, y + r)}${A(x + r, y)}Z`
  );
}

/** Points along a quadratic curve from a through control c to b, not counting a. */
export function quadPoints(a: Pt, c: Pt, b: Pt, steps = 8): Pt[] {
  const out: Pt[] = [];
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    out.push([u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]]);
  }
  return out;
}
