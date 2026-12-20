// Code forms: every key's cells, how a number fills them, and reading it
// back. The pins hold each key's cell values for one number: a code printed
// today must read the same in every later 1.x.

import { describe, expect, it } from 'vitest';

import { encodeForm, FORM_KEYS, FORM_MAX, FORM_PATTERNS, formKey, formLayout, readForm, type FormKey, type FormName } from './index.js';

const pinned: [FormKey, number, string][] = [
  ['hex-orbit', 99, '110100010001101111101011111101001100101000001011111110001100100001101000110011001110000000100010100'],
  ['hex-facet', 99, '011011001001101111001010111000111011010101001000001001111011001110100101111001110011010101101111001'],
  ['hex-dot', 99, '111111010010000110000000000100111011000111011010100010100101101111011000111100101011011111000111001'],
  ['shield-orbit', 106, '1101010010000011101001001011110011100011001111000000000111101110101111001010011111111110111010100010011100'],
  ['shield-facet', 106, '1000001001000110100010110010001001000110111101000110011011000111001101101101100110110111110001100000010100'],
  ['shield-dot', 106, '0001101101100000000001110011101110100001110101011110001010110011001010101110010101011001011001011001101111'],
  ['arch-orbit', 90, '100101000101010100001100111011111101010001011101010010100011010001001111010001101100011100'],
  ['arch-facet', 90, '011100011000110100110000111010000011100111111110001000101100100001001110101001100010111011'],
  ['arch-dot', 90, '011111100011011011110100000101110110010100101010000001011101011101001010001101100110100110'],
  ['wave', 42, '120022330122100032313220202111132220021103'],
  ['skyline', 40, '2331230111323331012122123210300113123231'],
  ['morse', 87, '100001111100001111010011111101111101000110101100001110011000110000101100010111011000010'],
  ['matrix', 104, '10101010010001111001010011100010100101001010110001110001111010111001001110100101011001001111110111011010'],
  ['honey', 86, '01000100110110110001011000101111001011111000000011111100100100111110101011010001000011'],
  ['prism', 98, '10000000110100000000010101111110000011100010101101111110111011110000011111000001101000010101011000'],
  ['contour', 85, '1111111000110111110010101001000111010010000100011011000100000000010111111110111000101'],
  ['ticks', 44, '13203112002221322301113012211002120130001012'],
  ['spiral', 94, '1101100100100000010100111111010000110001110000110011011000011000100110001001101010101000111000'],
  ['chevron', 91, '0101010000010010100010111000010100101111100110101000011101001110000101001110111111111110001'],
  ['sunburst-rays', 43, '3033023220312001233331332012013132031021230'],
  ['sunburst-beads', 43, '3010211020122302132311031330122311000010201'],
  ['sunburst-petals', 43, '1103000110113001320130322011220210003323321'],
  ['ripple-wave', 119, '00110010001011011110101001101101110110111101010011000111000100101001101000000011001001000010111111100110001000110110111'],
  ['ripple-zigzag', 119, '00010010110011101011010000001101111101110000010011000100111000100000010110000001010101101110010011101100000011110101011'],
  ['halftone', 128, '00101001111000011010000011101111111011100100010100101110100110011101100111011000100111100100100000110101100000101101011001110011'],
  ['diamond', 84, '110001000010010010111011000100011010011001010101110101011111011101101010010010011000'],
  ['flow', 92, '01101100001010110010111000111101101100000110110011010000010011101111010000010011100100000010'],
  ['pill-orbit', 136, '0101101000001100110011011010000100111000011101100010000100101111111111101100010000000111100100101100000010011000111010100101101101111101'],
  ['pill-facet', 136, '0110001000100000010111011011010100000010100001011011101111110000110011110100100100000110001100001000000100110111111101001110110100000011'],
  ['pill-dot', 136, '0000110100011001000110001100100001001110011000100001111110100111100000110011111011000100001100101010000101100000111001110100010101111110'],
];

describe('form keys', () => {
  it('pairs each form and pattern with a key', () => {
    expect(formKey('hex')).toBe('hex-orbit');
    expect(formKey('sunburst', 'petals')).toBe('sunburst-petals');
    expect(formKey('matrix', 'dots')).toBe('matrix');
    expect(() => formKey('matrix', 'stars')).toThrow(RangeError);
    const keys = new Set<string>();
    for (const form of Object.keys(FORM_PATTERNS) as FormName[]) for (const p of FORM_PATTERNS[form]) keys.add(formKey(form, p));
    expect([...keys].sort()).toEqual([...FORM_KEYS].sort());
  });

  it('refuses a key it does not know', () => {
    expect(() => formLayout('ring' as FormKey)).toThrow(RangeError);
  });
});

describe('form layouts', () => {
  it('hold six data bytes and at least four repair bytes', () => {
    for (const key of FORM_KEYS) {
      const lay = formLayout(key);
      expect(lay.bits).toBe(lay.cells.reduce((s, c) => s + Math.log2(c.levels), 0));
      expect(lay.bytes).toBe(Math.floor(lay.bits / 8));
      expect(lay.repair).toBeGreaterThanOrEqual(4);
      expect(lay.maxErrors).toBeLessThanOrEqual(Math.floor(lay.repair / 2));
    }
  });

  it('keep every cell inside the view', () => {
    for (const key of FORM_KEYS) {
      const { view, cells } = formLayout(key);
      for (const c of cells)
        for (const [x, y] of c.points) {
          expect(x).toBeGreaterThan(view.x);
          expect(x).toBeLessThan(view.x + view.w);
          expect(y).toBeGreaterThan(view.y);
          expect(y).toBeLessThan(view.y + view.h);
        }
    }
  });
});

describe('form cells', () => {
  it('hold a number as they did when the forms were made', () => {
    expect(pinned.map((p) => p[0]).sort()).toEqual([...FORM_KEYS].sort());
    for (const [key, cells, values] of pinned) {
      expect(formLayout(key).cells.length).toBe(cells);
      expect(encodeForm(key, 123456789).join('')).toBe(values);
    }
  });

  it('read back every number, fixing bad cells', () => {
    for (const key of FORM_KEYS) {
      const lay = formLayout(key);
      for (const v of [0, 1, 31337, 987654321, FORM_MAX]) {
        const cells = encodeForm(key, v);
        expect(readForm(key, cells)).toEqual({ value: v, err: 0 });
        const bad = cells.slice();
        bad[3] = (bad[3] + 1) % lay.cells[3].levels;
        bad[20] = (bad[20] + 1) % lay.cells[20].levels;
        expect(readForm(key, bad)?.value).toBe(v);
      }
    }
  });

  it('use unsure cells as erasures when there are too many errors', () => {
    const key: FormKey = 'pill-orbit';
    const lay = formLayout(key);
    const cells = encodeForm(key, 4242);
    const sure = cells.map(() => 1);
    // Eight bad cells in eight different bytes: past the errors it fixes alone.
    for (let i = 0; i < 8; i++) {
      const at = i * 8 + 1;
      cells[at] ^= 1;
      sure[at] = 0;
    }
    expect(readForm(key, cells)).toBeNull();
    const r = readForm(key, cells, sure);
    expect(r?.value).toBe(4242);
    expect(r?.erased).toBeGreaterThan(0);
    expect(lay.maxErrors).toBe(4);
  });

  it('refuse numbers past 40 bits and the wrong count of cells', () => {
    expect(() => encodeForm('matrix', FORM_MAX + 1)).toThrow(RangeError);
    expect(() => encodeForm('matrix', -1)).toThrow(RangeError);
    expect(() => encodeForm('matrix', 1.5)).toThrow(RangeError);
    expect(() => readForm('matrix', [0, 1, 0])).toThrow(RangeError);
  });

  it('never read one key as another', () => {
    for (const key of FORM_KEYS) {
      const cells = encodeForm(key, 123456789);
      for (const other of FORM_KEYS) {
        if (other === key || formLayout(other).cells.length !== cells.length) continue;
        const levels = formLayout(other).cells.every((c, i) => c.levels === formLayout(key).cells[i].levels);
        if (levels) expect(readForm(other, cells)).toBeNull();
      }
    }
  });
});
