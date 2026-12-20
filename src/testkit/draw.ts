// Test pictures: a ring code drawn into RGBA pixels, seen straight on or at a
// slant, with optional blur and noise. Test-only; not part of the package.

import { hash01, ringSlots, type RingLayout } from '../layout.js';
import type { Pixels, RingAnchor } from '../scan.js';

/** One slot as drawn: its radius (units of the band's inner edge) and grey level (0 black, 255 white). */
export interface DrawnDot {
  r: number;
  grey: number;
}

export interface DrawOptions {
  /** Picture size in px (square). */
  size?: number;
  /** The band's inner radius in px, straight on. */
  R?: number;
  /** Radians the code is turned. */
  turn?: number;
  /** Radians the code is tipped away from the camera, and the direction (radians) of the axis it tips about. */
  tilt?: number;
  tiltAxis?: number;
  /** Camera distance in inner radii (smaller means stronger perspective). */
  distance?: number;
  /** Box-blur radius in px, applied twice. */
  blur?: number;
  /** Noise amplitude in grey levels (±), steady for a given seed. */
  noise?: number;
  seed?: number;
  /** Page and ink greys. */
  page?: number;
  ink?: number;
}

/** Draws a layout's slots (one DrawnDot each) round the anchor's band. */
export function drawRing(lay: RingLayout, anchor: RingAnchor, dots: DrawnDot[], o: DrawOptions = {}): Pixels {
  const S = o.size ?? 360;
  const R = o.R ?? 120;
  const turn = o.turn ?? 0;
  const tilt = o.tilt ?? 0;
  const ax = o.tiltAxis ?? 0;
  const Dz = o.distance ?? 6;
  const page = o.page ?? 245;
  const ink = o.ink ?? 20;
  const f = R * Dz;
  // Plane basis: the code's x and y axes, tipped by `tilt` about the axis at angle `ax`.
  const ca = Math.cos(ax);
  const sa = Math.sin(ax);
  const ct = Math.cos(tilt);
  const stl = Math.sin(tilt);
  // Rotation about unit axis k = (ca, sa, 0) by tilt (Rodrigues).
  const rot = (x: number, y: number, z: number): [number, number, number] => {
    const kd = ca * x + sa * y;
    const cx = sa * z;
    const cy = -ca * z;
    const cz = ca * y - sa * x;
    return [x * ct + cx * stl + ca * kd * (1 - ct), y * ct + cy * stl + sa * kd * (1 - ct), z * ct + cz * stl];
  };
  const e1 = rot(1, 0, 0);
  const e2 = rot(0, 1, 0);
  const nrm = rot(0, 0, 1);
  const C: [number, number, number] = [0, 0, Dz];
  const nC = nrm[2] * Dz;
  const slots = ringSlots(lay);
  const ringStart: number[] = [];
  let acc = 0;
  for (const g of lay.rings) {
    ringStart.push(acc);
    acc += g.n;
  }
  const maxR = Math.max(lay.big, ...dots.map((d) => d.r));
  const greyAt = (u0: number, v0: number): number => {
    // Undo the turn: the layout's own coordinates.
    const u = u0 * Math.cos(turn) + v0 * Math.sin(turn);
    const v = -u0 * Math.sin(turn) + v0 * Math.cos(turn);
    const rho = Math.hypot(u, v);
    if (rho >= 1 && rho <= anchor.outer) return ink;
    let th = Math.atan2(v, u);
    if (th < 0) th += 2 * Math.PI;
    for (let gi = 0; gi < lay.rings.length; gi++) {
      const g = lay.rings[gi];
      if (Math.abs(rho - g.r) > maxR) continue;
      const jc = Math.round((th * g.n) / (2 * Math.PI) - 0.5);
      for (let dj = -1; dj <= 1; dj++) {
        const j = (((jc + dj) % g.n) + g.n) % g.n;
        const i = ringStart[gi] + j;
        const s = slots[i];
        if (Math.hypot(u - s.x, v - s.y) <= dots[i].r) return dots[i].grey;
      }
    }
    return page;
  };
  const g = new Float32Array(S * S);
  const SS = 3;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      let sum = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const dx = (x + (sx + 0.5) / SS - S / 2) / f;
          const dy = (y + (sy + 0.5) / SS - S / 2) / f;
          const nd = nrm[0] * dx + nrm[1] * dy + nrm[2];
          const t = nC / nd;
          const px = t * dx - C[0];
          const py = t * dy - C[1];
          const pz = t - C[2];
          sum += greyAt(e1[0] * px + e1[1] * py + e1[2] * pz, e2[0] * px + e2[1] * py + e2[2] * pz);
        }
      }
      g[y * S + x] = sum / (SS * SS);
    }
  }
  if (o.blur) {
    for (let pass = 0; pass < 2; pass++) boxBlur(g, S, o.blur);
  }
  const data = new Uint8ClampedArray(S * S * 4);
  const seed = o.seed ?? 0;
  for (let i = 0; i < S * S; i++) {
    const v = g[i] + (o.noise ? (hash01(seed * 1_000_003 + i) * 2 - 1) * o.noise : 0);
    data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = v;
    data[i * 4 + 3] = 255;
  }
  return { width: S, height: S, data };
}

function boxBlur(g: Float32Array, S: number, r: number): void {
  const t = new Float32Array(g.length);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      let s = 0;
      let n = 0;
      for (let k = Math.max(0, x - r); k <= Math.min(S - 1, x + r); k++) {
        s += g[y * S + k];
        n++;
      }
      t[y * S + x] = s / n;
    }
  }
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      let s = 0;
      let n = 0;
      for (let k = Math.max(0, y - r); k <= Math.min(S - 1, y + r); k++) {
        s += t[k * S + x];
        n++;
      }
      g[y * S + x] = s / n;
    }
  }
}

/** Big bubbles for 1s and small ones for 0s, all in ink. */
export const sizeDots = (lay: RingLayout, bits: number[], ink = 20): DrawnDot[] =>
  bits.map((b) => ({ r: b ? lay.big : lay.small, grey: ink }));

/** Same-size dots: ink for 1s, and for 0s a light dot of grey `light` (or none when it's the page's grey). */
export const toneDots = (lay: RingLayout, bits: number[], light = 245, ink = 20): DrawnDot[] =>
  bits.map((b) => ({ r: lay.big, grey: b ? ink : light }));
