// Drawing code forms: every pattern draws as it did when the forms were
// made (SVG and pixels pinned), and the options do what they say.

import { describe, expect, it } from 'vitest';

import { drawForm, encodeForm, FORM_PATTERNS, formKey, formLayout, mixLight, rasterize, toSvg, type FormName } from './index.js';
import { hash } from './testkit/hash.js';

const pinned: [FormName, string, number, string, string][] = [
  ['sunburst', 'rays', 4723, '1qpy0s8yal1', '1civ0c6tha3'],
  ['sunburst', 'beads', 6113, '1y89xez2ale', '16g76vqa19y'],
  ['sunburst', 'petals', 19943, 'jjc6cqvwdh', '29yn5ipivj4'],
  ['ripple', 'wave', 84303, '1d23d0v294w', '23ibot47omj'],
  ['ripple', 'zigzag', 17307, '5pjqy29y7i', '1b5yxb3b5f1'],
  ['wave', 'fill', 3348, 'zr092c5xos', '1y3ezf27744'],
  ['wave', 'bars', 4355, 'v5oh5nexxz', '15qpw5tsco4'],
  ['halftone', 'dots', 7402, '2b8wf545iul', '2awymtb1yi9'],
  ['halftone', 'squares', 26562, '1pwlrbyxw8o', '1ymhwg1vvl3'],
  ['halftone', 'diamonds', 49378, 'eka08tky92', '1mh2i6h2xg1'],
  ['pill', 'orbit', 12147, '1cco97cp24s', 'qodd5nrgsb'],
  ['pill', 'facet', 6097, '10r0f80ed6d', '1aqzerzj04v'],
  ['pill', 'dot', 5826, '13lh36isbxw', '204bew4uv66'],
  ['flow', 'lines', 39082, 'pxjffh4fjs', 'xlagz1w5sq'],
  ['flow', 'dashes', 28859, '1tgucalio6s', '24o1mj4329g'],
  ['skyline', 'towers', 7081, '1aysbencfjn', '1si0iv49jfh'],
  ['skyline', 'rounded', 7477, '24mylirmn5x', '13hqwfv1fn5'],
  ['hex', 'orbit', 8348, '18xsduri2gz', '12yh7xsije'],
  ['hex', 'facet', 6022, '9xed8lowg7', 'hnhd1ci3j7'],
  ['hex', 'dot', 5386, '46u2zbo7yx', '1flyff70rr2'],
  ['shield', 'orbit', 8949, '22yaxnz5e7c', '1f63npc63ep'],
  ['shield', 'facet', 5555, '2d6hq0lwli2', '1unpe3hgmva'],
  ['shield', 'dot', 5407, '1k3o6jjm3bu', 'decn5et208'],
  ['arch', 'orbit', 2618, '11ankr2xrwj', '10qzdqpt0hk'],
  ['arch', 'facet', 3384, 'tt5x61y24l', '1hajifkzpsw'],
  ['arch', 'dot', 3017, '3sryqpqkwz', '190wkbt69fb'],
  ['diamond', 'diamonds', 11826, '25pykgtd41n', '1uzyv1s79e9'],
  ['diamond', 'dots', 5637, '1dnykfanklr', '1i88in4av2o'],
  ['matrix', 'bars', 6934, '29bipm5k8nj', 'vgq86nzlxv'],
  ['matrix', 'dots', 3552, '1zp85sa0uoj', 'ei02nsoqar'],
  ['matrix', 'squares', 11458, '1o3gi4ig3lr', 't45k8deh5x'],
  ['honey', 'hexes', 20067, 'kpesp8dk8y', 'z5aiu5qsl5'],
  ['honey', 'dots', 4431, 'c054xccmlq', '12cpyeyn1tp'],
  ['prism', 'triangles', 20947, '2ammetgmvuw', '1jb7j6h3byp'],
  ['prism', 'dots', 6784, '16yvxjgeoiy', '1x2jrqq7k7t'],
  ['contour', 'dashes', 2123, '1y7qmcz4aqb', 'ci0ewa0bil'],
  ['contour', 'dots', 2721, '1lmsxqehp7t', 'x27b8p2x5k'],
  ['ticks', 'lines', 4815, '21ojrvk443v', '255ojdvbesr'],
  ['ticks', 'beads', 3822, 'm4p8au9q7', '15o7hvy06ly'],
  ['spiral', 'line', 2990, 'swez9vu7t4', '26u0bd9sitm'],
  ['spiral', 'dots', 2651, '2eut1grq3j2', 'i4uy9mgb5m'],
  ['chevron', 'zigzag', 6182, '2ebldi3ysr5', 'mvdthetdet'],
  ['chevron', 'dots', 2889, '2bwaqjbxt1e', '1fzxbjc1l22'],
  ['morse', 'dashes', 1949, '178wt482qwz', '9m6phm68q7'],
  ['morse', 'bars', 3761, '1vzyjgi6vw1', '25gexhrfqds'],
];

describe('form drawings', () => {
  it('draw every pattern as they did when the forms were made', () => {
    expect(pinned.length).toBe(Object.values(FORM_PATTERNS).reduce((n, p) => n + p.length, 0));
    for (const [form, pattern, length, svgHash, pixelHash] of pinned) {
      const key = formKey(form, pattern);
      const d = drawForm(key, encodeForm(key, 123456789), { pattern, frame: true, ink: '#1a1206', paper: '#f6d84a', accent: '#cc3300' });
      const svg = toSvg(d);
      expect([form, pattern, svg.length, hash(svg), hash(rasterize(d, { size: 120 }).data)]).toEqual([form, pattern, length, svgHash, pixelHash]);
    }
  });

  it('frame the form view, with paper round it for a margin', () => {
    const key = formKey('wave');
    const cells = encodeForm(key, 7);
    const plain = drawForm(key, cells);
    expect(plain.view).toEqual(formLayout(key).view);
    expect(plain.shapes.some((s) => s.role === 'paper')).toBe(false);
    const framed = drawForm(key, cells, { margin: 0.1, paper: '#eeeeee' });
    expect(framed.view).toEqual({ x: -20, y: -20, w: 240, h: 140 });
    expect(framed.shapes[0]).toMatchObject({ kind: 'rect', x: -20, y: -20, w: 240, h: 140, fill: '#eeeeee', role: 'paper' });
    const img = rasterize(framed, { size: 240 });
    expect([img.width, img.height]).toEqual([240, 140]);
  });

  it('put the logo where the form keeps it clear', () => {
    const key = formKey('skyline');
    const seen: { x: number; y: number; scale: number }[] = [];
    const d = drawForm(key, encodeForm(key, 7), {
      logo: (at) => {
        seen.push(at);
        return [{ kind: 'circle', x: at.x, y: at.y, r: 10 * at.scale, fill: '#ff0000', role: 'dot' }];
      },
    });
    expect(seen).toEqual([{ x: 36, y: 55, scale: 1.5 }]);
    expect(d.shapes[d.shapes.length - 1]).toMatchObject({ kind: 'circle', x: 36, y: 55, r: 15, role: 'decoration' });
  });

  it('show zeros only as asked: left out, small or light', () => {
    const key = formKey('matrix');
    const cells = encodeForm(key, 99);
    const ones = cells.filter((v) => v).length;
    const dots = (o: Parameters<typeof drawForm>[2]) => drawForm(key, cells, { pattern: 'dots', ...o }).shapes.filter((s) => s.role === 'dot');
    expect(dots({}).length).toBe(ones);
    const small = dots({ bits: 'size' });
    expect(small.length).toBe(cells.length);
    expect(new Set(small.map((s) => (s.kind === 'circle' ? +s.r.toFixed(3) : 0)))).toEqual(new Set([2.55, +(2.55 * 0.42).toFixed(3)]));
    const light = dots({ zero: 'light', ink: '#111111', paper: '#f1ece4' });
    expect(light.length).toBe(cells.length);
    expect(light.filter((s) => s.fill === '#c4c0ba').length).toBe(cells.length - ones);
  });

  it('refuse a pattern the form does not have, and the wrong count of cells', () => {
    const key = formKey('honey');
    expect(() => drawForm(key, encodeForm(key, 1), { pattern: 'bars' })).toThrow(RangeError);
    expect(() => drawForm(key, [0, 1])).toThrow(RangeError);
    expect(() => drawForm(key, encodeForm(key, 1), { margin: -1 })).toThrow(RangeError);
  });
});

describe('mixLight', () => {
  it('mixes as much ink into the paper as keeps it 80% as bright', () => {
    expect(mixLight('#111111', '#f1ece4')).toBe('#c4c0ba');
    expect(mixLight('#0e1726', '#c9f0ff')).toBe('#a4c5d4');
    expect(mixLight('#2a1206', '#ff8a5c')).toBe('#d4724b');
    expect(mixLight('#000', '#fff')).toBe('#d1d1d1');
  });
});
