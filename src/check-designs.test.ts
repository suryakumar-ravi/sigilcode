import { beforeAll, describe, expect, it } from 'vitest';

import { check, formatCheck, type CheckReport } from './index.js';
import { PLAIN, PLAIN_WORD, POOR } from './testkit/designs.js';

/** Read rate at the baseline and the mild and everyday levels. */
const everyday = (r: CheckReport) => {
  const rows = [r.base, ...r.rows.filter((row) => row.level <= 1)];
  return rows.reduce((n, row) => n + row.reads, 0) / rows.reduce((n, row) => n + row.shots, 0);
};
const untimed = (r: CheckReport) => JSON.parse(JSON.stringify(r, (k, v) => (k === 'ms' ? undefined : v)));

describe('check tells good designs from poor ones', { timeout: 60_000 }, () => {
  let plain: CheckReport;
  let poor: CheckReport;
  beforeAll(() => {
    plain = check(PLAIN);
    poor = check(POOR);
  }, 60_000);

  it('plain black on white reads every shot at mild and everyday levels', () => {
    for (const r of [plain, check(PLAIN_WORD)]) {
      expect(everyday(r)).toBe(1);
      expect(r.rate).toBeGreaterThan(0.9);
      expect(formatCheck(r).split('\n').at(-1)).toMatch(/^Reads well: 100% at mild and everyday levels/);
    }
  });

  it('a poor design (small dots, dull ink, busy art on the band) scores far lower', () => {
    expect(poor.rate).toBeLessThan(plain.rate - 0.4);
    expect(everyday(poor)).toBeLessThan(0.6);
    expect(formatCheck(poor).split('\n').at(-1)).toMatch(/^Reads poorly/);
    // It still reads the everyday shot itself: the faults on top are what break it.
    expect(poor.base.reads).toBe(poor.base.shots);
  });

  it('never reads a wrong value', () => {
    expect(plain.wrong).toBe(0);
    expect(poor.wrong).toBe(0);
  });

  it('the same seed gives the same report', () => {
    const opt = { faults: ['blur' as const, 'glare' as const], shots: 2, seed: 3 };
    expect(untimed(check(POOR, opt))).toEqual(untimed(check(POOR, opt)));
  });
});
