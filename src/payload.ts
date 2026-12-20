// What a code carries: values turned into a layout's data digits and back.
// A payload fills the layout's data bits, most significant first, and may
// keep its last few bits for a CRC of the rest, so a read that the
// Reed-Solomon words let through by mistake is still caught.

import { dataBits, layoutCode, type RingLayout } from './layout.js';
import type { SymbolBits } from './rs.js';

/** A kind of value a layout can carry. */
export interface Payload<T> {
  /** Bits the value itself has (the layout's data bits less the check). */
  readonly bits: number;
  /** The value as the layout's data digits, for `layBits`. Throws if it doesn't fit. */
  encode(value: T): number[];
  /** Data digits back to the value, or null when the check fails or they say nothing valid: pass it to `scanRing` as `accept`. */
  accept(data: number[]): T | null;
}

/** CRC check sizes, in bits. */
export type CheckBits = 0 | 4 | 8 | 12 | 16 | 24 | 32;

/** How a payload frames its value: the CRC it keeps in the last data bits. */
export interface PayloadOptions {
  /** Bits kept for a CRC of the value; none unless given. */
  check?: CheckBits;
}

/** Digits (4 or 8 bits each) as bits, most significant first. */
export function digitsToBits(digits: readonly number[], symbol: SymbolBits): number[] {
  const out: number[] = [];
  for (const d of digits) for (let i = symbol - 1; i >= 0; i--) out.push((d >> i) & 1);
  return out;
}

/** Bits back to digits of `symbol` bits, the last one padded with zeros. */
export function bitsToDigits(bits: readonly number[], symbol: SymbolBits): number[] {
  const out: number[] = [];
  for (let i = 0; i < bits.length; i += symbol) {
    let v = 0;
    for (let b = 0; b < symbol; b++) v = (v << 1) | (bits[i + b] ? 1 : 0);
    out.push(v);
  }
  return out;
}

/** Bytes as four-bit digits (high half first) or as they are for byte digits. */
export function bytesToDigits(bytes: ArrayLike<number>, symbol: SymbolBits): number[] {
  const b = Array.from(bytes, (v) => v & 255);
  if (symbol === 8) return b;
  return b.flatMap((v) => [v >> 4, v & 15]);
}

/** Digits back to bytes; four-bit digits pair up, high half first. */
export function digitsToBytes(digits: readonly number[], symbol: SymbolBits): Uint8Array {
  if (symbol === 8) return Uint8Array.from(digits);
  const out = new Uint8Array(Math.floor(digits.length / 2));
  for (let i = 0; i < out.length; i++) out[i] = ((digits[2 * i] & 15) << 4) | (digits[2 * i + 1] & 15);
  return out;
}

const CRC_POLY: Record<Exclude<CheckBits, 0>, number> = {
  4: 0x3,
  8: 0x07,
  12: 0x80f,
  16: 0x1021,
  24: 0x864cfb,
  32: 0x04c11db7,
};

/** A CRC of `width` bits over bits, most significant first, starting from all ones. */
export function crcBits(bits: readonly number[], width: Exclude<CheckBits, 0>): number[] {
  const poly = CRC_POLY[width];
  if (poly == null) throw new RangeError(`no ${width}-bit CRC; use 4, 8, 12, 16, 24 or 32`);
  const top = 2 ** (width - 1);
  const all = 2 ** width;
  let c = all - 1;
  for (const b of bits) {
    const hi = c >= top ? 1 : 0;
    c = (c - hi * top) * 2;
    if (hi ^ (b ? 1 : 0)) c = xor(c, poly);
  }
  const out: number[] = [];
  for (let i = width - 1; i >= 0; i--) out.push(Math.floor(c / 2 ** i) & 1);
  return out;
}

/** XOR of two non-negative integers below 2^32 without going negative. */
const xor = (a: number, b: number) => (a ^ b) >>> 0;

interface Frame {
  symbol: SymbolBits;
  digits: number;
  /** All the data bits. */
  total: number;
  /** The value's bits. */
  bits: number;
  check: CheckBits;
}

function frameOf(lay: RingLayout, opt: PayloadOptions): Frame {
  const rs = layoutCode(lay);
  const total = dataBits(lay);
  const check = opt.check ?? 0;
  if (check && !CRC_POLY[check]) throw new RangeError(`no ${check}-bit CRC; use 4, 8, 12, 16, 24 or 32`);
  if (check >= total) throw new RangeError(`a ${check}-bit check leaves nothing of the layout's ${total} data bits`);
  return { symbol: rs.symbol, digits: rs.k * lay.words, total, bits: total - check, check };
}

/** The value's bits and its check, as the layout's data digits. */
function framed(f: Frame, bits: number[]): number[] {
  const all = f.check ? bits.concat(crcBits(bits, f.check)) : bits;
  return bitsToDigits(all, f.symbol);
}

/** The layout's data digits back to the value's bits, or null when the check fails. */
function unframed(f: Frame, data: number[]): number[] | null {
  if (data.length !== f.digits) return null;
  const all = digitsToBits(data, f.symbol);
  const bits = all.slice(0, f.bits);
  if (f.check) {
    const want = crcBits(bits, f.check);
    for (let i = 0; i < f.check; i++) if (all[f.bits + i] !== want[i]) return null;
  }
  return bits;
}

const bigToBits = (v: bigint, n: number) => {
  const out: number[] = [];
  for (let i = n - 1; i >= 0; i--) out.push(Number((v >> BigInt(i)) & 1n));
  return out;
};
const bitsToBig = (bits: number[]) => bits.reduce((v, b) => (v << 1n) | BigInt(b), 0n);

/** Whole numbers from 0 to 2^bits - 1, as bigints. */
export function bigintPayload(lay: RingLayout, opt: PayloadOptions = {}): Payload<bigint> {
  const f = frameOf(lay, opt);
  const max = (1n << BigInt(f.bits)) - 1n;
  return {
    bits: f.bits,
    encode(value) {
      if (typeof value !== 'bigint' || value < 0n || value > max) throw new RangeError(`${value} is not a whole number from 0 to ${max}`);
      return framed(f, bigToBits(value, f.bits));
    },
    accept(data) {
      const bits = unframed(f, data);
      return bits ? bitsToBig(bits) : null;
    },
  };
}

/** Whole numbers from 0 to 2^bits - 1, for layouts whose value has at most 53 bits. */
export function numberPayload(lay: RingLayout, opt: PayloadOptions = {}): Payload<number> {
  const big = bigintPayload(lay, opt);
  if (big.bits > 53) throw new RangeError(`${big.bits} bits is past what a number holds exactly; use bigintPayload`);
  return {
    bits: big.bits,
    encode(value) {
      if (!Number.isSafeInteger(value) || value < 0) throw new RangeError(`${value} is not a whole number from 0 up`);
      return big.encode(BigInt(value));
    },
    accept(data) {
      const v = big.accept(data);
      return v === null ? null : Number(v);
    },
  };
}

/** A fixed number of bytes: as many whole bytes as the value's bits hold, the bits left over kept zero. */
export function bytesPayload(lay: RingLayout, opt: PayloadOptions = {}): Payload<Uint8Array> & { readonly length: number } {
  const f = frameOf(lay, opt);
  const length = Math.floor(f.bits / 8);
  if (!length) throw new RangeError(`${f.bits} bits hold no whole byte`);
  return {
    bits: f.bits,
    length,
    encode(value) {
      if (value.length !== length) throw new RangeError(`this layout carries exactly ${length} bytes, not ${value.length}`);
      const bits = digitsToBits(Array.from(value), 8);
      while (bits.length < f.bits) bits.push(0);
      return framed(f, bits);
    },
    accept(data) {
      const bits = unframed(f, data);
      if (!bits) return null;
      for (let i = length * 8; i < f.bits; i++) if (bits[i]) return null;
      return digitsToBytes(bitsToDigits(bits.slice(0, length * 8), 8), 8);
    },
  };
}

/** Thirty-two letters and digits for text payloads: five bits a character. */
export const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/**
 * Text of any length up to `maxLength`, in the characters of `alphabet`
 * (each listed once). Each length has its own numbers, so text needs no
 * padding and every value reads back exactly.
 */
export function textPayload(lay: RingLayout, alphabet: string, opt: PayloadOptions = {}): Payload<string> & { readonly maxLength: number } {
  const chars = Array.from(alphabet);
  const N = BigInt(chars.length);
  if (chars.length < 2 || new Set(chars).size !== chars.length) throw new RangeError('an alphabet needs two or more characters, each once');
  const index = new Map(chars.map((c, i) => [c, BigInt(i)]));
  const big = bigintPayload(lay, opt);
  const max = (1n << BigInt(big.bits)) - 1n;
  // The longest text whose numbers all fit: N + N² + … + N^L ≤ max.
  let maxLength = 0;
  for (let sum = 0n, p = 1n; ; maxLength++) {
    p *= N;
    sum += p;
    if (sum > max) break;
  }
  return {
    bits: big.bits,
    maxLength,
    encode(value) {
      const cs = Array.from(value);
      if (cs.length > maxLength) throw new RangeError(`"${value}" is longer than the ${maxLength} characters this layout carries`);
      let v = 0n;
      for (const c of cs) {
        const i = index.get(c);
        if (i === undefined) throw new RangeError(`"${c}" is not in the alphabet`);
        v = v * N + i + 1n;
      }
      return big.encode(v);
    },
    accept(data) {
      let v = big.accept(data);
      if (v === null) return null;
      const out: string[] = [];
      while (v > 0n) {
        v -= 1n;
        out.push(chars[Number(v % N)]);
        v /= N;
      }
      return out.length > maxLength ? null : out.reverse().join('');
    },
  };
}
