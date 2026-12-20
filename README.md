<p align="center"><a href="https://sigilcode.pages.dev"><img src="https://sigilcode.pages.dev/img/logo.svg" width="96" height="96" alt="sigilcode logo"></a></p>

# sigilcode

**[Website and studio](https://sigilcode.pages.dev)**: design a code, photograph it with the simulated camera and check it, all in your browser. **[npm](https://www.npmjs.com/package/sigilcode)** · **[GitHub](https://github.com/suryakumar-ravi/sigilcode)**

**Scannable codes you design.** sigilcode is the engine under a camera-readable code with a round or rounded-square frame: error correction, a layout of bits, payloads, rendering and a scanner that finds the code in a photo and reads it. You decide how the code looks and what it carries.

- Plain TypeScript, no dependencies. It runs in browsers, Node, React Native and workers.
- Reads codes seen at a slant, blurred, unevenly lit or on a dark background, and is tested against real phone cameras.
- Fixes damaged reads with Reed-Solomon over four-bit digits or bytes. Slots the scanner isn't sure of are treated as erasures, which lets a word fix more damage.
- Nineteen [code forms](#code-forms) besides: a sunburst, ripples, a halftone, a hexagon, a shield, an arch, a matrix, a honeycomb, a prism, a spiral, strips beside a logo and more.
- Checks a design before you print it: `check` photographs it with a simulated phone camera under tilt, blur, glare, dim light and more, and reports how often it reads.

> **Status: 1.1, stable.** A code is a dark band, round or a rounded square, with dots inside it, or one of the [code forms](#code-forms). Codes made with any earlier version still encode, draw and read exactly as before, and [Stability](#stability) says what every 1.x keeps the same.

### Rust encoder

The [Rust implementation](https://github.com/suryakumar-ravi/sigilcode/tree/main/rust) encodes fixed-length byte payloads into masked, interleaved slot bits. Its output is checked against this TypeScript implementation. Use TypeScript for rendering, camera scanning and decoding.

### Use it when

- You want a code that people scan with a phone camera, and you want it to look like part of your own design: your colours, your logo in the middle, your dot shapes, a round or square frame.
- The code carries a short ID (tens of bits, a few bytes or a short word) that your app or server looks up.
- You scan it in your own app or web page: the scanner is plain TypeScript and runs in browsers, Node, React Native and workers.
- You want to know before printing how well a design reads: `check` photographs it under tilt, blur, glare and dim light and reports the read rate.

It saves you writing error correction, a bit layout, rendering, a slant-tolerant scanner and a camera test bench yourself: `npm i sigilcode`.

## How a code is made

```
value ─► payload ─► Reed-Solomon ─► layout ─► render(art) ─► SVG / canvas
pixels ─► find the ring ─► correct the slant ─► sample the slots ─► Reed-Solomon ─► payload ─► value
```

| Part | What you choose |
|---|---|
| **Layout** | Rings of slots (radius and count). Give each ring a slot count that shares no factor with the others: then the pattern alone shows which way is up, and no orientation mark is needed. |
| **Error correction** | Digits of 4 bits (`symbol: 4`, the default) or 8 bits (`symbol: 8`), `n` digits a word, `k` of them data, and how many words. Fewer data digits means more damage can be fixed. |
| **Bit style** | `size`: a big dot is 1 and a small dot 0. `tone`: every dot is the same size; a dark dot is 1, and a light dot or no dot is 0. |
| **Anchor** | The dark band round the light middle that the scanner looks for: round or a rounded square. Its inner edge is radius (or half-width) 1, and every other size is measured against it. |
| **Payload** | What the digits mean: a number, a bigint, bytes or text, with an optional CRC check. |
| **Art** | Ink and paper colours, decoration outside the band or in the clear middle (a face, a logo), and the dots' shape. |

## Quick start

```ts
import { hash01, numberPayload, render, scanDesign, toSvg, type Design, type RingLayout } from 'sigilcode';

// 128 slots on four rings, one RS(16,6) word of bytes: 48 data bits.
const layout: RingLayout = {
  rings: [
    { r: 0.4, n: 23 },
    { r: 0.54, n: 29 },
    { r: 0.68, n: 35 },
    { r: 0.82, n: 41 },
  ],
  big: 0.045,
  small: 0.02,
  words: 1,
  symbol: 8,
  n: 16,
  k: 6,
  mask: Array.from({ length: 128 }, (_, i) => (hash01(3100 + i) < 0.5 ? 1 : 0)),
};

const design: Design<number> = {
  layout,
  anchor: { outer: 1.25, clear: 0.3 },
  payload: numberPayload(layout, { check: 8 }), // 40 bits of value, 8 of CRC
};

// Draw: an SVG document, 240 px square.
const svg = toSvg(render(design, 123456789), { size: 240 });

// Read: RGBA pixels from a canvas, a camera frame or a decoded image.
const scan = scanDesign(pixels, design, { quick: true });
if (scan.read) console.log(scan.read.value, 'fixed', scan.read.err, 'digits');
```

`scan.ring` tells you where a code was seen (its centre, and its inner radius or half-width in pixels) even when it didn't read, so a scanner screen can show that it has found something.

## Layouts

A `RingLayout` has rings of slots, two dot radii, and its Reed-Solomon words. Its rings must hold exactly `n × words × symbol` slots. Each digit takes `symbol` slots in a row, ring by ring; with more than one word, digits are dealt to the words in turn, so a smudge spoils one digit of several words rather than many of one. The `mask` (one 0 or 1 per slot) is XORed over the bits so no code looks too regular.

| Field | Meaning |
|---|---|
| `rings` | `{ r, n }`: a ring's radius and its slot count. |
| `big`, `small` | Dot radii: a 1 and a 0 in the size style; in the tone style every dot is `big`. |
| `style` | `'size'` (the default) or `'tone'`. |
| `symbol` | Bits a digit: 4 (the default) or 8. |
| `n` | Digits a word: 15 unless given. At most 15 for 4-bit digits, 255 for bytes. |
| `k` | Data digits a word. |
| `words` | Words in the code. |
| `mask` | One bit per slot. |

`dataBits(layout)` says how much a layout carries; `layoutCode(layout)` gives its Reed-Solomon code and checks the rings hold the words.

Two examples:

```ts
// 60 slots, one RS(15,5) word of four-bit digits: 20 data bits, fixing up to 5 bad digits.
const small: RingLayout = {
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

// The 48-bit layout above with same-size dots: dark for 1, nothing for 0.
const toned: RingLayout = { ...layout, style: 'tone' };
```

## Anchors

The anchor is the dark band the scanner finds first. Pick its shape to suit the design; the layout, the payload and the art work the same with either.

| Anchor | Fields |
|---|---|
| Round (`RingAnchor`) | `{ outer, clear }`: the band's outer radius and the clear middle's radius, in units of its inner radius. `shape: 'circle'` may be given, or left out. |
| Rounded square (`SquareAnchor`) | `{ shape: 'square', outer, clear, corner }`: the band's outer half-width and the clear middle's half-width, in units of its inner half-width, and the inner edge's corner radius as a share of that half-width, from 0 (sharp) to 0.6; 0.3 unless given. |

```ts
const round: Design<number> = { ...design, anchor: { outer: 1.25, clear: 0.3 } };
const square: Design<number> = { ...design, anchor: { shape: 'square', outer: 1.25, clear: 0.25, corner: 0.3 } };
```

A square band is as wide at its corners as along its sides: the outer edge's corner radius is `corner + outer - 1`. The clear middle is a smaller rounded square of the same shape (`squareOutlines(anchor)` gives all three outlines), so keep `clear` small enough that its corners stay inside the innermost ring of dots: `squareReach(outline)` says how far a rounded square reaches from the centre. The slots sit on the same rings as in a round code; the square's corners hold none.

How to pick:

- **Round** reads a little better in strong glare, and its rings follow the band.
- **Rounded square** fits square layouts such as cards, labels and app icons, and the scanner reads its slant straight from the four sides, so it holds up well to blur. Any corner from sharp (`corner: 0`) to 0.6 reads.

The two never read as each other. A square code's bits carry a second, fixed mask, and the scanner for a square design only accepts a band with four straight sides. As with any short code, give the payload a check (`check: 8` or more), so that a code from another design is caught rather than read as yours.

The quick start's design with a square anchor (`{ shape: 'square', outer: 1.25, clear: 0.25 }`) checks like this:

```
99 shots in a 400 px frame, quick scan, 6.8 ms each; 0 wrong reads.
          mild  everyday  hard  harsh  settings
baseline  3/3
tilt      3/3   3/3       3/3   3/3    14° 26° 34° 43°
blur      3/3   3/3       3/3   2/3    1.5px 2.2px 3.2px 4.2px
size      3/3   3/3       3/3   3/3    50% 38% 27% 19%
light     3/3   3/3       3/3   3/3    ±30% ±50% ±70% ±90%
contrast  3/3   3/3       3/3   1/3    60% 45% 30% 20%
noise     3/3   3/3       3/3   3/3    12 24 40 60
glare     3/3   3/3       1/3   0/3    40% 60% 80% 95%
dim       3/3   3/3       3/3   3/3    40% 60% 75% 90%
Reads well: 100% at mild and everyday levels, 92% overall; hurt most by glare (58% read).
```

For a square design, `check`'s `size` is the band's width from side to side, so a square turned in the frame reaches further than its size.

## Payloads

A payload turns a value into a layout's data digits (`encode`) and back (`accept`, which returns null for digits that aren't a real value). `accept` is what the scanner takes. Each payload fills the layout's data bits, and `check` keeps the last 4, 8, 12, 16, 24 or 32 of them for a CRC of the rest, so a read that slipped past Reed-Solomon by mistake is still turned away.

```ts
import { BASE32, bigintPayload, bytesPayload, numberPayload, textPayload } from 'sigilcode';

// Whole numbers: up to 53 bits as numbers, any size as bigints.
const id = numberPayload(layout, { check: 8 }); // id.bits === 40
id.encode(123456789); // the layout's data digits
const big = bigintPayload(layout); // 0n to 2n ** 48n - 1n

// Bytes: as many whole bytes as the value's bits hold.
const raw = bytesPayload(layout, { check: 8 }); // raw.length === 5
raw.encode(Uint8Array.from([1, 2, 3, 4, 5]));

// Text in any alphabet, at any length up to the most that fits; no padding.
const word = textPayload(layout, BASE32, { check: 8 }); // word.maxLength === 7
word.encode('HELLO');
const pin = textPayload(small, '0123456789'); // pin.maxLength === 5
```

For your own formats, `digitsToBits`, `bitsToDigits`, `bytesToDigits`, `digitsToBytes` and `crcBits` are there too, and any `(digits) => value | null` function works as `accept`.

## Bit styles

```ts
// Size: big dots for 1, small for 0. Every slot shows a dot.
const sized: Design<number> = { layout, anchor: { outer: 1.25, clear: 0.3 }, payload: id };

// Tone: dark dots for 1; 0s are left out, or drawn light with art.light.
const tone: Design<string> = {
  layout: toned,
  anchor: { outer: 1.25, clear: 0.3 },
  payload: textPayload(toned, BASE32, { check: 8 }),
  art: { light: '#d8d8d8' },
};
```

The scanner judges each slot by how much of a small patch round its centre is dark: over 42% is a 1 in the size style and over 25% in the tone style (blur shrinks dark dots). Both styles read at any turn, at a slant, blurred and noisy.

## Art

`render(design, value)` returns a `Drawing`: shapes in units of the band's inner radius (or half-width), centred on 0,0. Each shape is a `rect`, `circle`, `annulus`, `square` (a rounded square, with a rounded-square `hole` for a square band) or SVG `path`, with a fill, a `role` (`paper`, `band`, `clear`, `dot` or `decoration`) and sometimes a `clip`: a circle, or a rounded square when it has a `corner`. `squarePath(cx, cy, h, c)` gives a rounded square as SVG path data. Dots carry their slot and bit. `toSvg(drawing)` makes an SVG document; `drawCanvas(ctx, drawing, { size })` draws onto a 2D canvas (path shapes need `Path2D` or a `makePath` option). Your own renderer can draw the same list.

```ts
import { drawCanvas, render, toSvg, type Art } from 'sigilcode';

const art: Art = {
  paper: '#fdf6e3',
  ink: '#1b1f3a',
  margin: 0.45,
  // Outside the band: clipped there, past a thin line of paper.
  outside: () => [{ kind: 'path', d: 'M0 -1.65L0.08 -1.45L-0.08 -1.45Z', fill: '#7a1f1f', role: 'decoration' }],
  // In the clear middle: clipped to it.
  middle: () => [{ kind: 'circle', x: 0, y: 0, r: 0.3, fill: '#e0a030', role: 'decoration' }],
  // Square dots, drawn in the dot's colour and kept within its circle.
  dot: (s) => [{ kind: 'path', d: `M${s.x - s.r} ${s.y - s.r}h${2 * s.r}v${2 * s.r}h${-2 * s.r}Z`, fill: s.fill, role: 'dot' }],
};

const drawing = render({ ...design, art }, 123456789);
const svg = toSvg(drawing, { size: 320, title: 'My code' });
drawCanvas(canvas.getContext('2d')!, drawing, { size: 320 });
```

The art can't spoil a read: the band, the clear middle and the dots are always ink on paper; decoration is clipped to outside the band or inside the middle; and custom dots keep the dot's colour and circle. Colours are hex (`#rgb` or `#rrggbb`) so `render` can check them: ink must be at most 55% as bright as the paper, and a tone code's light dots at least 75%. Without art, a code is plain black on white.

## Reading

`scanDesign(pixels, design, options)` is `scanRing(pixels, layout, anchor, payload.accept, options)`, for either anchor:

| Option | Meaning |
|---|---|
| `quick` | For camera frames: try only the likeliest few rings and slants. The next frame is the retry. |
| `maxErr` | Bad digits each word may fix that it has to find itself; 3 unless given. More fixes more damage but lets more wrong reads through, so pair it with a check. |
| `erasures` | On unless false. When nothing reads plainly, digits whose slots sampled close to the threshold are marked unsure and decoded as erasures, at the likeliest slants only. |

A read is `{ value, err }`, where `err` counts the digits fixed, plus `erased` when erasures were needed. Erasure reads always leave at least 20 bits of checks unused, and a plain read is always preferred, so every code that read plainly reads the same.

Lower down, `reedSolomon(k, { n, symbol })` gives the RS(n, k) code, whose `dec(word, maxErr, erasures)` fixes `e` errors and `f` erasures whenever 2e + f ≤ n − k; `layBits` and `layRead` move between data digits and slot bits.

## Checking a design

Before you print a design, `check` tells you how often it reads. It renders the design for a few values, photographs each picture with a simulated phone camera under a range of faults, scans every shot and counts the reads.

```ts
import { check, formatCheck } from 'sigilcode';

const report = check(design); // 99 shots: a few seconds in Node
console.log(formatCheck(report));
if (report.wrong) throw new Error('this design misreads');
```

For the quick start's design, plain black on white, it prints:

```
99 shots in a 400 px frame, quick scan, 11.6 ms each; 0 wrong reads.
          mild  everyday  hard  harsh  settings
baseline  3/3
tilt      3/3   3/3       3/3   3/3    14° 26° 34° 43°
blur      3/3   3/3       3/3   0/3    1.5px 2.2px 3.2px 4.2px
size      3/3   3/3       3/3   3/3    50% 38% 27% 19%
light     3/3   3/3       3/3   3/3    ±30% ±50% ±70% ±90%
contrast  3/3   3/3       3/3   3/3    60% 45% 30% 20%
noise     3/3   3/3       3/3   3/3    12 24 40 60
glare     3/3   3/3       3/3   0/3    40% 60% 80% 95%
dim       3/3   3/3       3/3   3/3    40% 60% 75% 90%
Reads well: 100% at mild and everyday levels, 94% overall; hurt most by glare (75% read).
```

The same layout with smaller dots (`big: 0.03, small: 0.016`), in grey-brown ink on cream paper (`ink: '#7a7068', paper: '#e8e0d0'`), reads far less often:

```
          mild  everyday  hard  harsh  settings
baseline  3/3
tilt      3/3   3/3       3/3   1/3    14° 26° 34° 43°
blur      3/3   0/3       0/3   0/3    1.5px 2.2px 3.2px 4.2px
size      0/3   0/3       0/3   0/3    50% 38% 27% 19%
light     3/3   3/3       3/3   3/3    ±30% ±50% ±70% ±90%
contrast  3/3   0/3       0/3   0/3    60% 45% 30% 20%
noise     3/3   3/3       3/3   3/3    12 24 40 60
glare     0/3   0/3       0/3   0/3    40% 60% 80% 95%
dim       3/3   0/3       0/3   0/3    40% 60% 75% 90%
Reads poorly: 59% at mild and everyday levels, 46% overall; hurt most by size (0% read).
```

Each cell is reads out of shots. A `!` after a cell marks a wrong read: a value other than the one drawn. A wrong read should never happen. If one does, the design needs a payload check (`check: 8` or more) or more check digits.

### Faults

Every shot starts from an everyday picture (`EVERYDAY`): the band 70% of the way across a 400 px frame, 1 px of blur, one side 20% brighter than the other, 80% contrast, a little grain, and the code turned at random. Each fault replaces one of those settings, at four levels.

| Fault | What happens | Setting |
|---|---|---|
| `tilt` | The phone leans off square: the code is foreshortened, and its far side is smaller. | Angle off square |
| `blur` | Out of focus or shaken. | Blur's radius (sigma) in frame pixels |
| `size` | The code is far away, small in the frame. | The band's width as a share of the frame's |
| `light` | Light falls unevenly: one side brighter, the other darker. | How much brighter or darker the edges are |
| `contrast` | Washed out: ink and paper drift towards grey. | Contrast left |
| `noise` | Sensor grain. | Grain strength in grey levels (of 255) |
| `glare` | A bright, soft spot of light over part of the code. | How close to white its centre gets |
| `dim` | Too little light: a darker picture, with more grain and the shake of a longer exposure. | Light lost |

The levels are `mild` (a good photo), `everyday` (what a phone held in a hand usually gets), `hard` (careless, or poor light) and `harsh` (past what most people would try). A design ready to print reads every mild and everyday shot. The verdict line gives that rate, the overall rate and the fault that hurts most: the lowest read rate, with ties going to the fault that starts failing at a milder level.

### Options and the report

| Option | Meaning |
|---|---|
| `values` | Values to draw. Without them, `samples` (2) random values that the payload accepts. |
| `shots` | Shots per fault and level, 3 unless given. Each shot has its own random spin, slant direction and grain. |
| `faults`, `levels` | The faults to try, and levels in place of `FAULT_LEVELS`, mildest first. |
| `baseline`, `size` | Changes to the everyday shot, and the band's width across the frame (0.7). |
| `frame` | The frame's width in pixels, 400 unless given. |
| `quick` | `true` (the default) scans as a camera frame is scanned. `false` runs the full search, about 20 times slower. |
| `seed` | The same seed gives the same shots, and so the same report apart from timings. |

The report is plain JSON. `base` and each of `rows` give a fault, a level, its setting (`value`), `shots`, `reads`, `wrong`, `erased` (reads that needed erasures), `err` (digits fixed per read) and `ms` (time per scan). The totals are `shots`, `reads`, `wrong`, `rate` and `ms`. `worst` is the fault that hurts most, and `ranked` lists every fault's read rate, worst first.

### The camera on its own

`rasterize(drawing, { size })` draws a rendered design as RGBA pixels with no canvas. It handles every shape and clip, and full SVG path data. `shoot(pixels, shot, { size, seed })` photographs those pixels. `shot` sets `size` (the picture's share of the frame), `tilt`, `turn` (the direction of the tilt), `spin`, `blur`, `light`, `contrast`, `noise`, `glare` and `dim`. Faults left out are off; `STILL` is a picture with no faults. Use the two to test scanning in your own way:

```ts
import { EVERYDAY, rasterize, render, scanDesign, shoot } from 'sigilcode';

const picture = rasterize(render(design, 123456789), { size: 600 });
const photo = shoot(picture, { ...EVERYDAY, tilt: 0.4, glare: 0.5 }, { size: 400, seed: 7 });
console.log(scanDesign(photo, design, { quick: true }).read);
```

The camera is a model. It was tuned until its pictures read about as well as real phone photos do. It doesn't model depth of field, motion in one direction, colour casts or moiré, so test a printed code with a real phone before you print many.

## Code forms

Besides round and square bands, sigilcode draws and reads **code forms**: codes with an outline of their own and a fixed list of cells. Every form holds a whole number from 0 to 2^40 − 1 with an 8-bit CRC, in one Reed-Solomon word over bytes with 4 to 11 repair bytes.

| Form | Patterns | What it looks like |
|---|---|---|
| `sunburst` | `rays`, `beads`, `petals` | Rays round the logo in four lengths; the top ray is always full length |
| `ripple` | `wave`, `zigzag` | Four wavy rings; each stretch bends out or in, and gaps mark the top |
| `halftone` | `dots`, `squares`, `diamonds` | A round halftone: every cell has a mark, big or small |
| `hex`, `shield`, `pill` | `orbit`, `facet`, `dot` | Three tracks of cells round a hexagon, a crest or a capsule |
| `arch` | `orbit`, `facet`, `dot` | Four half rings on a baseline |
| `diamond` | `diamonds`, `dots` | A lattice turned on its point, with solid corners |
| `matrix` | `bars`, `dots`, `squares` | A square grid with an L in one corner |
| `honey` | `hexes`, `dots` | Hexagon cells round a hexagon, with a three-cell finder |
| `prism` | `triangles`, `dots` | A triangle of triangles from a solid tip |
| `contour` | `dashes`, `dots` | Stacked dashed lines with a bar down the left |
| `ticks` | `lines`, `beads` | Ticks of three lengths round a logo tile, framed by corner marks |
| `spiral` | `line`, `dots` | One square spiral, read from the inside out |
| `chevron` | `zigzag`, `dots` | Zigzag rows from a solid square |
| `wave`, `skyline`, `flow`, `morse` | see `FORM_PATTERNS` | Strips beside the logo: a sound wave, towers and their reflection, flowing lines, Morse rows |

A form and pattern give a **key**, the cells and mask a code is read with. For `hex`, `shield`, `arch`, `pill`, `sunburst` and `ripple` the pattern is part of the key, because their cells differ; for the others the pattern only changes the drawing, and every pattern of a form reads with the same key.

```ts
import { checkForm, drawForm, encodeForm, EVERYDAY, formatCheck, formKey, rasterize, scanForm, shoot, toSvg, type Shape } from 'sigilcode';

const key = formKey('honey'); // its first pattern, 'hexes'
const cells = encodeForm(key, 123456789);
// A filled disc where the form keeps its middle clear: put your logo on top of it.
const logo = (at: { x: number; y: number; scale: number }): Shape[] => [
  { kind: 'circle', x: at.x, y: at.y, r: 16 * at.scale, fill: '#0e1726', role: 'decoration' },
];
const svg = toSvg(drawForm(key, cells, { ink: '#0e1726', paper: '#c9f0ff', frame: true, logo }), { size: 300 });

// Read it from a photo (here, the simulated camera's):
const picture = rasterize(drawForm(key, cells, { ink: '#0e1726', paper: '#c9f0ff', margin: 0.12, logo }), { size: 600 });
const scan = scanForm(shoot(picture, { ...EVERYDAY, size: 0.7 }), key);
scan.read?.value; // 123456789

console.log(formatCheck(checkForm(key, { shots: 2, draw: { logo } })));
```

- `drawForm` returns a `Drawing`, so `toSvg`, `drawCanvas` and `rasterize` draw it. A drawing can have a `view`, the box it is framed in: strips are twice as wide as they are tall. `margin` adds paper round the form.
- Zeros: dot patterns leave a 0 out by default. `bits: 'size'` draws it small, and `zero: 'light'` draws it full size in a light colour (`mixLight` picks one from the ink and paper).
- `scanForm` finds the form turned any way, slanted, small or large in the frame, and returns the value, the bytes it fixed and where the form's corners landed. A filled logo in the clear middle helps it find the code, so it expects one; pass `logo: false` for a code with an empty middle. Expect 30 to 100 ms a scan.
- `checkForm` photographs a form under the same faults as `check`, and `formatCheck` prints its report. With a logo, most forms read 75% to 90% of the 66 shots that `shots: 2` takes (round codes read about 94%); `morse` reads about 60%.
- `encodeForm` and `readForm` turn a number into cell values (0 or 1, and 0 to 3 for the two-bit cells of `sunburst`, `ticks`, `wave` and `skyline`) and back. `formLayout` gives a key's view, cells and word.

## Limits

- **Only your own scanner reads these codes.** Ship the scanner in your app or web page.
- **Capacity is small:** tens of bits, a few bytes or a short word. Use it for an ID that your server looks up. The 128-slot layout above carries 48 bits; more slots need more rings or smaller dots, and every dot must still be a few pixels across in the picture.
- **Dark on light only.** The anchor is a dark band round a light middle, so ink must be darker than the paper.
- **Scanning runs in plain JavaScript.** A camera frame with `quick: true` takes tens of milliseconds. A full search of a photo that holds no readable code can take a few hundred.
- **Two anchor shapes:** round and rounded square. The dots sit on rings inside either. [Code forms](#code-forms) have outlines of their own but always hold 40 bits.

## API at a glance

| Area | Exports |
|---|---|
| Designs | `render`, `scanDesign`, `Design`, `Art`, `ArtContext`, `DotSpec`, `plainArt`, `Drawing`, `Shape` (`RectShape`, `CircleShape`, `AnnulusShape`, `SquareShape`, `PathShape`), `ShapeRole`, `Clip`, `BAND_GAP`, `luma`, `INK_MAX`, `LIGHT_MIN` |
| Anchors | `Anchor`, `RingAnchor`, `SquareAnchor`, `squareOutlines`, `squareReach`, `RoundedSquare`, `SQUARE_CORNER`, `SQUARE_CORNER_MAX` |
| Layouts | `RingLayout`, `BitStyle`, `BIT_THRESHOLD`, `ringSlots`, `slotCount`, `dataDigits`, `dataBits`, `layoutCode`, `layBits`, `layRead`, `LayReadOptions`, `SPARE_CHECK_BITS`, `hash01`, `digitsOf`, `numberOf` |
| Payloads | `numberPayload`, `bigintPayload`, `bytesPayload`, `textPayload`, `BASE32`, `Payload`, `PayloadOptions`, `CheckBits`, `crcBits`, `digitsToBits`, `bitsToDigits`, `bytesToDigits`, `digitsToBytes` |
| Error correction | `reedSolomon`, `ReedSolomon`, `RS_N`, `SymbolBits` |
| Reading | `scanRing`, `RingScan`, `RingScanOptions`, `Pixels` |
| Drawing | `toSvg`, `circlePath`, `ellipsePath`, `squarePath`, `drawCanvas`, `CanvasLike`, `CanvasDrawOptions`, `rasterize`, `RasterOptions`, `flattenPath`, `Polygon` |
| Code forms | `FORM_PATTERNS`, `FORM_KEYS`, `FORM_MAX`, `formKey`, `isFormKey`, `formLayout`, `encodeForm`, `readForm`, `drawForm`, `mixLight`, `scanForm`, `checkForm`, `FormName`, `FormKey`, `FormLayout`, `FormCell`, `CellRead`, `FormDrawOptions`, `FormScan`, `FormScanOptions`, `FormCheckOptions` |
| Camera and checks | `shoot`, `Shot`, `ShootOptions`, `EVERYDAY`, `STILL`, `seeded`, `check`, `formatCheck`, `CheckOptions`, `CheckReport`, `CheckRow`, `Fault`, `FAULTS`, `FAULT_LEVELS`, `LEVEL_NAMES`, `BASE_SIZE` |

Every export has a doc comment, so your editor shows what each one does.

## Stability

From 1.0, sigilcode follows semantic versioning, and the code itself is the strictest part of it:

- **A code made with any 1.x reads with every later 1.x.** That holds for code forms from 1.1: every key's cells and mask are pinned. The bits a layout and payload give a value, where the band, the clear middle and the slots are drawn, and how a scan reads a code are pinned by tests. Codes made with 0.1 to 0.4 keep encoding, drawing and reading the same way too. A later version may read more of the shots an earlier one missed, but never reads a code as a different value.
- **The API follows semver.** Names, options and the shapes of results change only in a new major version. New options, shapes and anchors can come in minor versions.
- **May change in a minor version:** `check`'s camera model and its default levels, as they are tuned against real phones, so a report's numbers can shift; scan times; and how SVG text is formatted (what it draws stays the same).
- **Misuse fails loudly.** A malformed picture, a size below one pixel, an anchor that can't be drawn, or data digits that don't fit the layout throw a `RangeError` that says what is wrong. A well-formed picture never throws, whatever is in it: it just doesn't read.

It is plain ES modules with no dependencies. It runs in Node 18 and later, current browsers, React Native and web workers, and bundlers find it through the package's export map.

## Roadmap

- More anchor shapes.

## License

MIT
