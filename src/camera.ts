// A phone camera's picture of a printed code, simulated: the code held at a
// slant (perspective and foreshortening), small or large in the frame, out of
// focus, lit unevenly, washed out, grainy, with a glare spot or too little
// light. Flat drawings read far better than real photographs; pictures taken
// through this read about as well as real ones.

import { checkPixels, type Pixels } from './scan.js';

/** How a picture is taken. Every fault is off at 0 (contrast: at 1). */
export interface Shot {
  /** The source picture's width as a share of the frame's: 1 fills it. */
  size: number;
  /** Radians the phone leans off square: foreshortening and perspective. */
  tilt: number;
  /** Radians round the picture of the direction it leans in. */
  turn: number;
  /** Radians the code is turned clockwise in the frame. */
  spin: number;
  /** Gaussian blur's sigma, in frame pixels. */
  blur: number;
  /** Uneven light: 0.4 = one side 40% brighter than the middle, the other 40% darker. */
  light: number;
  /** 1 = as drawn, 0.5 = washed out halfway to grey. */
  contrast: number;
  /** Grain: about twice the noise's standard deviation, in 0–255 levels. */
  noise: number;
  /** A bright soft spot over part of the code: 1 = white at its heart. */
  glare: number;
  /** Too little light: 1 = a fifth of the exposure, with the grain and the shake (a longer exposure) that bring. */
  dim: number;
}

/** A picture with no faults: square on, sharp, evenly lit, the source 80% of the frame. */
export const STILL: Shot = { size: 0.8, tilt: 0, turn: 0, spin: 0, blur: 0, light: 0, contrast: 1, noise: 0, glare: 0, dim: 0 };

/** An everyday phone picture: a little blur, uneven light, softer contrast and some grain. */
export const EVERYDAY: Shot = { ...STILL, turn: 0.4, blur: 1, light: 0.2, contrast: 0.8, noise: 6 };

/** The frame `shoot` takes, and its grain's seed. */
export interface ShootOptions {
  /** The frame's pixels across (and down); 400 unless given. */
  size?: number;
  /** The same seed gives the same grain and glare; 1 unless given. */
  seed?: number;
}

/** Well-mixed 32-bit words from a seed (mulberry32): the same seed, the same words. */
function words(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return (t ^ (t >>> 14)) >>> 0;
  };
}

/** A small, fast, seeded random number generator: 0 ≤ x < 1. */
export function seeded(seed: number): () => number {
  const w = words(seed);
  return () => w() / 4294967296;
}

/**
 * A square picture of `img` taken as `shot` says (faults left out are off).
 * The source's centre lands in the frame's centre; outside the source, its
 * edge pixels carry on, as a page round a printed code would.
 */
export function shoot(img: Pixels, shot: Partial<Shot>, opt: ShootOptions = {}): Pixels {
  const t = { ...STILL, ...shot };
  checkPixels(img);
  const N = Math.round(opt.size ?? 400);
  if (!(N >= 1)) throw new RangeError(`a frame must be at least 1 px across, not ${opt.size}`);
  const W = img.width;
  const H = img.height;
  const src = img.data;
  const out = new Float32Array(N * N * 3);
  // Source pixels per frame pixel.
  const k = Math.max(W, H) / (t.size * N);
  const ct = Math.cos(t.turn);
  const st = Math.sin(t.turn);
  const cs = Math.cos(t.spin);
  const ss = Math.sin(t.spin);
  const fore = 1 / Math.cos(t.tilt);
  // Each frame pixel averages four points of the source, each sampled bilinearly.
  const W1 = W - 1.001;
  const H1 = H - 1.001;
  const tk = (t.tilt * 0.6) / N;
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const at = (y * N + x) * 3;
      let r0 = 0;
      let g0 = 0;
      let b0 = 0;
      for (let s = 0; s < 4; s++) {
        let u = x + (s & 1 ? 0.75 : 0.25) - N / 2;
        let v = y + (s & 2 ? 0.75 : 0.25) - N / 2;
        // Perspective: the far side of the page is smaller.
        const w = 1 + tk * v;
        u /= w;
        v /= w;
        // Foreshortening along the direction it leans in.
        const a = (u * ct + v * st) * fore;
        const b = -u * st + v * ct;
        const p = a * ct - b * st;
        const q = a * st + b * ct;
        // The code turned in the frame.
        let X = W / 2 + (p * cs + q * ss) * k;
        let Y = H / 2 + (-p * ss + q * cs) * k;
        X = X < 0 ? 0 : X > W1 ? W1 : X;
        Y = Y < 0 ? 0 : Y > H1 ? H1 : Y;
        const x0 = X | 0;
        const y0 = Y | 0;
        const fx = X - x0;
        const fy = Y - y0;
        const w00 = (1 - fx) * (1 - fy);
        const w10 = fx * (1 - fy);
        const w01 = (1 - fx) * fy;
        const w11 = fx * fy;
        const i00 = (y0 * W + x0) * 4;
        const i01 = i00 + W * 4;
        r0 += src[i00] * w00 + src[i00 + 4] * w10 + src[i01] * w01 + src[i01 + 4] * w11;
        g0 += src[i00 + 1] * w00 + src[i00 + 5] * w10 + src[i01 + 1] * w01 + src[i01 + 5] * w11;
        b0 += src[i00 + 2] * w00 + src[i00 + 6] * w10 + src[i01 + 2] * w01 + src[i01 + 6] * w11;
      }
      out[at] = r0 / 4;
      out[at + 1] = g0 / 4;
      out[at + 2] = b0 / 4;
    }
  const dim = Math.min(1, Math.max(0, t.dim));
  // Shake from a longer exposure adds to the blur.
  const sigma = Math.hypot(t.blur, 1.5 * dim);
  if (sigma > 0) blur(out, N, sigma);
  const rnd = seeded(opt.seed ?? 1);
  // The glare's heart: somewhere over the code, between its middle and its edge.
  const ga = rnd() * 2 * Math.PI;
  const gd = (0.15 + 0.2 * rnd()) * t.size * N;
  const gx = N / 2 + gd * Math.cos(ga);
  const gy = N / 2 + gd * Math.sin(ga);
  const gs = 0.16 * t.size * N;
  const exposure = 1 - 0.8 * dim;
  const grain = t.noise + 30 * dim;
  const word = words((opt.seed ?? 1) ^ 0x9e3779b9);
  const data = new Uint8ClampedArray(N * N * 4);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const lit = 1 + t.light * (x / N - 0.5) * 2;
      const g = t.glare > 0 ? t.glare * Math.exp(-((x - gx) ** 2 + (y - gy) ** 2) / (2 * gs * gs)) : 0;
      const at = (y * N + x) * 3;
      const to = (y * N + x) * 4;
      for (let j = 0; j < 3; j++) {
        let v = (128 + (out[at + j] - 128) * t.contrast) * lit;
        v += (255 - v) * g;
        // Grain: three 10-bit uniforms from one draw, summed (near enough a bell).
        let u = 0;
        if (grain) {
          const w = word();
          u = ((w >>> 22) + ((w >>> 12) & 1023) + ((w >>> 2) & 1023)) / 1024 - 1.5;
        }
        data[to + j] = v * exposure + u * grain;
      }
      data[to + 3] = 255;
    }
  return { width: N, height: N, data };
}

/** Gaussian blur of an RGB float picture N square, in place, across then down. */
function blur(px: Float32Array, N: number, sigma: number) {
  const r = Math.ceil(sigma * 3);
  const ker: number[] = [];
  for (let i = -r; i <= r; i++) ker.push(Math.exp(-(i * i) / (2 * sigma * sigma)));
  const sum = ker.reduce((s, v) => s + v, 0);
  for (let i = 0; i < ker.length; i++) ker[i] /= sum;
  const tmp = new Float32Array(px.length);
  for (const across of [true, false]) {
    const from = across ? px : tmp;
    const to = across ? tmp : px;
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        let r0 = 0;
        let g0 = 0;
        let b0 = 0;
        for (let i = -r; i <= r; i++) {
          const xx = across ? Math.max(0, Math.min(N - 1, x + i)) : x;
          const yy = across ? y : Math.max(0, Math.min(N - 1, y + i));
          const at = (yy * N + xx) * 3;
          const w = ker[i + r];
          r0 += from[at] * w;
          g0 += from[at + 1] * w;
          b0 += from[at + 2] * w;
        }
        const at = (y * N + x) * 3;
        to[at] = r0;
        to[at + 1] = g0;
        to[at + 2] = b0;
      }
  }
}
