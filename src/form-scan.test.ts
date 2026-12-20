// Scanning code forms: every pattern reads in simulated phone photos, with
// and without a logo, and nothing reads where there's no code or the wrong
// form's code.

import { describe, expect, it } from 'vitest';

import {
  checkForm,
  drawForm,
  encodeForm,
  EVERYDAY,
  FORM_PATTERNS,
  formatCheck,
  formKey,
  rasterize,
  scanForm,
  seeded,
  shoot,
  STILL,
  type FormKey,
  type FormName,
  type Shape,
  type Shot,
} from './index.js';

const logo = (at: { x: number; y: number; scale: number }): Shape[] => [{ kind: 'circle', x: at.x, y: at.y, r: 16 * at.scale, fill: '#151311', role: 'dot' }];

/** A form photographed: drawn with paper round it, then shot. */
function photo(key: FormKey, pattern: string | undefined, value: number, shot: Partial<Shot>, seed: number, withLogo = true) {
  const d = drawForm(key, encodeForm(key, value), { pattern, ink: '#151311', paper: '#f0ece6', margin: 0.12, logo: withLogo ? logo : undefined });
  return shoot(rasterize(d, { size: 600 }), shot, { size: 400, seed });
}

describe('scanForm', () => {
  it('reads every pattern of every form in a clean photo, turned any way', () => {
    const rnd = seeded(3);
    for (const form of Object.keys(FORM_PATTERNS) as FormName[])
      for (const pattern of FORM_PATTERNS[form]) {
        const key = formKey(form, pattern);
        const value = Math.floor(rnd() * 2 ** 40);
        // A scan misses now and then; one of three photos must read, and none may misread.
        let read = false;
        for (let i = 0; i < 3 && !read; i++) {
          const img = photo(key, pattern, value, { ...STILL, size: 0.7, spin: rnd() * 6.28, turn: rnd() * 6.28 }, 1 + Math.floor(rnd() * 1e6));
          const r = scanForm(img, key);
          if (!r.read) continue;
          expect([key, pattern, r.read.value]).toEqual([key, pattern, value]);
          expect(r.corners).toHaveLength(4);
          read = true;
        }
        expect([key, pattern, read]).toEqual([key, pattern, true]);
      }
  });

  it('reads everyday photos', () => {
    const rnd = seeded(11);
    let reads = 0;
    let shots = 0;
    for (const key of ['hex-orbit', 'matrix', 'sunburst-rays', 'skyline', 'contour', 'diamond'] as FormKey[])
      for (let i = 0; i < 3; i++) {
        const value = Math.floor(rnd() * 2 ** 40);
        const img = photo(key, undefined, value, { ...EVERYDAY, size: 0.7, spin: rnd() * 6.28, turn: rnd() * 6.28 }, 1 + Math.floor(rnd() * 1e6));
        const r = scanForm(img, key);
        shots++;
        if (r.read) {
          expect(r.read.value).toBe(value);
          reads++;
        }
      }
    expect(reads / shots).toBeGreaterThanOrEqual(0.8);
  });

  it('reads codes with nothing in the middle when told so', () => {
    const rnd = seeded(5);
    for (const key of ['matrix', 'wave', 'prism'] as FormKey[]) {
      const value = Math.floor(rnd() * 2 ** 40);
      const img = photo(key, undefined, value, { ...STILL, size: 0.7, spin: rnd() * 6.28 }, 7, false);
      expect(scanForm(img, key, { logo: false }).read?.value).toBe(value);
    }
  });

  it('reads nothing in a blank picture or a different form', () => {
    const blank = { width: 64, height: 64, data: new Uint8ClampedArray(64 * 64 * 4).fill(255) };
    expect(scanForm(blank, 'matrix')).toMatchObject({ read: null, corners: null });
    const img = photo('hex-orbit', undefined, 123456789, { ...STILL, size: 0.7 }, 3);
    expect(scanForm(img, 'hex-orbit').read?.value).toBe(123456789);
    expect(scanForm(img, 'hex-facet').read).toBeNull();
  });

  it('refuses pictures that are not RGBA pixels', () => {
    expect(() => scanForm({ width: 4, height: 4, data: [0, 0, 0] }, 'matrix')).toThrow(RangeError);
  });
});

describe('checkForm', () => {
  it('reports read rates per fault and level, as check does', () => {
    const logoed = checkForm('matrix', { shots: 1, faults: ['blur', 'tilt'], draw: { logo } });
    expect(logoed.bits).toBe(40);
    expect(logoed.rows.map((r) => r.fault)).toEqual(['blur', 'blur', 'blur', 'blur', 'tilt', 'tilt', 'tilt', 'tilt']);
    expect(logoed.shots).toBe(9);
    expect(logoed.wrong).toBe(0);
    expect(logoed.reads).toBeGreaterThanOrEqual(5);
    expect(formatCheck(logoed)).toMatch(/9 shots in a 400 px frame/);
  });

  it('takes the values to draw, and refuses none', () => {
    const r = checkForm('wave', { values: [42], shots: 1, faults: ['dim'] });
    expect(r.shots).toBe(5);
    expect(() => checkForm('wave', { values: [] })).toThrow(RangeError);
  });
});
