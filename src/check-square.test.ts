import { beforeAll, describe, expect, it } from 'vitest';

import { check, formatCheck, type CheckReport } from './index.js';
import { PLAIN, PLAIN_SQUARE, PLAIN_WORD_SQUARE, POOR_SQUARE } from './testkit/designs.js';

/** Read rate at the baseline and the mild and everyday levels. */
const everyday = (r: CheckReport) => {
  const rows = [r.base, ...r.rows.filter((row) => row.level <= 1)];
  return rows.reduce((n, row) => n + row.reads, 0) / rows.reduce((n, row) => n + row.shots, 0);
};

describe('check on square designs', { timeout: 60_000 }, () => {
  let plain: CheckReport;
  let poor: CheckReport;
  beforeAll(() => {
    plain = check(PLAIN_SQUARE);
    poor = check(POOR_SQUARE);
  }, 60_000);

  it('plain black on white reads every shot at mild and everyday levels, as a round one does', () => {
    for (const r of [plain, check(PLAIN_WORD_SQUARE)]) {
      expect(everyday(r)).toBe(1);
      expect(r.rate).toBeGreaterThan(0.9);
      expect(formatCheck(r).split('\n').at(-1)).toMatch(/^Reads well: 100% at mild and everyday levels/);
    }
    // Within a few shots of the round design overall.
    expect(Math.abs(plain.rate - check(PLAIN).rate)).toBeLessThan(0.05);
  });

  it('frames the band side to side: the baseline picture is as big as a round design of the same width', () => {
    expect(plain.baseline.size).toBeCloseTo(check(PLAIN, { faults: [] }).baseline.size, 12);
  });

  it('a poor square design scores far lower, and nothing misreads', () => {
    expect(poor.rate).toBeLessThan(plain.rate - 0.4);
    expect(formatCheck(poor).split('\n').at(-1)).toMatch(/^Reads poorly/);
    expect(plain.wrong).toBe(0);
    expect(poor.wrong).toBe(0);
  });
});
