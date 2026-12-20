// Reed-Solomon over GF(16): words of 15
// four-bit digits, K of them data and 15 - K checks, so a word fixes up to
// (15 - K) / 2 bad digits.

const EXP = new Array<number>(30);
const LOG = new Array<number>(16).fill(0);
{
  let x = 1;
  for (let i = 0; i < 15; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 16) x ^= 0x13;
  }
  for (let i = 15; i < 30; i++) EXP[i] = EXP[i - 15];
}
const mul = (a: number, b: number) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
const inv = (a: number) => EXP[(15 - LOG[a]) % 15];
const gpow = (x: number, p: number) => EXP[(((LOG[x] * p) % 15) + 15) % 15];
const a2 = (i: number) => EXP[((i % 15) + 15) % 15];

/** Digits in one word. */
export const RS_N = 15;
const N = RS_N;

type Poly = number[];
const pAdd = (p: Poly, q: Poly): Poly => {
  const n = Math.max(p.length, q.length);
  const r = new Array<number>(n).fill(0);
  p.forEach((v, i) => {
    r[i + n - p.length] = v;
  });
  q.forEach((v, i) => {
    r[i + n - q.length] ^= v;
  });
  return r;
};
const pMul = (p: Poly, q: Poly): Poly => {
  const r = new Array<number>(p.length + q.length - 1).fill(0);
  for (let i = 0; i < p.length; i++) for (let j = 0; j < q.length; j++) r[i + j] ^= mul(p[i], q[j]);
  return r;
};
const pScale = (p: Poly, x: number) => p.map((v) => mul(v, x));
const pEval = (p: Poly, x: number) => {
  let y = p[0];
  for (let i = 1; i < p.length; i++) y = mul(y, x) ^ p[i];
  return y;
};

export interface ReedSolomon {
  /** K data digits (0–15) and their 15 - K check digits. */
  enc(d: number[]): number[];
  /** Fifteen digits back to the K data digits, fixing at most `maxErr` bad ones; null when it can't. */
  dec(msg: number[], maxErr: number): { data: number[]; err: number } | null;
}

function make(K: number): ReedSolomon {
  const NS = N - K;
  let GEN: Poly = [1];
  for (let i = 0; i < NS; i++) GEN = pMul(GEN, [1, a2(i)]);
  const enc = (d: number[]): number[] => {
    const m = d.concat(new Array<number>(NS).fill(0));
    for (let i = 0; i < K; i++) {
      const c = m[i];
      if (c) for (let j = 1; j < GEN.length; j++) m[i + j] ^= mul(GEN[j], c);
    }
    return d.concat(m.slice(K));
  };
  const dec = (msg: number[], maxErr: number): { data: number[]; err: number } | null => {
    const synd = [0];
    for (let i = 0; i < NS; i++) synd.push(pEval(msg, a2(i)));
    if (synd.every((v) => !v)) return { data: msg.slice(0, K), err: 0 };
    let el: Poly = [1];
    let ol: Poly = [1];
    for (let i = 0; i < NS; i++) {
      const k = i + 1;
      let d = synd[k];
      for (let j = 1; j < el.length; j++) d ^= mul(el[el.length - 1 - j], synd[k - j]);
      ol = ol.concat([0]);
      if (d) {
        if (ol.length > el.length) {
          const nl = pScale(ol, d);
          ol = pScale(el, inv(d));
          el = nl;
        }
        el = pAdd(el, pScale(ol, d));
      }
    }
    while (el.length && !el[0]) el.shift();
    const errs = el.length - 1;
    if (errs * 2 > NS || errs > maxErr) return null;
    const rl = el.slice().reverse();
    const pos: number[] = [];
    for (let i = 0; i < N; i++) if (pEval(rl, gpow(2, i)) === 0) pos.push(N - 1 - i);
    if (pos.length !== errs) return null;
    const cp = pos.map((p) => N - 1 - p);
    let loc: Poly = [1];
    cp.forEach((i) => {
      loc = pMul(loc, pAdd([1], [gpow(2, i), 0]));
    });
    const sr = synd.slice().reverse();
    const pr = pMul(sr, loc);
    const ev = pr.slice(pr.length - loc.length).reverse();
    const X = cp.map((i) => gpow(2, -(15 - i)));
    const E = new Array<number>(N).fill(0);
    for (let i = 0; i < X.length; i++) {
      const xi = inv(X[i]);
      let lp = 1;
      for (let j = 0; j < X.length; j++) if (j !== i) lp = mul(lp, 1 ^ mul(xi, X[j]));
      if (!lp) return null;
      const y = mul(X[i], pEval(ev.slice().reverse(), xi));
      E[pos[i]] = mul(y, inv(lp));
    }
    const out = pAdd(msg, E);
    for (let i = 0; i < NS; i++) if (pEval(out, a2(i))) return null;
    return { data: out.slice(0, K), err: errs };
  };
  return { enc, dec };
}

const made = new Map<number, ReedSolomon>();

/** The RS(15, K) code, for 1 ≤ K ≤ 14. */
export function reedSolomon(K: number): ReedSolomon {
  if (!Number.isInteger(K) || K < 1 || K > 14) throw new RangeError(`RS(15, ${K}) needs 1 ≤ K ≤ 14`);
  let rs = made.get(K);
  if (!rs) made.set(K, (rs = make(K)));
  return rs;
}
