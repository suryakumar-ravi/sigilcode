// sigilcode: scannable codes you design.
//
//   payload ─► codec (rs) ─► layout ─► art (yours) ─► SVG / canvas
//   pixels  ─► scan: anchor ─► slant ─► sample slots ─► codec ─► payload
//
// - rs: Reed-Solomon RS(n, k) over GF(16) or GF(256), fixing errors and erasures.
// - layout: rings of slots, interleaved words of 4- or 8-bit digits, mask; a slot's bit by size (big 1, small 0) or tone (dark 1, light 0).
// - payload: numbers, bytes and text as data digits, with an optional CRC; each gives the scanner its accept.
// - anchor: the band the code is found by, round or a rounded square, round a light middle.
// - scan: finds the anchor, fits it at a slant, reads the slots.
// - design: layout + anchor + art + payload; render(design, value) gives plain shapes.
// - svg, canvas: draw those shapes as an SVG document or onto a 2D canvas.
// - raster: draw them as pixels with no canvas, every SVG path command included.
// - camera: a phone's picture of a printed code (slant, blur, light, grain, glare), to test designs.
// - check: how often a design reads through that camera, fault by fault, before it is printed.
//
// It knows nothing of what a code means or how it looks beyond the anchor and
// the bubbles: the payload (accept) and the art are yours.

export { reedSolomon, RS_N, type ReedSolomon, type SymbolBits } from './rs.js';
export { BIT_THRESHOLD, dataBits, dataDigits, digitsOf, hash01, layBits, layoutCode, layRead, numberOf, ringSlots, slotCount, SPARE_CHECK_BITS, type BitStyle, type LayReadOptions, type RingLayout } from './layout.js';
export {
  BASE32,
  bigintPayload,
  bitsToDigits,
  bytesPayload,
  bytesToDigits,
  crcBits,
  digitsToBits,
  digitsToBytes,
  numberPayload,
  textPayload,
  type CheckBits,
  type Payload,
  type PayloadOptions,
} from './payload.js';
export { SQUARE_CORNER, SQUARE_CORNER_MAX, squareOutlines, squareReach, type Anchor, type RingAnchor, type RoundedSquare, type SquareAnchor } from './anchor.js';
export { scanRing, type Pixels, type RingScan, type RingScanOptions } from './scan.js';
export {
  BAND_GAP,
  INK_MAX,
  LIGHT_MIN,
  luma,
  plainArt,
  render,
  scanDesign,
  type AnnulusShape,
  type Art,
  type ArtContext,
  type CircleShape,
  type Clip,
  type Design,
  type DotSpec,
  type Drawing,
  type PathShape,
  type RectShape,
  type Shape,
  type ShapeRole,
  type SquareShape,
} from './design.js';
export { circlePath, ellipsePath, squarePath, toSvg } from './svg.js';
export { drawCanvas, type CanvasDrawOptions, type CanvasLike } from './canvas.js';
export { flattenPath, type Polygon } from './path.js';
export { rasterize, type RasterOptions } from './raster.js';
export { EVERYDAY, seeded, shoot, STILL, type ShootOptions, type Shot } from './camera.js';
export { BASE_SIZE, check, checkForm, FAULT_LEVELS, FAULTS, formatCheck, LEVEL_NAMES, type CheckOptions, type CheckReport, type CheckRow, type Fault, type FormCheckOptions } from './check.js';
export {
  encodeForm,
  FORM_KEYS,
  FORM_MAX,
  FORM_PATTERNS,
  formKey,
  formLayout,
  isFormKey,
  readForm,
  type CellRead,
  type FormCell,
  type FormKey,
  type FormLayout,
  type FormName,
} from './forms.js';
export { drawForm, mixLight, type FormDrawOptions } from './form-draw.js';
export { scanForm, type FormScan, type FormScanOptions } from './form-scan.js';
