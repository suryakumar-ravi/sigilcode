// Round codes must check, draw and read exactly as they always have: these
// pin check() reports (untimed), the SVG and pixels of round designs, and
// where the scanner finds a round code and what it reads.

import { describe, expect, it } from 'vitest';

import { check, rasterize, render, scanDesign, shoot, toSvg, type CheckReport, type CheckRow } from './index.js';
import { BUSY_ART, PLAIN, PLAIN_WORD, POOR } from './testkit/designs.js';
import { hash } from './testkit/hash.js';

const untimed = (r: CheckReport) => JSON.stringify(r, (k, v) => (k === 'ms' ? undefined : v));
/** fault, level, reads/shots, wrong, erased, err. */
const row = (w: CheckRow) => `${w.fault} ${w.level} ${w.reads}/${w.shots} ${w.wrong} ${w.erased} ${w.err.toFixed(4)}`;
/** Each fault's rows on one line. */
const lines = (r: CheckReport) => {
  const out = [row(r.base)];
  for (let i = 0; i < r.rows.length; i += 4) out.push(r.rows.slice(i, i + 4).map(row).join(' | '));
  return out;
};

const PINS: Record<string, { lines: string[]; rate: number; worst: string; hash: string }> = {
  PLAIN: {
    lines: [
      'none 0 3/3 0 0 0.0000',
      'tilt 0 3/3 0 0 0.0000 | tilt 1 3/3 0 0 0.0000 | tilt 2 3/3 0 0 0.0000 | tilt 3 3/3 0 0 0.0000',
      'blur 0 3/3 0 0 0.0000 | blur 1 3/3 0 0 0.0000 | blur 2 3/3 0 0 0.6667 | blur 3 0/3 0 0 0.0000',
      'size 0 3/3 0 0 0.0000 | size 1 3/3 0 0 0.0000 | size 2 3/3 0 0 0.0000 | size 3 3/3 0 0 0.6667',
      'light 0 3/3 0 0 0.0000 | light 1 3/3 0 0 0.0000 | light 2 3/3 0 0 0.0000 | light 3 3/3 0 0 0.0000',
      'contrast 0 3/3 0 0 0.0000 | contrast 1 3/3 0 0 0.0000 | contrast 2 3/3 0 0 0.0000 | contrast 3 3/3 0 0 1.6667',
      'noise 0 3/3 0 0 0.0000 | noise 1 3/3 0 0 0.0000 | noise 2 3/3 0 0 0.0000 | noise 3 3/3 0 0 0.0000',
      'glare 0 3/3 0 0 0.0000 | glare 1 3/3 0 0 0.0000 | glare 2 3/3 0 1 3.6667 | glare 3 2/3 0 2 4.5000',
      'dim 0 3/3 0 0 0.0000 | dim 1 3/3 0 0 0.0000 | dim 2 3/3 0 0 0.0000 | dim 3 3/3 0 0 0.0000',
    ],
    rate: 95 / 99,
    worst: 'blur',
    hash: '4830qqtbzy',
  },
  PLAIN_WORD: {
    lines: [
      'none 0 3/3 0 0 0.0000',
      'tilt 0 3/3 0 0 0.0000 | tilt 1 3/3 0 0 0.0000 | tilt 2 3/3 0 0 0.0000 | tilt 3 3/3 0 0 0.0000',
      'blur 0 3/3 0 0 0.0000 | blur 1 3/3 0 0 0.0000 | blur 2 3/3 0 0 0.0000 | blur 3 3/3 0 0 0.0000',
      'size 0 3/3 0 0 0.0000 | size 1 3/3 0 0 0.0000 | size 2 3/3 0 0 0.0000 | size 3 3/3 0 0 0.0000',
      'light 0 3/3 0 0 0.0000 | light 1 3/3 0 0 0.0000 | light 2 3/3 0 0 0.0000 | light 3 3/3 0 0 0.0000',
      'contrast 0 3/3 0 0 0.0000 | contrast 1 3/3 0 0 0.0000 | contrast 2 3/3 0 0 0.0000 | contrast 3 3/3 0 0 0.0000',
      'noise 0 3/3 0 0 0.0000 | noise 1 3/3 0 0 0.0000 | noise 2 3/3 0 0 0.0000 | noise 3 3/3 0 0 0.0000',
      'glare 0 3/3 0 0 0.0000 | glare 1 3/3 0 0 0.0000 | glare 2 3/3 0 0 2.0000 | glare 3 2/3 0 0 2.5000',
      'dim 0 3/3 0 0 0.0000 | dim 1 3/3 0 0 0.0000 | dim 2 3/3 0 0 0.0000 | dim 3 3/3 0 0 0.0000',
    ],
    rate: 98 / 99,
    worst: 'glare',
    hash: '19tdmjqyp48',
  },
  POOR: {
    lines: [
      'none 0 3/3 0 0 3.0000',
      'tilt 0 3/3 0 0 3.0000 | tilt 1 2/3 0 0 3.0000 | tilt 2 0/3 0 0 0.0000 | tilt 3 0/3 0 0 0.0000',
      'blur 0 0/3 0 0 0.0000 | blur 1 0/3 0 0 0.0000 | blur 2 0/3 0 0 0.0000 | blur 3 0/3 0 0 0.0000',
      'size 0 0/3 0 0 0.0000 | size 1 0/3 0 0 0.0000 | size 2 0/3 0 0 0.0000 | size 3 0/3 0 0 0.0000',
      'light 0 3/3 0 0 3.0000 | light 1 3/3 0 0 3.0000 | light 2 3/3 0 0 3.0000 | light 3 0/3 0 0 0.0000',
      'contrast 0 0/3 0 0 0.0000 | contrast 1 0/3 0 0 0.0000 | contrast 2 0/3 0 0 0.0000 | contrast 3 0/3 0 0 0.0000',
      'noise 0 3/3 0 0 3.0000 | noise 1 2/3 0 0 3.0000 | noise 2 3/3 0 0 3.0000 | noise 3 0/3 0 0 0.0000',
      'glare 0 0/3 0 0 0.0000 | glare 1 0/3 0 0 0.0000 | glare 2 0/3 0 0 0.0000 | glare 3 0/3 0 0 0.0000',
      'dim 0 0/3 0 0 0.0000 | dim 1 0/3 0 0 0.0000 | dim 2 0/3 0 0 0.0000 | dim 3 0/3 0 0 0.0000',
    ],
    rate: 25 / 99,
    worst: 'blur',
    hash: 'dxzwarjdgk',
  },
};

describe('round codes check as before', { timeout: 60_000 }, () => {
  for (const [name, design] of [['PLAIN', PLAIN], ['PLAIN_WORD', PLAIN_WORD], ['POOR', POOR]] as const) {
    it(`${name}: the same report, row by row`, () => {
      const r = check(design);
      const pin = PINS[name];
      expect(lines(r)).toEqual(pin.lines);
      expect(r.rate).toBeCloseTo(pin.rate, 12);
      expect(r.worst?.fault).toBe(pin.worst);
      expect(hash(untimed(r))).toBe(pin.hash);
    });
  }
});

describe('round codes draw as before', () => {
  it('the same SVG and pixels, plain and with decoration', () => {
    const got = [PLAIN, BUSY_ART].map((d) => {
      const drawing = render(d, 123456789);
      const svg = toSvg(drawing);
      return [svg.length, hash(svg), hash(rasterize(drawing, { size: 300, turn: 0.7 }).data)];
    });
    expect(got).toEqual([
      [7839, '23fmiyhwlda', '504g4oe43j'],
      [14309, '25hofqosqcc', 'hziq0599ew'],
    ]);
  });
});

describe('round codes read as before', () => {
  it('found in the same place, with the same read, quick and full', () => {
    const pic = rasterize(render(PLAIN, 987654321), { size: 600 });
    const got = [
      { size: 0.6, tilt: 0.4, turn: 1, spin: 0.3, blur: 1.5 },
      { size: 0.4, tilt: 0.2, turn: 4, spin: 2, noise: 10 },
    ].flatMap((shot) =>
      [true, false].map((quick) => {
        const s = scanDesign(shoot(pic, shot, { size: 400, seed: 7 }), PLAIN, { quick });
        return { ring: s.ring && [s.ring.x, s.ring.y, s.ring.r].map((v) => +v.toFixed(6)), read: s.read };
      }),
    );
    const read = { value: 987654321, err: 0 };
    expect(got).toEqual([
      { ring: [199.084996, 203.014041, 79.601301], read },
      { ring: [199.084996, 203.014041, 79.601301], read },
      { ring: [199.611667, 200.337588, 54.493148], read },
      { ring: [199.611667, 200.337588, 54.493148], read },
    ]);
  });
});
