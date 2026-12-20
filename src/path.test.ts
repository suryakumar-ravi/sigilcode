import { describe, expect, it } from 'vitest';

import { circlePath, ellipsePath } from './index.js';
import { flattenPath, type Polygon } from './path.js';

/** Signed area (shoelace); positive when the points run clockwise on screen (y down). */
const area = (p: Polygon) => p.reduce((s, [x, y], i) => s + (x * p[(i + 1) % p.length][1] - p[(i + 1) % p.length][0] * y), 0) / 2;
const areaOf = (d: string, tol = 1e-5) => flattenPath(d, tol).reduce((s, p) => s + Math.abs(area(p)), 0);

describe('flattening SVG path data', () => {
  it('lines: M L H V Z, absolute and relative, with implicit linetos', () => {
    const square = [[0, 0], [2, 0], [2, 2], [0, 2]];
    expect(flattenPath('M0 0L2 0L2 2L0 2Z')).toEqual([square]);
    expect(flattenPath('M0 0H2V2H0Z')).toEqual([square]);
    expect(flattenPath('m0 0h2v2h-2z')).toEqual([square]);
    expect(flattenPath('M0,0 2,0 2,2 0,2z')).toEqual([square]);
    expect(flattenPath('m0 0 2 0 0 2-2 0z')).toEqual([square]);
    // Packed numbers: signs and dots start new ones.
    expect(flattenPath('M1-2.5.5.5L1e1 2E-1')).toEqual([[[1, -2.5], [0.5, 0.5], [10, 0.2]]]);
  });

  it('subpaths: a new M or a command after Z starts one', () => {
    const two = flattenPath('M0 0h1v1h-1zM5 5h1v1h-1z');
    expect(two).toHaveLength(2);
    expect(two[1][0]).toEqual([5, 5]);
    const after = flattenPath('M1 1h1v1h-1z l2 0 0 2z');
    expect(after).toHaveLength(2);
    expect(after[1]).toEqual([[1, 1], [3, 1], [3, 3]]);
  });

  it('arcs: whole circles and turned ellipses, flags packed or spaced', () => {
    expect(areaOf(circlePath(0.3, -0.2, 0.5))).toBeCloseTo(Math.PI * 0.25, 3);
    expect(areaOf(ellipsePath(1, 1, 0.8, 0.3, 90))).toBeCloseTo(Math.PI * 0.24, 4);
    // Turned 30°, at full precision (rounded ends would make the two halves overlap a little).
    const [dx, dy] = [0.8 * Math.cos(Math.PI / 6), 0.8 * Math.sin(Math.PI / 6)];
    expect(areaOf(`M${-dx} ${-dy}A0.8 0.3 30 1 0 ${dx} ${dy}A0.8 0.3 30 1 0 ${-dx} ${-dy}z`)).toBeCloseTo(Math.PI * 0.24, 4);
    expect(flattenPath('M0 0a1 1 0 0 1 2 0z')).toEqual(flattenPath('M0 0a1 1 0 012 0z'));
    // A half disc, either way round, and radii too small are scaled up.
    expect(areaOf('M0 0A1 1 0 0 1 2 0Z')).toBeCloseTo(Math.PI / 2, 3);
    expect(areaOf('M0 0A1 1 0 0 0 2 0Z')).toBeCloseTo(Math.PI / 2, 3);
    expect(areaOf('M0 0A0.1 0.1 0 0 0 2 0Z')).toBeCloseTo(Math.PI / 2, 3);
    // The sweep flag picks the side: clockwise on screen bulges up (y down).
    expect(Math.min(...flattenPath('M0 0A1 1 0 0 1 2 0Z')[0].map((p) => p[1]))).toBeCloseTo(-1, 3);
    expect(Math.max(...flattenPath('M0 0A1 1 0 0 0 2 0Z')[0].map((p) => p[1]))).toBeCloseTo(1, 3);
    // A large arc of a small circle: three quarters of it.
    expect(areaOf('M1 0A1 1 0 1 1 0 -1L0 0Z')).toBeCloseTo((3 * Math.PI) / 4, 3);
  });

  it('cubic and quadratic curves, with their smooth forms', () => {
    // A circle from four cubics: within 0.03% of the true area.
    const c = 0.5522847498;
    const ring = `M1 0C1 ${c} ${c} 1 0 1C${-c} 1 -1 ${c} -1 0C-1 ${-c} ${-c} -1 0 -1C${c} -1 1 ${-c} 1 0Z`;
    expect(areaOf(ring)).toBeCloseTo(Math.PI, 2);
    const smooth = `M1 0C1 ${c} ${c} 1 0 1S-1 ${c} -1 0S${-c} -1 0 -1S1 ${-c} 1 0Z`;
    expect(flattenPath(smooth)).toEqual(flattenPath(ring));
    // A parabola's segment is two thirds of its box.
    expect(areaOf('M0 0Q1 -1 2 0Z')).toBeCloseTo(2 / 3, 3);
    expect(flattenPath('M0 0Q1 -1 2 0T4 0')).toEqual(flattenPath('M0 0Q1 -1 2 0Q3 1 4 0'));
    expect(flattenPath('m0 0q1 -1 2 0t2 0')).toEqual(flattenPath('M0 0Q1 -1 2 0Q3 1 4 0'));
    expect(flattenPath('m0 0c0 1 1 1 1 0s1 -1 1 0')).toEqual(flattenPath('M0 0C0 1 1 1 1 0C1 -1 2 -1 2 0'));
    // S after a line, T after a line: the first control point is the current point.
    expect(flattenPath('M0 0L1 0S2 1 3 0')).toEqual(flattenPath('M0 0L1 0C1 0 2 1 3 0'));
    expect(flattenPath('M0 0L1 0T3 0')).toEqual(flattenPath('M0 0L1 0Q1 0 3 0'));
  });

  it('a finer tolerance gives more points, never a worse shape', () => {
    const coarse = flattenPath(circlePath(0, 0, 1), 0.01)[0].length;
    const fine = flattenPath(circlePath(0, 0, 1), 0.0001)[0].length;
    expect(fine).toBeGreaterThan(coarse * 5);
    expect(areaOf(circlePath(0, 0, 1), 0.0001)).toBeCloseTo(Math.PI, 3);
  });

  it('refuses what it cannot read', () => {
    expect(() => flattenPath('M0 0L1')).toThrow(SyntaxError);
    expect(() => flattenPath('0 0L1 1')).toThrow(SyntaxError);
    expect(() => flattenPath('M0 0L1 1 X')).toThrow(SyntaxError);
    expect(flattenPath('')).toEqual([]);
  });
});
