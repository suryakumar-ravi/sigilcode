// Build the TypeScript package first. Write reference vectors to stdout.
import { bytesPayload, layBits } from '../../dist/index.js';

for (const symbol of [4, 8]) {
  for (const words of [1, 2, 3]) {
    for (const check of [0, 4, 8, 12, 16, 24, 32]) {
      const n = symbol === 4 ? 15 : 32;
      const k = symbol === 4 ? 11 : 17;
      const size = n * words * symbol;
      const mask = Array.from({ length: size }, (_, i) => Number((i * 13 + 5) % 17 < 7));
      const layout = { symbol, n, k, words, rings: [{ r: 0.8, n: size }], mask, big: 0.1, small: 0.04 };
      const payload = bytesPayload(layout, { check });
      const bytes = Uint8Array.from({ length: payload.length }, (_, i) => (i * 57 + check + 17) & 255);
      const slots = layBits(layout, payload.encode(bytes));
      console.log([symbol, n, k, words, check, Buffer.from(bytes).toString('hex'), mask.join(''), slots.join('')].join(' '));
    }
  }
}
