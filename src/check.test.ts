import { describe, expect, it } from 'vitest';

import { BASE32, bytesPayload, check, EVERYDAY, FAULT_LEVELS, FAULTS, numberPayload, textPayload, type CheckReport, type Design } from './index.js';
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
