// The heavy work, off the page's thread: photographing a design with the
// package's simulated camera and scanning the photo, or running a whole check.
// Messages carry a design's plain settings; the worker rebuilds the design.

import { BASE_SIZE, check, EVERYDAY, FAULT_LEVELS, formatCheck, rasterize, render, scanDesign, shoot } from '../lib/index.js';
import { build } from './designs.js';

const pictures = new Map();

/** The design drawn as pixels, kept for the next photo of the same settings. */
function picture(key, design, value) {
  let p = pictures.get(key);
  if (!p) {
    if (pictures.size > 12) pictures.clear();
    p = rasterize(render(design, value), { size: 600 });
    pictures.set(key, p);
  }
  return p;
}

function photo({ settings, fault, level, seed }) {
  const { design, value } = build(settings);
  const drawing = render(design, value);
  // As check frames it: the band BASE_SIZE across the frame.
  const framed = (band) => (band * drawing.extent) / design.anchor.outer;
  let rnd = seed >>> 0 || 1;
  const next = () => ((rnd = (Math.imul(rnd, 1664525) + 1013904223) >>> 0) / 2 ** 32);
  const shot = { ...EVERYDAY, size: framed(BASE_SIZE), spin: next() * 2 * Math.PI, turn: next() * 2 * Math.PI };
  let setting = null;
  if (fault && fault !== 'none') {
    setting = FAULT_LEVELS[fault][level];
    if (fault === 'size') shot.size = framed(setting);
    else shot[fault] = setting;
  }
  const img = shoot(picture(JSON.stringify(settings), design, value), shot, { size: 400, seed: Math.floor(next() * 0x7fffffff) + 1 });
  let t = performance.now();
  let scan = scanDesign(img, design, { quick: true });
  const quickMs = performance.now() - t;
  let fullMs = null;
  if (!scan.read) {
    t = performance.now();
    scan = scanDesign(img, design, { quick: false });
    fullMs = performance.now() - t;
  }
  const data = new Uint8ClampedArray(img.data);
  return {
    result: { width: img.width, height: img.height, data, ring: scan.ring, read: scan.read, want: value, quickMs, fullMs, setting },
    transfer: [data.buffer],
  };
}

function runCheck({ settings, shots }) {
  const { design, value } = build(settings);
  const t = performance.now();
  const report = check(design, { values: [value], shots });
  return { result: { report, text: formatCheck(report), seconds: (performance.now() - t) / 1000 } };
}

self.onmessage = (e) => {
  const { id, kind } = e.data;
  try {
    const { result, transfer = [] } = kind === 'check' ? runCheck(e.data) : photo(e.data);
    self.postMessage({ id, ok: true, result }, transfer);
  } catch (err) {
    self.postMessage({ id, ok: false, error: err instanceof Error ? err.message : String(err) });
  }
};
