// The site's designs, kept as plain settings so a worker can rebuild them,
// and the package's own Design built from those settings. Every code on the
// site is drawn from here with the package's render and toSvg.

import { BASE32, dataBits, hash01, luma, INK_MAX, LIGHT_MIN, numberPayload, render, textPayload, toSvg } from '../lib/index.js';

const mask = (n, seed) => Array.from({ length: n }, (_, i) => (hash01(seed + i) < 0.5 ? 1 : 0));

/** Layouts: the package's two worked examples. `smaller` is the same layout with smaller dots. */
export const LAYOUTS = {
  standard: {
    label: 'Standard',
    about: '128 slots on four rings, one RS(16,6) word of bytes',
    check: 8,
    layout: {
      rings: [
        { r: 0.4, n: 23 },
        { r: 0.54, n: 29 },
        { r: 0.68, n: 35 },
        { r: 0.82, n: 41 },
      ],
      big: 0.045,
      small: 0.02,
      words: 1,
      symbol: 8,
      n: 16,
      k: 6,
      mask: mask(128, 3100),
    },
    smaller: { big: 0.03, small: 0.016 },
  },
  small: {
    label: 'Small',
    about: '60 slots on three rings, one RS(15,5) word of four-bit digits',
    check: 4,
    layout: {
      rings: [
        { r: 0.45, n: 17 },
        { r: 0.62, n: 19 },
        { r: 0.79, n: 24 },
      ],
      big: 0.06,
      small: 0.026,
      words: 1,
      k: 5,
      mask: mask(60, 500),
    },
    smaller: { big: 0.04, small: 0.018 },
  },
};

/** Anchor shapes: the dark band the scanner looks for, round or a rounded square. */
export const ANCHORS = {
  round: { label: 'Round', anchor: { outer: 1.25, clear: 0.3 } },
  square: { label: 'Rounded square', anchor: { shape: 'square', outer: 1.25, clear: 0.25 } },
};

const f = (v) => +v.toFixed(4);

/** Dot shapes, as the art's `dot` hook. Each is drawn in the dot's colour and clipped to its circle. */
export const DOTS = {
  round: { label: 'Round', dot: null },
  square: {
    label: 'Square',
    dot: (s) => {
      const h = s.r * 0.84;
      return [{ kind: 'path', d: `M${f(s.x - h)} ${f(s.y - h)}h${f(2 * h)}v${f(2 * h)}h${f(-2 * h)}Z`, fill: s.fill, role: 'dot' }];
    },
  },
  diamond: {
    label: 'Diamond',
    dot: (s) => {
      const h = s.r * 1.12;
      return [{ kind: 'path', d: `M${f(s.x)} ${f(s.y - h)}L${f(s.x + h)} ${f(s.y)}L${f(s.x)} ${f(s.y + h)}L${f(s.x - h)} ${f(s.y)}Z`, fill: s.fill, role: 'dot' }];
    },
  },
};

const star = (n, r0, r1, turn = -Math.PI / 2) => {
  const pts = [];
  for (let i = 0; i < 2 * n; i++) {
    const a = turn + (i * Math.PI) / n;
    const r = i % 2 ? r0 : r1;
    pts.push(`${f(r * Math.cos(a))} ${f(r * Math.sin(a))}`);
  }
  return `M${pts.join('L')}Z`;
};

/** Decoration in the clear middle (clipped there by the package). */
export const MIDDLES = {
  none: { label: 'None', shapes: () => [] },
  disc: { label: 'Disc', shapes: (c) => [{ kind: 'circle', x: 0, y: 0, r: 0.17, fill: c, role: 'decoration' }] },
  ring: { label: 'Ring', shapes: (c) => [{ kind: 'annulus', r0: 0.12, r1: 0.2, fill: c, role: 'decoration' }] },
  star: { label: 'Star', shapes: (c) => [{ kind: 'path', d: star(5, 0.09, 0.22), fill: c, role: 'decoration' }] },
};

/** Decoration outside the band (clipped there by the package, past a thin line of paper). */
export const OUTSIDES = {
  none: { label: 'None', shapes: () => [] },
  ticks: {
    label: 'Ticks',
    shapes: (c) =>
      Array.from({ length: 48 }, (_, i) => {
        const a = (i * Math.PI) / 24;
        const w = 0.016;
        const [r0, r1] = i % 4 ? [1.4, 1.5] : [1.38, 1.58];
        const p = (r, s) => `${f(r * Math.cos(a) - s * w * Math.sin(a))} ${f(r * Math.sin(a) + s * w * Math.cos(a))}`;
        return { kind: 'path', d: `M${p(r0, -1)}L${p(r1, -1)}L${p(r1, 1)}L${p(r0, 1)}Z`, fill: c, role: 'decoration' };
      }),
  },
  dots: {
    label: 'Dots',
    shapes: (c) =>
      Array.from({ length: 40 }, (_, i) => {
        const a = (i * Math.PI) / 20;
        return { kind: 'circle', x: f(1.47 * Math.cos(a)), y: f(1.47 * Math.sin(a)), r: 0.035, fill: c, role: 'decoration' };
      }),
  },
  pointer: { label: 'Pointer', shapes: (c) => [{ kind: 'path', d: 'M0 -1.36L0.11 -1.6L-0.11 -1.6Z', fill: c, role: 'decoration' }] },
};

export const PAYLOADS = {
  number: { label: 'Number' },
  text: { label: 'Text' },
};

/** The text alphabet: the package's BASE32 (A to Z and 2 to 7). */
export const ALPHABET = BASE32;

/** A design's settings, with every field filled in. */
export function settings(s) {
  return {
    anchor: 'round',
    layout: 'standard',
    style: 'size',
    dots: 'round',
    dotSize: 'regular',
    payload: 'number',
    value: '123456789',
    ink: '#000000',
    paper: '#ffffff',
    light: null,
    accent: '#ff4a1c',
    middle: 'none',
    outside: 'none',
    ...s,
  };
}

/** The layout a design's settings pick, with its bit style and dot size. */
export function layoutOf(s) {
  const L = LAYOUTS[s.layout] ?? LAYOUTS.standard;
  return { ...L.layout, ...(s.dotSize === 'smaller' ? L.smaller : {}), style: s.style === 'tone' ? 'tone' : 'size' };
}

/** The package's Design and the value to draw, from settings. Throws RangeError for a value the payload can't carry. */
export function build(input) {
  const s = settings(input);
  const L = LAYOUTS[s.layout] ?? LAYOUTS.standard;
  const layout = layoutOf(s);
  const text = s.payload === 'text';
  const payload = text ? textPayload(layout, BASE32, { check: L.check }) : numberPayload(layout, { check: L.check });
  let value;
  if (text) value = String(s.value).trim().toUpperCase();
  else {
    const raw = String(s.value).trim();
    if (!/^\d+$/.test(raw)) throw new RangeError('Enter a whole number, digits only.');
    value = Number(raw);
  }
  const dot = DOTS[s.dots]?.dot;
  const outside = OUTSIDES[s.outside] ?? OUTSIDES.none;
  const middle = MIDDLES[s.middle] ?? MIDDLES.none;
  const art = {
    paper: s.paper,
    ink: s.ink,
    light: layout.style === 'tone' ? s.light : null,
    margin: s.outside === 'none' ? 0.2 : 0.45,
    ...(dot ? { dot } : {}),
    outside: () => outside.shapes(s.accent),
    middle: () => middle.shapes(s.accent),
  };
  const design = { layout, anchor: ANCHORS[s.anchor]?.anchor ?? ANCHORS.round.anchor, art, payload };
  payload.encode(value); // throws a RangeError naming what's wrong
  return { design, value, payload, settings: s };
}

/** What a design's payload carries, in words. */
export function carries(input) {
  const s = settings(input);
  const L = LAYOUTS[s.layout] ?? LAYOUTS.standard;
  const layout = layoutOf(s);
  if (s.payload === 'text') {
    const p = textPayload(layout, BASE32, { check: L.check });
    return { max: p.maxLength, text: `up to ${p.maxLength} characters from A to Z and 2 to 7`, bits: dataBits(layout), check: L.check };
  }
  const p = numberPayload(layout, { check: L.check });
  const max = 2 ** p.bits - 1;
  return { max, text: `a whole number from 0 to ${max.toLocaleString('en-US')}`, bits: dataBits(layout), check: L.check };
}

/** Brightness of ink and light dots against the paper, as the package checks them. */
export function contrast(input) {
  const s = settings(input);
  const p = luma(s.paper);
  return { ink: luma(s.ink) / p, inkOk: luma(s.ink) <= INK_MAX * p, light: s.light ? luma(s.light) / p : null, lightOk: !s.light || luma(s.light) >= LIGHT_MIN * p };
}

let uid = 0;

/**
 * A design drawn as an SVG string with the package's render and toSvg. Clip
 * ids are made unique so many codes can sit in one page. Also returns the
 * drawing, whose shapes line up one to one with the SVG's elements.
 */
export function drawSvg(input, opt = {}) {
  const { design, value } = build(input);
  const drawing = render(design, value);
  const id = `k${(uid++).toString(36)}`;
  const svg = toSvg(drawing, { size: opt.size ?? 320, title: opt.title })
    .replace(/id="c(\d+)"/g, `id="${id}c$1"`)
    .replace(/url\(#c(\d+)\)/g, `url(#${id}c$1)`);
  return { svg, drawing, design, value };
}

/** Example designs, named for how they look. */
export const EXAMPLES = [
  { id: 'plain', name: 'Plain', blurb: 'Black on white with round dots: the package with no art at all.', bg: '#e9e8e3', s: { value: '123456789' } },
  { id: 'square', name: 'Rounded square', blurb: 'Plain black on white, round a rounded-square band.', bg: '#dedcd5', s: { anchor: 'square', value: '987654321' } },
  {
    id: 'cream',
    name: 'Ink on cream',
    blurb: 'Navy ink on cream paper, a gold disc in the clear middle and a pointer outside the band.',
    bg: '#efe3c4',
    s: { value: '2718281828', ink: '#1b1f3a', paper: '#fdf6e3', accent: '#d08a1e', middle: 'disc', outside: 'pointer' },
  },
  {
    id: 'tone',
    name: 'Tone',
    blurb: 'Every dot the same size, dark for 1 and light grey for 0, in a rounded-square band. It carries a word.',
    bg: '#dcdcd6',
    s: { anchor: 'square', style: 'tone', payload: 'text', value: 'HELLO', ink: '#0e0f12', paper: '#ffffff', light: '#d8d8d8' },
  },
  {
    id: 'mint',
    name: 'Square dots',
    blurb: 'Dots drawn as squares by the art, deep green on mint, with a ring in the middle.',
    bg: '#bfe3d0',
    s: { dots: 'square', value: '40961024', ink: '#12372a', paper: '#e3f5ec', accent: '#12372a', middle: 'ring' },
  },
  {
    id: 'sun',
    name: 'Diamonds',
    blurb: 'Diamond dots on yellow, a star in the middle and ticks round the band.',
    bg: '#f2cf3a',
    s: { dots: 'diamond', payload: 'text', value: 'SUNDAY', ink: '#1a1a1a', paper: '#f8e27a', accent: '#1a1a1a', middle: 'star', outside: 'ticks' },
  },
  {
    id: 'sky',
    name: 'Sky',
    blurb: 'A tone code in dark blue on pale blue, with a ring of dots outside.',
    bg: '#a9def2',
    s: { style: 'tone', payload: 'text', value: 'KITE7', ink: '#0e1726', paper: '#d6f3ff', light: '#b2dcee', accent: '#0e1726', outside: 'dots' },
  },
  {
    id: 'signal',
    name: 'Signal',
    blurb: 'Black on white with orange ticks outside the band and an orange disc in the middle.',
    bg: '#ffd9c9',
    s: { value: '5551234', ink: '#0e0f12', paper: '#ffffff', accent: '#ff4a1c', middle: 'disc', outside: 'ticks' },
  },
  {
    id: 'small',
    name: 'Small',
    blurb: 'The smaller layout: 60 slots carrying a 16-bit number, in dark brown on sand.',
    bg: '#e6d3b8',
    s: { layout: 'small', value: '2025', ink: '#3a1410', paper: '#f6ebdc', accent: '#ff4a1c', middle: 'star' },
  },
];

export const byId = Object.fromEntries(EXAMPLES.map((e) => [e.id, e]));
