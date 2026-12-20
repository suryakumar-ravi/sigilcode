import { describe, expect, it } from 'vitest';

import { check } from './index.js';
import { BUSY_ART, DULL_INK, TINY } from './testkit/designs.js';

// The plain design these are drawn from reads 96% of the default check's shots, and every one at mild and everyday levels.
describe('each flaw shows up as the fault that hurts a design most', { timeout: 60_000 }, () => {
  it('small dots vanish when the code is small in the frame or blurred', () => {
    const r = check(TINY);
    expect(r.ranked.slice(0, 2).map((x) => x.fault).sort()).toEqual(['blur', 'size']);
    expect(r.rate).toBeLessThan(0.9);
    expect(r.wrong).toBe(0);
  });

  it('dull ink has little contrast to spare: glare washes it out first', () => {
    const r = check(DULL_INK);
    expect(r.worst!.fault).toBe('glare');
    expect(r.ranked.find((x) => x.fault === 'contrast')!.rate).toBeLessThan(0.5);
    expect(r.rate).toBeLessThan(0.9);
    expect(r.wrong).toBe(0);
  });

  it('dark art pressed on the band runs into it once the code is small', () => {
    const r = check(BUSY_ART);
    expect(r.worst!.fault).toBe('size');
    expect(r.rate).toBeLessThan(0.9);
    expect(r.wrong).toBe(0);
  });
});
