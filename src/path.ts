// SVG path data flattened to polygons: every command (M L H V C S Q T A Z,
// absolute and relative), curves and arcs cut into straight pieces no more
// than `tolerance` off the true curve.

/** A closed outline as x, y points; the last point joins back to the first. */
export type Polygon = [number, number][];

const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/;

/** The path's commands and their numbers. Arc flags may run together ("a5 5 0 016 0"). */
function tokens(d: string): (string | number)[] {
  const out: (string | number)[] = [];
  let i = 0;
  let cmd = '';
  let argc = 0;
  while (i < d.length) {
    const ch = d[i];
    if (/[\s,]/.test(ch)) {
      i++;
      continue;
    }
    if (/[MLHVCSQTAZ]/i.test(ch)) {
      out.push(ch);
      cmd = ch.toUpperCase();
      argc = 0;
      i++;
      continue;
    }
    // An arc's large-arc and sweep flags are single digits.
    const flag = cmd === 'A' && (argc % 7 === 3 || argc % 7 === 4);
    if (flag && (ch === '0' || ch === '1')) {
      out.push(+ch);
      argc++;
      i++;
      continue;
    }
    const m = NUMBER.exec(d.slice(i));
    if (!m) throw new SyntaxError(`bad path data at ${i}: "${d.slice(i, i + 12)}"`);
    out.push(+m[0]);
    argc++;
    i += m[0].length;
  }
  return out;
}

const ARGS: Record<string, number> = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };

/** Pieces for a curve whose control points stray `dd` from a straight line. */
const steps = (dd: number, tolerance: number) => Math.max(1, Math.min(512, Math.ceil(Math.sqrt(dd / tolerance))));

/**
 * The path as polygons, one per subpath (each closed, as a fill closes it),
 * with curves and arcs flattened to within `tolerance` of the true shape.
 */
export function flattenPath(d: string, tolerance = 0.001): Polygon[] {
  const tok = tokens(d);
  const out: Polygon[] = [];
  let poly: Polygon = [];
  let x = 0;
  let y = 0;
  let sx = 0;
  let sy = 0;
  // The last curve's second control point, for S and T.
  let cx = 0;
  let cy = 0;
  let last = '';
  let i = 0;
  let cmd = '';
  const end = () => {
    if (poly.length > 1) out.push(poly);
    poly = [];
  };
  const to = (px: number, py: number) => {
    if (!poly.length) poly.push([x, y]);
    poly.push([px, py]);
  };
  const cubic = (x1: number, y1: number, x2: number, y2: number, x3: number, y3: number) => {
    const dd = Math.max(Math.hypot(x - 2 * x1 + x2, y - 2 * y1 + y2), Math.hypot(x1 - 2 * x2 + x3, y1 - 2 * y2 + y3));
    const n = steps(0.75 * dd, tolerance);
    for (let s = 1; s <= n; s++) {
      const t = s / n;
      const u = 1 - t;
      to(u * u * u * x + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3, u * u * u * y + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3);
    }
  };
  const quad = (x1: number, y1: number, x2: number, y2: number) => {
    const n = steps(0.25 * Math.hypot(x - 2 * x1 + x2, y - 2 * y1 + y2) * 2, tolerance);
    for (let s = 1; s <= n; s++) {
      const t = s / n;
      const u = 1 - t;
      to(u * u * x + 2 * u * t * x1 + t * t * x2, u * u * y + 2 * u * t * y1 + t * t * y2);
    }
  };
  const arc = (rx: number, ry: number, deg: number, large: number, sweep: number, x2: number, y2: number) => {
    // Endpoint to centre form, as the SVG spec gives it.
    rx = Math.abs(rx);
    ry = Math.abs(ry);
    if ((x === x2 && y === y2) || !rx || !ry) return to(x2, y2);
    const phi = (deg * Math.PI) / 180;
    const cp = Math.cos(phi);
    const sp = Math.sin(phi);
    const dx = (x - x2) / 2;
    const dy = (y - y2) / 2;
    const x1p = cp * dx + sp * dy;
    const y1p = -sp * dx + cp * dy;
    const lam = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
    if (lam > 1) {
      rx *= Math.sqrt(lam);
      ry *= Math.sqrt(lam);
    }
    const num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p;
    const den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
    const co = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, num / den));
    const cxp = (co * rx * y1p) / ry;
    const cyp = (-co * ry * x1p) / rx;
    const ccx = cp * cxp - sp * cyp + (x + x2) / 2;
    const ccy = sp * cxp + cp * cyp + (y + y2) / 2;
    const ang = (ux: number, uy: number, vx: number, vy: number) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
    const t0 = ang(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
    let dt = ang((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
    if (!sweep && dt > 0) dt -= 2 * Math.PI;
    if (sweep && dt < 0) dt += 2 * Math.PI;
    const r = Math.max(rx, ry);
    const piece = r > tolerance ? 2 * Math.acos(1 - tolerance / r) : Math.PI;
    const n = Math.max(1, Math.min(1024, Math.ceil(Math.abs(dt) / piece)));
    for (let s = 1; s < n; s++) {
      const t = t0 + (dt * s) / n;
      const ex = rx * Math.cos(t);
      const ey = ry * Math.sin(t);
      to(cp * ex - sp * ey + ccx, sp * ex + cp * ey + ccy);
    }
    to(x2, y2);
  };
  while (i < tok.length) {
    if (typeof tok[i] === 'string') cmd = tok[i++] as string;
    else if (!cmd) throw new SyntaxError('path data must start with a command');
    const C = cmd.toUpperCase();
    const rel = cmd !== C;
    const argc = ARGS[C];
    const a = tok.slice(i, i + argc) as number[];
    if (a.length < argc || a.some((v) => typeof v !== 'number')) throw new SyntaxError(`"${cmd}" needs ${argc} numbers`);
    i += argc;
    const ox = rel ? x : 0;
    const oy = rel ? y : 0;
    let nx = x;
    let ny = y;
    switch (C) {
      case 'M':
        end();
        nx = sx = a[0] + ox;
        ny = sy = a[1] + oy;
        // Numbers after a moveto are linetos.
        cmd = rel ? 'l' : 'L';
        break;
      case 'L':
        to((nx = a[0] + ox), (ny = a[1] + oy));
        break;
      case 'H':
        to((nx = a[0] + ox), ny);
        break;
      case 'V':
        to(nx, (ny = a[0] + oy));
        break;
      case 'C':
        cubic(a[0] + ox, a[1] + oy, (cx = a[2] + ox), (cy = a[3] + oy), (nx = a[4] + ox), (ny = a[5] + oy));
        break;
      case 'S': {
        const smooth = last === 'C' || last === 'S';
        const x1 = smooth ? 2 * x - cx : x;
        const y1 = smooth ? 2 * y - cy : y;
        cubic(x1, y1, (cx = a[0] + ox), (cy = a[1] + oy), (nx = a[2] + ox), (ny = a[3] + oy));
        break;
      }
      case 'Q':
        quad((cx = a[0] + ox), (cy = a[1] + oy), (nx = a[2] + ox), (ny = a[3] + oy));
        break;
      case 'T': {
        const smooth = last === 'Q' || last === 'T';
        cx = smooth ? 2 * x - cx : x;
        cy = smooth ? 2 * y - cy : y;
        quad(cx, cy, (nx = a[0] + ox), (ny = a[1] + oy));
        break;
      }
      case 'A':
        arc(a[0], a[1], a[2], a[3], a[4], (nx = a[5] + ox), (ny = a[6] + oy));
        break;
      case 'Z':
        end();
        nx = sx;
        ny = sy;
        break;
    }
    x = nx;
    y = ny;
    last = C;
    if (C === 'Z') cmd = '';
  }
  end();
  return out;
}
