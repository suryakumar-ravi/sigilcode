// A design: a layout, its anchor (round or a rounded square) and its art,
// drawn as a list of plain shapes that any renderer can draw. The code's own
// parts (the band, the clear middle and the dots) are always ink on paper in
// colours checked for contrast; the art's decoration is clipped to outside
// the band or inside the clear middle, so it can't reach the slots.

import { anchoredLayout, checkAnchor, squareOutlines, type Anchor } from './anchor.js';
import { layBits, ringSlots, type RingLayout } from './layout.js';
import type { Payload } from './payload.js';
import { scanRing, type Pixels, type RingScan, type RingScanOptions } from './scan.js';

/** What a shape is part of: the art may style each differently, but only decoration is free-form. */
export type ShapeRole = 'paper' | 'band' | 'clear' | 'dot' | 'decoration';

/**
 * A circle to clip to (`inside`) or to keep out of; centred on the code
 * unless x and y are given. With `corner`, a rounded square instead: r is its
 * half-width and corner its corner radius.
 */
export interface Clip {
  x?: number;
  y?: number;
  r: number;
  inside: boolean;
  corner?: number;
}

interface ShapeBase {
  fill: string;
  role: ShapeRole;
  /** Draw only inside (or outside) this circle or rounded square. */
  clip?: Clip;
}

/** A filled circle. */
export interface CircleShape extends ShapeBase {
  kind: 'circle';
  x: number;
  y: number;
  r: number;
  /** For dots: the slot and the bit it shows. */
  slot?: number;
  bit?: 0 | 1;
}

/** A filled rectangle (the paper). */
export interface RectShape extends ShapeBase {
  kind: 'rect';
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The ring between two radii round the centre (the band). */
export interface AnnulusShape extends ShapeBase {
  kind: 'annulus';
  r0: number;
  r1: number;
}

/**
 * A rounded square round the centre, half-width h and corner radius c (a
 * square anchor's clear middle); with a hole, the band between the two (its
 * band).
 */
export interface SquareShape extends ShapeBase {
  kind: 'square';
  h: number;
  c: number;
  hole?: { h: number; c: number };
}

/** A filled SVG path, in the code's units. */
export interface PathShape extends ShapeBase {
  kind: 'path';
  d: string;
  slot?: number;
  bit?: 0 | 1;
}

/** One of the plain shapes a `Drawing` is made of. */
export type Shape = RectShape | CircleShape | AnnulusShape | SquareShape | PathShape;

/** A drawn code: shapes in units of the band's inner radius, centred on 0,0, within ±extent. */
export interface Drawing {
  extent: number;
  shapes: Shape[];
  /**
   * The box to frame in place of ±extent, for drawings that are not square
   * or not centred (the code forms' strips). SVG, canvas and pixels show
   * this box, its longer side the size asked for.
   */
  view?: { x: number; y: number; w: number; h: number };
}

/** One slot as the art sees it. */
export interface DotSpec {
  slot: number;
  bit: 0 | 1;
  x: number;
  y: number;
  /** The dot's radius for this bit and style. */
  r: number;
  /** The colour this bit is drawn in. */
  fill: string;
}

/** What the art gets to work with. */
export interface ArtContext {
  layout: RingLayout;
  anchor: Anchor;
  /** The slots' bits, ring by ring. */
  bits: number[];
  /** Where the outside zone starts and how far the drawing reaches. */
  outsideFrom: number;
  extent: number;
}

/**
 * How a code looks. Colours are hex (#rgb or #rrggbb) so their contrast can
 * be checked: ink must be dark on the paper, and a tone code's light dots
 * close to the paper.
 */
export interface Art {
  /** The page: '#ffffff' unless given. */
  paper?: string;
  /** The band and the dots: '#000000' unless given. */
  ink?: string;
  /** In the tone style, the colour of 0 dots, or null (the default) to leave them out. */
  light?: string | null;
  /** Paper round the band, in inner radii: 0.2 unless given. */
  margin?: number;
  /** Decoration outside the band. Clipped there, past a thin line of paper. */
  outside?(c: ArtContext): Shape[];
  /** Decoration in the clear middle, such as a face or a logo. Clipped there. */
  middle?(c: ArtContext): Shape[];
  /**
   * A slot's dot, in place of a plain circle. It is drawn in the dot's colour
   * and clipped to the dot's circle; the scanner reads how much of that
   * circle is dark, so a shape that fills less of it reads less surely.
   */
  dot?(s: DotSpec, c: ArtContext): Shape[];
}

/** Plain black on white. */
export const plainArt: Art = {};

/** A code's look and meaning together: layout (with its bit style), anchor, art and payload. */
export interface Design<T = number[]> {
  layout: RingLayout;
  anchor: Anchor;
  art?: Art;
  /** Turns values into data digits; without one, values are the data digits themselves. */
  payload?: Payload<T>;
}

/** Paper the band keeps between itself and outside decoration, in units of its inner edge. */
export const BAND_GAP = 0.06;

/** Brightness 0–255 of a hex colour, weighted as the scanner sees it. */
export function luma(hex: string): number {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex);
  if (!m) throw new RangeError(`"${hex}" is not a #rgb or #rrggbb colour`);
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
  const v = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  return 0.299 * v[0] + 0.587 * v[1] + 0.114 * v[2];
}

/** Ink at most this share of the paper's brightness. */
export const INK_MAX = 0.55;
/** A tone code's light dots at least this share of the paper's brightness. */
export const LIGHT_MIN = 0.75;

function colours(art: Art): { paper: string; ink: string; light: string | null } {
  const paper = art.paper ?? '#ffffff';
  const ink = art.ink ?? '#000000';
  const light = art.light ?? null;
  const p = luma(paper);
  if (luma(ink) > INK_MAX * p) throw new RangeError(`ink ${ink} is too light on paper ${paper} to scan`);
  if (light !== null && luma(light) < LIGHT_MIN * p) throw new RangeError(`light dots ${light} are too dark on paper ${paper} to read as 0`);
  return { paper, ink, light };
}

/** The code for `value` as shapes: paper, outside decoration, band, clear middle and its decoration, then the dots. */
export function render<T>(design: Design<T>, value: T): Drawing {
  const { layout: lay, anchor } = design;
  checkAnchor(anchor);
  const art = design.art ?? plainArt;
  const { paper, ink, light } = colours(art);
  const data = design.payload ? design.payload.encode(value) : (value as unknown as number[]);
  const bits = layBits(anchoredLayout(lay, anchor), data);
  const margin = art.margin ?? 0.2;
  const extent = anchor.outer + margin;
  const outsideFrom = anchor.outer + BAND_GAP;
  const c: ArtContext = { layout: lay, anchor, bits, outsideFrom, extent };
  const shapes: Shape[] = [{ kind: 'rect', x: -extent, y: -extent, w: 2 * extent, h: 2 * extent, fill: paper, role: 'paper' }];
  const clipped = (list: Shape[] | undefined, clip: Clip) => {
    for (const s of list ?? []) shapes.push({ ...s, role: 'decoration', clip });
  };
  if (anchor.shape === 'square') {
    const o = squareOutlines(anchor);
    clipped(art.outside?.(c), { r: outsideFrom, corner: o.outer.c + BAND_GAP, inside: false });
    shapes.push({ kind: 'square', h: o.outer.h, c: o.outer.c, hole: o.inner, fill: ink, role: 'band' });
    shapes.push({ kind: 'square', h: o.clear.h, c: o.clear.c, fill: paper, role: 'clear' });
    clipped(art.middle?.(c), { r: o.clear.h, corner: o.clear.c, inside: true });
  } else {
    clipped(art.outside?.(c), { r: outsideFrom, inside: false });
    shapes.push({ kind: 'annulus', r0: 1, r1: anchor.outer, fill: ink, role: 'band' });
    shapes.push({ kind: 'circle', x: 0, y: 0, r: anchor.clear, fill: paper, role: 'clear' });
    clipped(art.middle?.(c), { r: anchor.clear, inside: true });
  }
  const tone = lay.style === 'tone';
  ringSlots(lay).forEach((p, i) => {
    const bit = bits[i] ? 1 : 0;
    const r = tone || bit ? lay.big : lay.small;
    const fill = bit ? ink : tone ? light : ink;
    if (fill === null) return;
    const spec: DotSpec = { slot: i, bit, x: p.x, y: p.y, r, fill };
    if (art.dot) {
      // In the dot's colour and clipped to its circle, whatever the art drew.
      const clip: Clip = { x: p.x, y: p.y, r, inside: true };
      for (const s of art.dot(spec, c)) shapes.push({ ...s, fill, role: 'dot', clip, ...(s.kind === 'circle' || s.kind === 'path' ? { slot: i, bit } : {}) } as Shape);
    } else shapes.push({ kind: 'circle', x: p.x, y: p.y, r, fill, role: 'dot', slot: i, bit });
  });
  return { extent, shapes };
}

/** Reads a design's code from pixels: `scanRing` with the design's layout, anchor and payload. */
export function scanDesign<T>(img: Pixels, design: Design<T>, opt?: RingScanOptions): RingScan<T> {
  const accept = design.payload ? design.payload.accept : (d: number[]) => d as unknown as T;
  return scanRing(img, design.layout, design.anchor, accept, opt);
}
