import { describe, expect, it } from 'vitest';

import { BASE32, bytesPayload, check, EVERYDAY, FAULT_LEVELS, FAULTS, formatCheck, numberPayload, textPayload, type CheckReport, type CheckRow, type Design, type Fault } from './index.js';
import { BAND, BYTES, ONE_WORD } from './testkit/layouts.js';

const plain: Design<number> = { layout: ONE_WORD, anchor: BAND, payload: numberPayload(ONE_WORD) };
/** A report without its timings, which differ run to run. */
const untimed = (r: CheckReport) => JSON.parse(JSON.stringify(r, (k, v) => (k === 'ms' ? undefined : v)));

describe('check: how often a design reads', () => {
  it('sweeps every fault at every level on top of the baseline, and adds the counts up', () => {
    const r = check(plain, { shots: 1 });
    expect(r.rows.map((row) => `${row.fault}${row.level}`)).toEqual(FAULTS.flatMap((f) => FAULT_LEVELS[f].map((_, i) => `${f}${i}`)));
    expect(r.rows.find((row) => row.fault === 'blur' && row.level === 2)!.value).toBe(FAULT_LEVELS.blur[2]);
    expect(r.base).toMatchObject({ fault: 'none', shots: 1 });
    expect(r.shots).toBe(1 + 4 * 8);
    expect(r.reads).toBe([r.base, ...r.rows].reduce((n, row) => n + row.reads, 0));
    expect(r.rate).toBeCloseTo(r.reads / r.shots);
    expect(r.ranked.map((x) => x.fault).sort()).toEqual([...FAULTS].sort());
    expect(r.ms).toBeGreaterThan(0);
    // The baseline: an everyday shot with the band 70% across a 400 px frame.
    expect(r).toMatchObject({ bits: 20, frame: 400, quick: true });
    expect(r.baseline).toMatchObject({ ...EVERYDAY, size: expect.any(Number) });
    expect((r.baseline.size * BAND.outer) / 1.45).toBeCloseTo(0.7);
    // Plain JSON: it survives a round trip.
    expect(JSON.parse(JSON.stringify(r))).toEqual(r);
  });

  it('takes the faults, levels, shots, values and baseline asked for', () => {
    const r = check(plain, { faults: ['blur', 'glare'], levels: { blur: [2, 6] }, shots: 2, values: [7, 0xfffff], baseline: { noise: 3 }, size: 0.6 });
    expect(r.rows.map((row) => [row.fault, row.value])).toEqual([['blur', 2], ['blur', 6], ...FAULT_LEVELS.glare.map((v) => ['glare', v])]);
    expect(r.rows.every((row) => row.shots === 2)).toBe(true);
    expect(r.baseline.noise).toBe(3);
    expect((r.baseline.size * BAND.outer) / 1.45).toBeCloseTo(0.6);
    expect(r.ranked.map((x) => x.fault).sort()).toEqual(['blur', 'glare']);
    // Blur of 6 px on a 20-bit code 60% across: nothing reads, and it's the worst.
    expect(r.rows[1].reads).toBe(0);
    expect(r.worst!.fault).toBe('blur');
    expect(r.wrong).toBe(0);
  });

  it('makes its own sample values for every kind of payload, or none', () => {
    const designs: Design<unknown>[] = [
      { layout: BYTES, anchor: BAND, payload: textPayload(BYTES, BASE32, { check: 8 }) },
      { layout: BYTES, anchor: BAND, payload: bytesPayload(BYTES, { check: 12 }) },
      { layout: BYTES, anchor: BAND, payload: numberPayload(BYTES, { check: 16 }) },
      { layout: ONE_WORD, anchor: BAND },
    ] as Design<unknown>[];
    for (const d of designs) {
      const r = check(d, { faults: [], samples: 3, shots: 4 });
      expect(r.base.reads).toBe(4);
      expect(r.worst).toBeNull();
    }
    expect(check(designs[0], { faults: [], shots: 1 }).bits).toBe(40);
    expect(check(designs[3], { faults: [], shots: 1 }).bits).toBe(20);
  });

  it('can scan with the full search in place of the quick one', () => {
    const r = check(plain, { faults: ['tilt'], levels: { tilt: [0.5] }, shots: 2, quick: false });
    expect(r.quick).toBe(false);
    expect(r.reads).toBe(4);
  });

  it('gives the same report for the same seed, another for another', () => {
    const opt = { faults: ['blur', 'glare', 'size'] as const, shots: 2 };
    const a = check(plain, { ...opt, faults: [...opt.faults], seed: 5 });
    const b = check(plain, { ...opt, faults: [...opt.faults], seed: 5 });
    expect(untimed(a)).toEqual(untimed(b));
    const c = check(plain, { ...opt, faults: [...opt.faults], seed: 6 });
    expect(untimed(c)).not.toEqual(untimed(a));
  });

  it('refuses to check nothing', () => {
    expect(() => check(plain, { values: [] })).toThrow(RangeError);
  });
});

describe('formatCheck', () => {
  const row = (fault: Fault | 'none', level: number, value: number, reads: number, wrong = 0): CheckRow => ({ fault, level, value, shots: 4, reads, wrong, erased: 0, err: 0, ms: 10 });
  const report = (rows: CheckRow[], wrong = 0): CheckReport => {
    const base = row('none', 0, 0, 4);
    const all = [base, ...rows];
    const reads = all.reduce((n, r) => n + r.reads, 0);
    const shots = all.length * 4;
    return { bits: 48, frame: 400, quick: true, baseline: EVERYDAY, base, rows, shots, reads, wrong, rate: reads / shots, ms: 10, worst: null, ranked: [...new Set(rows.map((r) => r.fault as Fault))].map((fault) => ({ fault, rate: 0 })) };
  };

  it('a table of reads per fault and level, settings in plain units, and a verdict', () => {
    const rows = [
      ...FAULT_LEVELS.blur.map((v, i) => row('blur', i, v, [4, 4, 2, 0][i])),
      ...FAULT_LEVELS.tilt.map((v, i) => row('tilt', i, v, 4)),
    ];
    const r = { ...report(rows), worst: { fault: 'blur' as Fault, rate: 0.625 } };
    expect(formatCheck(r)).toBe(
      [
        '36 shots in a 400 px frame, quick scan, 10.0 ms each; 0 wrong reads.',
        '          mild  everyday  hard  harsh  settings',
        'baseline  4/4',
        'tilt      4/4   4/4       4/4   4/4    14° 26° 34° 43°',
        'blur      4/4   4/4       2/4   0/4    1.5px 2.2px 3.2px 4.2px',
        'Reads well: 100% at mild and everyday levels, 83% overall; hurt most by blur (63% read).',
      ].join('\n'),
    );
  });

  it('says when it reads poorly, or not every time, or every shot read', () => {
    const lines = (rows: CheckRow[]) => formatCheck(report(rows)).split('\n');
    const poor = lines(FAULT_LEVELS.size.map((v, i) => row('size', i, v, [1, 0, 0, 0][i])));
    expect(poor.at(-1)).toMatch(/^Reads poorly: 42% at mild and everyday levels/);
    expect(poor[3]).toBe('size      1/4   0/4       0/4   0/4    50% 38% 27% 19%');
    const some = lines(FAULT_LEVELS.glare.map((v, i) => row('glare', i, v, [4, 2, 0, 0][i])));
    expect(some.at(-1)).toMatch(/^Reads, but not every time: 83%/);
    const all = lines(FAULT_LEVELS.dim.map((v, i) => row('dim', i, v, 4)));
    expect(all.at(-1)).toBe('Reads well: 100% at mild and everyday levels, 100% overall; every shot read.');
  });

  it('marks wrong reads, and the verdict leads with them', () => {
    const r = report([row('noise', 0, 12, 3, 1), row('noise', 1, 24, 4)], 1);
    const out = formatCheck(r).split('\n');
    expect(out[0]).toContain('1 wrong reads');
    expect(out[3]).toBe('noise     3/4!     4/4      12 24');
    expect(out.at(-1)).toMatch(/^Misread 1 time: never print this design: /);
    // Two levels of its own: not named mild and everyday.
    expect(out[1]).toBe('          level 1  level 2  settings');
    expect(out.at(-1)).toContain('at the baseline and the mildest levels');
  });

  it('formats a real check', () => {
    const out = formatCheck(check(plain, { faults: ['blur', 'size'], shots: 1 })).split('\n');
    expect(out).toHaveLength(1 + 1 + 1 + 2 + 1);
    expect(out[3]).toMatch(/^blur {6}\d\/1 {3}\d\/1 {7}\d\/1 {3}\d\/1 {4}1\.5px 2\.2px 3\.2px 4\.2px$/);
  });
});
