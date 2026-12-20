// Reed-Solomon over GF(16) or GF(256): words of n four-bit digits (n ≤ 15)
// or bytes (n ≤ 255), k of them data and n - k checks. A word fixes e unknown
// bad digits and f known-bad ones (erasures) as long as 2e + f ≤ n - k.

/** A binary field GF(2^m): exp and log tables. */
interface Field {
  /** Symbol bits. */
  m: number;
  /** Nonzero elements (2^m - 1), the longest word. */
  q1: number;
  exp: number[];
  log: number[];
}

function field(m: number, poly: number): Field {
  const q1 = (1 << m) - 1;
  const exp = new Array<number>(2 * q1);
  const log = new Array<number>(q1 + 1).fill(0);
  let x = 1;
  for (let i = 0; i < q1; i++) {
    exp[i] = x;
    log[x] = i;
    x <<= 1;
    if (x & (q1 + 1)) x ^= poly;
  }
  for (let i = q1; i < 2 * q1; i++) exp[i] = exp[i - q1];
  return { m, q1, exp, log };
}

const FIELDS = { 4: field(4, 0x13), 8: field(8, 0x11d) } as const;

/** Digits in one GF(16) word. */
export const RS_N = 15;

/** Bits in one digit: 4 (GF(16), the default) or 8 (GF(256), bytes). */
export type SymbolBits = 4 | 8;

/** An RS(n, k) code: k data digits in a word of n, each digit `symbol` bits. */
export interface ReedSolomon {
  /** Bits in each digit. */
  readonly symbol: SymbolBits;
  /** Digits in a word. */
  readonly n: number;
  /** Data digits in a word. */
  readonly k: number;
  /** k data digits (each below 2^symbol) and their n - k check digits. */
  enc(d: number[]): number[];
  /**
   * n digits back to the k data digits, or null when it can't. It fixes at
   * most `maxErr` bad digits it has to find itself, plus any at the
   * `erasures` positions (digits known to be unsure), within 2·errors +
   * erasures ≤ n - k. `err` counts the digits it changed.
   */
  dec(msg: number[], maxErr: number, erasures?: readonly number[]): { data: number[]; err: number } | null;
}

// Polynomials are arrays of coefficients, lowest power first.
function make(F: Field, n: number, k: number): ReedSolomon {
  const { exp, log, q1 } = F;
  const mul = (a: number, b: number) => (a && b ? exp[log[a] + log[b]] : 0);
  const div = (a: number, b: number) => (a ? exp[log[a] + q1 - log[b]] : 0);
  const alpha = (i: number) => exp[((i % q1) + q1) % q1];
  const evalLow = (p: number[], x: number) => {
    let y = 0;
    for (let i = p.length - 1; i >= 0; i--) y = mul(y, x) ^ p[i];
    return y;
  };
  const polyMul = (p: number[], q: number[]) => {
    const r = new Array<number>(p.length + q.length - 1).fill(0);
    for (let i = 0; i < p.length; i++) if (p[i]) for (let j = 0; j < q.length; j++) r[i + j] ^= mul(p[i], q[j]);
    return r;
  };
  const ns = n - k;
  // The generator, highest power first: (x + α^0)(x + α^1)…(x + α^(ns-1)).
  let gen = [1];
  for (let i = 0; i < ns; i++) {
    const g = new Array<number>(gen.length + 1).fill(0);
    for (let j = 0; j < gen.length; j++) {
      g[j] ^= gen[j];
      g[j + 1] ^= mul(gen[j], alpha(i));
    }
    gen = g;
  }
  const top = 1 << F.m;
  const enc = (d: number[]): number[] => {
    if (d.length !== k) throw new RangeError(`a word holds ${k} data digits, not ${d.length}`);
    for (const v of d) if (!Number.isInteger(v) || v < 0 || v >= top) throw new RangeError(`${v} is not a ${F.m}-bit digit`);
    const m = d.concat(new Array<number>(ns).fill(0));
    for (let i = 0; i < k; i++) {
      const c = m[i];
      if (c) for (let j = 1; j < gen.length; j++) m[i + j] ^= mul(gen[j], c);
    }
    return d.concat(m.slice(k));
  };
  // Digit p of a word is the coefficient of x^(n-1-p); its locator is α^(n-1-p).
  const locOf = (p: number) => alpha(n - 1 - p);
  const syndromes = (msg: number[]) => {
    const s: number[] = [];
    for (let i = 0; i < ns; i++) {
      const x = alpha(i);
      let y = 0;
      for (const v of msg) y = mul(y, x) ^ v;
      s.push(y);
    }
    return s;
  };
  const dec = (msg: number[], maxErr: number, erasures: readonly number[] = []): { data: number[]; err: number } | null => {
    if (msg.length !== n) return null;
    // Digits that can't be in a word: nothing to decode.
    for (const v of msg) if (!Number.isInteger(v) || v < 0 || v >= top) return null;
    const S = syndromes(msg);
    if (S.every((v) => !v)) return { data: msg.slice(0, k), err: 0 };
    const er = [...new Set(erasures)].filter((p) => p >= 0 && p < n);
    const f = er.length;
    if (f > ns) return null;
    // Erasure locator Γ(x) = Π (1 + X x).
    let gamma = [1];
    for (const p of er) gamma = polyMul(gamma, [1, locOf(p)]);
    // Forney syndromes: Γ(x)S(x), past the erasures' share.
    const xi = polyMul(gamma, S).slice(0, ns);
    const T = xi.slice(f);
    // Berlekamp-Massey on them: the locator of the bad digits not already known.
    let sigma = [1];
    let B = [1];
    let L = 0;
    let shift = 1;
    let b = 1;
    for (let r = 0; r < T.length; r++) {
      let d = T[r];
      for (let i = 1; i <= L; i++) d ^= mul(sigma[i] ?? 0, T[r - i]);
      if (!d) {
        shift++;
        continue;
      }
      const c = div(d, b);
      const next = sigma.slice();
      for (let i = 0; i < B.length; i++) {
        const j = i + shift;
        while (next.length <= j) next.push(0);
        next[j] ^= mul(c, B[i]);
      }
      if (2 * L <= r) {
        B = sigma;
        L = r + 1 - L;
        b = d;
        shift = 1;
      } else shift++;
      sigma = next;
    }
    while (sigma.length > 1 && !sigma[sigma.length - 1]) sigma.pop();
    const e = sigma.length - 1;
    if (e !== L || e > maxErr || 2 * e + f > ns) return null;
    // Every bad digit: Ψ = σΓ, its roots found by trying each position.
    const psi = polyMul(sigma, gamma);
    const pos: number[] = [];
    for (let p = 0; p < n; p++) if (!evalLow(psi, div(1, locOf(p)))) pos.push(p);
    if (pos.length !== psi.length - 1) return null;
    // Forney: the value at each, X·Ω(X⁻¹)/Ψ'(X⁻¹), with Ω = SΨ mod x^ns.
    const omega = polyMul(S, psi).slice(0, ns);
    const dpsi = psi.map((v, i) => (i & 1 ? v : 0)).slice(1);
    const out = msg.slice();
    let err = 0;
    for (const p of pos) {
      const X = locOf(p);
      const xinv = div(1, X);
      const den = evalLow(dpsi, xinv);
      if (!den) return null;
      const y = mul(X, div(evalLow(omega, xinv), den));
      if (y) {
        out[p] ^= y;
        err++;
      }
    }
    if (syndromes(out).some((v) => v)) return null;
    return { data: out.slice(0, k), err };
  };
  return { symbol: F.m as SymbolBits, n, k, enc, dec };
}

const made = new Map<string, ReedSolomon>();

/**
 * The RS(n, k) code: k data digits in words of n. Digits are four bits
 * unless `symbol` is 8; n is 15 unless given, and at most 15 for four-bit
 * digits or 255 for bytes. `reedSolomon(k)` is the RS(15, k) code over GF(16).
 */
export function reedSolomon(k: number, code: { n?: number; symbol?: SymbolBits } = {}): ReedSolomon {
  const symbol = code.symbol ?? 4;
  const n = code.n ?? RS_N;
  if (symbol !== 4 && symbol !== 8) throw new RangeError(`Reed-Solomon digits are 4 or 8 bits, not ${symbol}`);
  const F = FIELDS[symbol];
  if (!Number.isInteger(n) || n < 2 || n > F.q1) throw new RangeError(`RS(${n}, ${k}) over ${symbol}-bit digits needs 2 ≤ n ≤ ${F.q1}`);
  if (!Number.isInteger(k) || k < 1 || k >= n) throw new RangeError(`RS(${n}, ${k}) needs 1 ≤ k < n`);
  const key = `${symbol}:${n}:${k}`;
  let rs = made.get(key);
  if (!rs) made.set(key, (rs = make(F, n, k)));
  return rs;
}
