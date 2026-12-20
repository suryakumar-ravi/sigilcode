// sigilcode: scannable codes you design.
//
//   payload ─► codec (rs) ─► layout ─► art (yours) ─► SVG / canvas
//   pixels  ─► scan: anchor ─► slant ─► sample slots ─► codec ─► payload
//
// - rs: Reed-Solomon over GF(16), RS(15, K).
// - layout: rings of slots, interleaved words, mask; a slot's bit is a big (1) or small (0) bubble.
// - scan: finds the anchor (a dark band round a light middle), fits it at a slant, reads the slots.
// - svg: path pieces for drawing the art.
//
// It knows nothing of what a code means or how it looks beyond the anchor and
// the bubbles: the payload (accept) and the art are yours.

export { reedSolomon, RS_N, type ReedSolomon, type SymbolBits } from './rs.js';
export { dataDigits, digitsOf, hash01, layBits, layRead, numberOf, ringSlots, slotCount, SPARE_CHECK_BITS, type LayReadOptions, type RingLayout } from './layout.js';
export { scanRing, type Pixels, type RingAnchor, type RingScan, type RingScanOptions } from './scan.js';
export { circlePath, ellipsePath } from './svg.js';
