// How often a design reads, before it is printed: render it for some values,
// photograph each picture with the simulated camera under a range of faults,
// scan the shots, and count the reads, the wrong reads and the time a scan
// takes.

import { EVERYDAY, seeded, shoot, type Shot } from './camera.js';
import { render, scanDesign, type Design } from './design.js';
import { dataBits, layoutCode } from './layout.js';
import { bitsToDigits, crcBits, type CheckBits } from './payload.js';
import { drawForm, type FormDrawOptions } from './form-draw.js';
import { scanForm } from './form-scan.js';
import { encodeForm, FORM_MAX, type FormKey } from './forms.js';
import { rasterize } from './raster.js';
import type { Pixels } from './scan.js';

/** What can go wrong with a picture, each swept from mild to harsh. */
export type Fault = 'tilt' | 'blur' | 'size' | 'light' | 'contrast' | 'noise' | 'glare' | 'dim';

/** Every fault `check` tries, in the order its report lists them. */
export const FAULTS: readonly Fault[] = ['tilt', 'blur', 'size', 'light', 'contrast', 'noise', 'glare', 'dim'];

/** Names of the default levels, mildest first. */
export const LEVEL_NAMES = ['mild', 'everyday', 'hard', 'harsh'] as const;

/**
 * Each fault's levels, mildest first: tilt in radians off square, blur in
 * frame pixels, size as the band's width across the frame (a square's from
 * side to side, so turned it reaches further), light as how much
 * brighter one side is, contrast left of the print's, noise in grey levels,
 * glare as how near white its spot gets, dim as how much exposure is lost.
 */
export const FAULT_LEVELS: Readonly<Record<Fault, readonly number[]>> = {
  tilt: [0.25, 0.45, 0.6, 0.75],
  blur: [1.5, 2.2, 3.2, 4.2],
  size: [0.5, 0.38, 0.27, 0.19],
  light: [0.3, 0.5, 0.7, 0.9],
  contrast: [0.6, 0.45, 0.3, 0.2],
  noise: [12, 24, 40, 60],
  glare: [0.4, 0.6, 0.8, 0.95],
  dim: [0.4, 0.6, 0.75, 0.9],
};

/** The band's width across the frame in the baseline shot. */
export const BASE_SIZE = 0.7;

/** What `check` tries, and how many shots it takes. */
export interface CheckOptions<T> {
  /** Values to draw; random ones (`samples` of them) unless given. */
  values?: T[];
  /** How many random values to draw when `values` isn't given; 2 unless given. */
  samples?: number;
  /** Shots per fault and level (spins, slants and grain varied); 3 unless given. */
  shots?: number;
  /** The faults to try; all unless given. */
  faults?: Fault[];
  /** Levels to use in place of the defaults, mildest first. */
  levels?: Partial<Record<Fault, number[]>>;
  /** The everyday shot each fault is added to; EVERYDAY with the band BASE_SIZE across the frame unless given. */
  baseline?: Partial<Shot>;
  /** The band's width across the frame in the baseline; BASE_SIZE unless given. */
  size?: number;
  /** The frame's pixels across; 400 unless given. */
  frame?: number;
  /** Scan as a camera frame does, trying only the likeliest fits (the default), or false for the full search. */
  quick?: boolean;
  /** The same seed gives the same shots; 1 unless given. */
  seed?: number;
}

/** One fault at one level (or the baseline, with fault 'none'). */
export interface CheckRow {
  fault: Fault | 'none';
  /** The level's index, mildest 0. */
  level: number;
  /** The fault's setting at this level. */
  value: number;
  shots: number;
  /** Shots that read the value drawn. */
  reads: number;
  /** Shots that read a different value: these should never happen. */
  wrong: number;
  /** Reads that needed unsure digits treated as erasures. */
  erased: number;
  /** Digits fixed per read, on average (0 with no reads). */
  err: number;
  /** Milliseconds a scan took, on average. */
  ms: number;
}

/** A check's results: plain JSON, ready to store or compare. */
export interface CheckReport {
  /** Data bits the design carries. */
  bits: number;
  frame: number;
  quick: boolean;
  /** The shot every fault is added to, and its row. */
  baseline: Shot;
  base: CheckRow;
  rows: CheckRow[];
  /** All shots, reads and wrong reads, the baseline's included. */
  shots: number;
  reads: number;
  wrong: number;
  /** reads / shots. */
  rate: number;
  /** Milliseconds a scan took, on average. */
  ms: number;
  /**
   * The fault that hurts most: the lowest read rate over its levels (ties go
   * to the one failing at milder levels, then to the one whose reads needed
   * more fixing); null if every shot read.
   */
  worst: { fault: Fault; rate: number } | null;
  /** Every fault's read rate over its levels, worst first. */
  ranked: { fault: Fault; rate: number }[];
}

const now: () => number = (() => {
  const p = (globalThis as { performance?: { now(): number } }).performance;
  return p ? () => p.now() : () => Date.now();
})();

/** Random values for a design: random value bits, framed as the package's payloads frame them, that its payload accepts. */
function sampleValues<T>(design: Design<T>, count: number, rnd: () => number): T[] {
  const lay = design.layout;
  const code = layoutCode(lay);
  const k = code.k * lay.words;
  const randomDigits = () => Array.from({ length: k }, () => Math.floor(rnd() * (1 << code.symbol)));
  const p = design.payload;
  if (!p) return Array.from({ length: count }, () => randomDigits() as unknown as T);
  const total = dataBits(lay);
  const check = total - p.bits;
  const out: T[] = [];
  for (let tries = 0; out.length < count && tries < 200 * count; tries++) {
    let data = randomDigits();
    // Random bits; every other try with some leading zeros (a shorter text) or the bits past whole bytes zero.
    const bits: number[] = Array.from({ length: p.bits }, () => (rnd() < 0.5 ? 1 : 0));
    if (tries % 3 === 1) bits.fill(0, 0, Math.floor(rnd() * (p.bits / 2)));
    if (tries % 3 === 2) bits.fill(0, p.bits - (p.bits % 8));
    try {
      data = bitsToDigits(check ? bits.concat(crcBits(bits, check as Exclude<CheckBits, 0>)) : bits, code.symbol);
    } catch {
      // Not framed as the package's payloads are: random digits it is.
    }
    const v = p.accept(data);
    if (v !== null) out.push(v);
  }
  if (out.length < count) throw new RangeError('could not make sample values for this payload; pass `values`');
  return out;
}

const same = (a: number[], b: number[]) => a.length === b.length && a.every((v, i) => v === b[i]);

/**
 * How often `design` reads through a phone camera. Renders it for sample
 * values, shoots each under every fault at every level on top of an everyday
 * shot, and scans the shots. The report is plain JSON.
 */
export function check<T>(design: Design<T>, opt: CheckOptions<T> = {}): CheckReport {
  const rnd = seeded(opt.seed ?? 1);
  const values = opt.values ?? sampleValues(design, opt.samples ?? 2, rnd);
  if (!values.length) throw new RangeError('no values to check');
  const digits = (v: T) => (design.payload ? design.payload.encode(v) : (v as unknown as number[]));
  const frame = Math.round(opt.frame ?? 400);
  const quick = opt.quick ?? true;
  const drawings = values.map((v) => render(design, v));
  const extent = drawings[0].extent;
  const want = values.map(digits);
  return measure(
    {
      bits: design.payload ? design.payload.bits : dataBits(design.layout),
      count: values.length,
      // The band's width across the frame (a ring's diameter, a square's side to side), as the picture's share of it.
      framed: (band) => (band * extent) / design.anchor.outer,
      // Enough source pixels for the largest the picture gets in the frame.
      pictures: drawings.map((d) => rasterize(d, { size: Math.round(1.5 * frame) })),
      scan: (img, which) => {
        const s = scanDesign(img, design, { quick });
        if (!s.read) return null;
        return { right: same(digits(s.read.value), want[which]), err: s.read.err, erased: !!s.read.erased };
      },
    },
    { ...opt, frame },
    quick,
    rnd,
  );
}

/** What `measure` photographs and how it reads a shot of picture `which`. */
interface Subject {
  bits: number;
  count: number;
  /** A size (the code's width across the frame) as the picture's share of the frame. */
  framed: (size: number) => number;
  pictures: Pixels[];
  scan: (img: Pixels, which: number) => { right: boolean; err: number; erased: boolean } | null;
}

/** Shoots the pictures under every fault at every level on top of the baseline, and counts. */
function measure(sub: Subject, opt: Omit<CheckOptions<unknown>, 'values' | 'samples' | 'quick'> & { frame: number }, quick: boolean, rnd: () => number): CheckReport {
  const frame = opt.frame;
  const shots = Math.max(1, Math.round(opt.shots ?? 3));
  const faults = opt.faults ?? [...FAULTS];
  const { framed, pictures } = sub;
  const baseline: Shot = { ...EVERYDAY, size: framed(opt.size ?? BASE_SIZE), ...opt.baseline };

  const run = (fault: Fault | 'none', level: number, value: number, set: (s: Shot) => void): CheckRow => {
    const row: CheckRow = { fault, level, value, shots: 0, reads: 0, wrong: 0, erased: 0, err: 0, ms: 0 };
    for (let i = 0; i < shots; i++) {
      const which = Math.floor(rnd() * sub.count);
      const shot: Shot = { ...baseline, spin: rnd() * 2 * Math.PI, turn: rnd() * 2 * Math.PI };
      set(shot);
      const img = shoot(pictures[which], shot, { size: frame, seed: Math.floor(rnd() * 0x7fffffff) + 1 });
      const t = now();
      const s = sub.scan(img, which);
      row.ms += now() - t;
      row.shots++;
      if (!s) continue;
      if (!s.right) {
        row.wrong++;
        continue;
      }
      row.reads++;
      row.err += s.err;
      if (s.erased) row.erased++;
    }
    row.err = row.reads ? row.err / row.reads : 0;
    row.ms /= row.shots;
    return row;
  };

  const base = run('none', 0, 0, () => {});
  const rows: CheckRow[] = [];
  for (const fault of faults) {
    const levels = opt.levels?.[fault] ?? FAULT_LEVELS[fault];
    levels.forEach((value, level) =>
      rows.push(
        run(fault, level, value, (s) => {
          if (fault === 'size') s.size = framed(value);
          else s[fault] = value;
        }),
      ),
    );
  }

  const all = [base, ...rows];
  const total = all.reduce((n, r) => n + r.shots, 0);
  const reads = all.reduce((n, r) => n + r.reads, 0);
  // Lowest read rate first; then the fault that fails at milder levels; then the one whose reads needed more fixing.
  const ranked = faults
    .map((fault) => {
      const mine = rows.filter((r) => r.fault === fault);
      const n = mine.reduce((s, r) => s + r.shots, 0);
      const got = mine.reduce((s, r) => s + r.reads, 0);
      const soon = mine.reduce((s, r) => s + (1 - r.reads / r.shots) * (mine.length - r.level), 0);
      const err = got ? mine.reduce((s, r) => s + r.err * r.reads, 0) / got : 0;
      return { fault, rate: n ? got / n : 1, soon, err };
    })
    .sort((a, b) => a.rate - b.rate || b.soon - a.soon || b.err - a.err);
  const worst = ranked.length && ranked[0].rate < 1 ? { fault: ranked[0].fault, rate: ranked[0].rate } : null;
  return {
    bits: sub.bits,
    frame,
    quick,
    baseline,
    base,
    rows,
    shots: total,
    reads,
    wrong: all.reduce((n, r) => n + r.wrong, 0),
    rate: reads / total,
    ms: all.reduce((s, r) => s + r.ms * r.shots, 0) / total,
    worst,
    ranked: ranked.map(({ fault, rate }) => ({ fault, rate })),
  };
}

/** What `checkForm` tries: `check`'s options (a value is a number up to 2^40 − 1), and how to draw the form. */
export interface FormCheckOptions extends Omit<CheckOptions<number>, 'quick'> {
  /** How to draw it (pattern, colours, logo); black on white with no logo unless given. Scans expect a filled logo when it has one. */
  draw?: Omit<FormDrawOptions, 'margin'>;
}

/**
 * How often a code form reads through a phone camera, as `check` measures a
 * design: every fault at every level on top of an everyday shot. Sizes are
 * the form's longer side across the frame.
 */
export function checkForm(key: FormKey, opt: FormCheckOptions = {}): CheckReport {
  const rnd = seeded(opt.seed ?? 1);
  const values = opt.values ?? Array.from({ length: opt.samples ?? 2 }, () => Math.floor(rnd() * (FORM_MAX + 1)));
  if (!values.length) throw new RangeError('no values to check');
  const frame = Math.round(opt.frame ?? 400);
  const margin = 0.12;
  return measure(
    {
      bits: 40,
      count: values.length,
      framed: (size) => size * (1 + 2 * margin),
      pictures: values.map((v) => rasterize(drawForm(key, encodeForm(key, v), { ...opt.draw, margin }), { size: Math.round(1.5 * frame) })),
      scan: (img, which) => {
        const s = scanForm(img, key, { logo: !!opt.draw?.logo });
        if (!s.read) return null;
        return { right: s.read.value === values[which], err: s.read.err, erased: !!s.read.erased };
      },
    },
    { ...opt, frame },
    false,
    rnd,
  );
}

/** A fault's settings in words a designer reads: degrees, pixels, shares. */
const SETTING: Record<Fault, (v: number) => string> = {
  tilt: (v) => `${Math.round((v * 180) / Math.PI)}°`,
  blur: (v) => `${+v.toFixed(1)}px`,
  size: (v) => `${Math.round(v * 100)}%`,
  light: (v) => `±${Math.round(v * 100)}%`,
  contrast: (v) => `${Math.round(v * 100)}%`,
  noise: (v) => `${+v.toFixed(1)}`,
  glare: (v) => `${Math.round(v * 100)}%`,
  dim: (v) => `${Math.round(v * 100)}%`,
};

const pct = (v: number) => `${Math.round(v * 100)}%`;

/** The one-line verdict: how well it reads at everyday levels, and what hurts it most. */
function verdict(r: CheckReport, named: boolean): string {
  // With the default levels, the first two are mild and everyday; otherwise the mildest only.
  const easy = [r.base, ...r.rows.filter((row) => row.level <= (named ? 1 : 0))];
  const n = easy.reduce((s, row) => s + row.shots, 0);
  const everyday = easy.reduce((s, row) => s + row.reads, 0) / n;
  const head = r.wrong ? `Misread ${r.wrong} time${r.wrong > 1 ? 's' : ''}: never print this design` : everyday >= 0.95 ? 'Reads well' : everyday >= 0.75 ? 'Reads, but not every time' : 'Reads poorly';
  const worst = r.worst ? `hurt most by ${r.worst.fault} (${pct(r.worst.rate)} read)` : 'every shot read';
  return `${head}: ${pct(everyday)} at ${named ? 'mild and everyday levels' : 'the baseline and the mildest levels'}, ${pct(r.rate)} overall; ${worst}.`;
}

/**
 * A check's report as a short text table (reads per fault and level, with
 * each level's setting) and a one-line verdict. A "!" marks a cell with a
 * wrong read.
 */
export function formatCheck(r: CheckReport): string {
  const cell = (row: CheckRow) => `${row.reads}/${row.shots}${row.wrong ? '!' : ''}`;
  const faults = r.ranked.map((x) => x.fault).sort((a, b) => FAULTS.indexOf(a) - FAULTS.indexOf(b));
  const levels = Math.max(0, ...r.rows.map((row) => row.level + 1));
  const named = levels === LEVEL_NAMES.length;
  const names = Array.from({ length: levels }, (_, i) => (named ? LEVEL_NAMES[i] : `level ${i + 1}`));
  const table: string[][] = [['', ...names, 'settings'], ['baseline', cell(r.base), ...names.slice(1).map(() => ''), '']];
  for (const fault of faults) {
    const mine = r.rows.filter((row) => row.fault === fault);
    const cells = names.map((_, i) => {
      const row = mine.find((m) => m.level === i);
      return row ? cell(row) : '';
    });
    table.push([fault, ...cells, mine.map((m) => SETTING[fault](m.value)).join(' ')]);
  }
  const widths = table[0].map((_, c) => Math.max(...table.map((line) => line[c].length)));
  const lines = table.map((line) => line.map((v, c) => (c === line.length - 1 ? v : v.padEnd(widths[c]))).join('  ').trimEnd());
  const scan = `${r.quick ? 'quick' : 'full'} scan, ${r.ms.toFixed(1)} ms each`;
  return [`${r.shots} shots in a ${r.frame} px frame, ${scan}; ${r.wrong} wrong reads.`, ...lines, verdict(r, named)].join('\n');
}
