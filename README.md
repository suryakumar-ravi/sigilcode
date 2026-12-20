# sigilcode

**Scannable codes you design.** sigilcode is the engine under a round, camera-readable code: error correction, a layout of bits, and a scanner that finds the code in a photo and reads it. You decide how the code looks and what it means.

- Plain TypeScript, no dependencies. It runs in browsers, Node, React Native and workers.
- Reads codes seen at a slant, blurred, unevenly lit or on a dark background, and is tested against real phone cameras.
- Fixes damaged reads with Reed-Solomon. Each 15-digit word fixes up to 4 bad digits.

> **Status: 0.1, early.** Only round codes are supported so far: a dark ring with bubbles inside it. The API will change before 1.0.

## How a code is made

```
payload ─► Reed-Solomon ─► layout ─► your art ─► SVG / canvas
pixels  ─► find the ring ─► correct the slant ─► sample the slots ─► Reed-Solomon ─► payload
```

| Part | What you choose |
|---|---|
| **Layout** | Rings of slots (radius and count). Give each ring a slot count that shares no factor with the others: then the pattern alone shows which way is up, and no orientation mark is needed. |
| **Bits** | A big bubble is 1 and a small bubble is 0, at the radii you set. |
| **Error correction** | `k` data digits in each 15-digit word, and how many words. Fewer data digits means more damage can be fixed. |
| **Anchor** | The dark band round the light middle that the scanner looks for. Its inner edge is radius 1, and every other size is measured against it. |
| **Art** | Everything else: colours, decoration, a logo in the middle. Keep the band and the bubbles in clear contrast. |
| **Meaning** | Your `accept(digits)` function turns the digits into a value, or rejects them. |

## Example

```ts
import { digitsOf, hash01, layBits, numberOf, ringSlots, scanRing, circlePath, type RingLayout, type RingAnchor } from 'sigilcode';

// 60 slots on three rings, one RS(15,5) word: 5 data digits = 20 bits.
const layout: RingLayout = {
  rings: [
    { r: 0.45, n: 17 },
    { r: 0.62, n: 19 },
    { r: 0.79, n: 24 },
  ],
  big: 0.06,
  small: 0.026,
  words: 1,
  k: 5,
  mask: Array.from({ length: 60 }, (_, i) => (hash01(500 + i) < 0.5 ? 1 : 0)),
};
const anchor: RingAnchor = { outer: 1.25, clear: 0.3 };

// Draw: one bubble per slot, big for 1 and small for 0 (units of the band's inner radius).
const bits = layBits(layout, digitsOf(0x12345, 5));
const bubbles = ringSlots(layout).map((s, i) => circlePath(s.x, s.y, bits[i] ? layout.big : layout.small)).join('');
// …draw a dark band from radius 1 to anchor.outer, then fill `bubbles`.

// Read: RGBA pixels from a canvas, a camera frame or a decoded image.
const scan = scanRing(pixels, layout, anchor, numberOf, { quick: true });
if (scan.read) console.log(scan.read.value.toString(16), 'fixed', scan.read.err, 'digits');
```

`scan.ring` tells you where a code was seen even when it didn't read, so a scanner screen can show that it has found something.

## Good to know

- **Only your own scanner reads these codes.** Phone cameras and QR apps won't. Ship the scanner in your app or web page.
- **Capacity is small:** tens of bits. Use it for an ID that your server looks up, not a whole URL.
- **Scanning runs in plain JavaScript.** For camera frames, pass `quick: true`; the next frame serves as the retry.

## Roadmap

- More data per code (48 bits and up), and byte or text payloads.
- Treating faint slots as unsure, which roughly doubles how much damage a word can fix.
- A plug-in API for art, and a `check(design)` that reports how often a design reads under simulated tilt, blur, glare and dim light.
- More anchor shapes, starting with a rounded square.

## License

MIT
