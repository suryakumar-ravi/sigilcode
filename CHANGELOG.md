# Changelog

## 1.1.0 (2026-12-20)

Codes made with 1.0 and before encode, draw and read exactly as before.

### Added

- **Code forms.** Nineteen codes with outlines of their own, each holding a number from 0 to 2^40 − 1 with an 8-bit CRC in one Reed-Solomon word over bytes: a sunburst, ripples, a halftone, a hexagon, a shield and a capsule with three tracks of cells, an arch of four half rings, a diamond lattice, a matrix, a honeycomb, a prism, stacked dashes, a tick frame, a spiral, chevrons, and four strips beside a logo (a sound wave, a skyline, flowing lines and Morse rows). Most have two or three patterns. `FORM_PATTERNS` lists them, `formKey` names the cells a form and pattern read with, and `formLayout` gives a key's view, cells and word. Every key's cells and mask are pinned by tests.
- **Encoding and reading cells.** `encodeForm` turns a number into cell values, one or two bits a cell (two-bit cells Gray-coded so a misread length flips one bit), and `readForm` reads them back, fixing bad bytes and trying unsure cells as erasures.
- **Drawing forms.** `drawForm` draws a form as a `Drawing` for `toSvg`, `drawCanvas` and `rasterize`: ink, paper and accent colours, the form's own outline as a backing, paper round it, a logo in its clear middle, and zeros left out, drawn small or drawn light (`mixLight`). Lines and outlined shapes are drawn as filled outlines.
- **Scanning forms.** `scanForm` finds a form in a photo, turned any way, slanted, small or large, and reads it, using its filled logo to find it unless told `logo: false`.
- **Checking forms.** `checkForm` photographs a form under every fault at every level, as `check` does a design, and `formatCheck` prints the report.
- **Drawings with a view.** A `Drawing` can have a `view`, the box SVG, canvas and pixels frame in place of ±extent, its longer side the size asked for.

## 1.0.0 (2026-12-20)

The first stable version. Codes made with 0.1 to 0.4 encode, draw and read exactly as before, and the README's Stability section says what every 1.x keeps the same.

### Changed

- **Misuse throws a `RangeError`** that says what is wrong, where 0.4 drew or read nonsense: pixels whose width, height or data don't fit together; a `size` below one pixel for `rasterize` or `shoot`; an anchor that can't be drawn (an unknown `shape`, a round `outer` of 1 or less, a `clear` outside 0 to 1, a square `corner` outside 0 to 0.6); data digits of the wrong count or out of range for `layBits` or a Reed-Solomon `enc`. A Reed-Solomon `dec` given a digit out of range returns null. A well-formed picture never throws, whatever is in it.

### Added

- **Every runtime.** The package's export map now has a `default` condition, so bundlers and tools that don't ask for `import` find it, and `sigilcode/package.json` can be read. On Node versions that can `require()` an ES module, `require('sigilcode')` works.
- **Square codes pinned.** Tests fix the bits, drawing, pixels and scan of rounded-square codes, as they already did for round ones.
- **Junk never reads.** Tests show that empty, tiny, flat, noisy and patterned pictures, and dark rings and squares with no code inside, don't read as a code.
- **Every export documented,** with a doc comment your editor shows.
- **Continuous integration** typechecks, tests and builds on Node 22 and 24, and installs and uses the packed package on Node 18 and 20.

## 0.4.0 (2026-12-20)

Codes made with 0.1 to 0.3 encode, draw and read exactly as before.

### Added

- **Rounded-square anchors.** A design's anchor can now be `{ shape: 'square', outer, clear, corner }`: a rounded-square band whose inner edge has half-width 1 and a corner radius of `corner` (0 to 0.6, 0.3 unless given) times that. The band is as wide at its corners as along its sides, and the clear middle is a smaller rounded square of the same shape. The layout's rings of slots sit inside it as they do in a round band. Round anchors are unchanged; `shape: 'circle'` may be given or left out. `Anchor` is either; `squareOutlines`, `squareReach`, `SQUARE_CORNER` and `SQUARE_CORNER_MAX` describe a square's outlines.
- **Drawing squares.** `render` draws a square anchor as a new `square` shape (a rounded square, with a `hole` for the band) and clips decoration to rounded squares (a `Clip` with a `corner`). `toSvg`, `drawCanvas` and `rasterize` draw both; the canvas needs no `Path2D` for them. `squarePath` gives a rounded square as SVG path data.
- **Scanning squares.** `scanRing` and `scanDesign` find a square band, fit a line to each of its four sides, and read the slant straight from where the lines cross. Square codes read at the tilts, blur, sizes and light that round codes do. `scan.ring` gives a square's centre and inner half-width.
- **Checking squares.** `check` works for square designs; its `size` is a square band's width from side to side.
- **Square and round codes kept apart.** A square code's bits carry a second, fixed mask over the layout's own, so they don't decode as a round code's with the same layout, and the scanner for a square design accepts only a band with four straight sides.

## 0.3.0 (2026-12-20)

Codes made with 0.1 and 0.2 encode and read exactly as before.

### Added

- **Checking a design.** `check(design, options)` renders a design for sample values (random ones its payload accepts, or `values` you give), photographs each picture with a simulated phone camera, and scans the shots. It tries eight faults (`tilt`, `blur`, `size`, `light`, `contrast`, `noise`, `glare` and `dim`) at four levels each (mild, everyday, hard and harsh) on top of an everyday shot. The report is plain JSON: reads, wrong reads, erasure reads, digits fixed and scan time per fault and level; an overall read rate; and the fault that hurts most. The default run is 99 shots and takes a few seconds in Node. `FAULTS`, `FAULT_LEVELS`, `LEVEL_NAMES` and `BASE_SIZE` give its defaults.
- **`formatCheck(report)`.** A short text table of reads per fault and level, each level's setting in plain units, and a one-line verdict.
- **A simulated phone camera.** `shoot(pixels, shot, { size, seed })` takes a picture of pixels with perspective tilt, spin, scale in the frame, blur, uneven light, washed-out contrast, grain, a glare spot and dim light. The same seed gives the same picture. `EVERYDAY` is an everyday phone shot and `STILL` a shot with no faults. `seeded(seed)` is the random number generator it uses.
- **Pixels without a canvas.** `rasterize(drawing, { size, turn })` draws a rendered design as RGBA pixels. It handles every shape and clip `render` makes, and any path, with smooth edges.
- **`flattenPath(d, tolerance)`.** Turns SVG path data (every command, absolute and relative, arcs included) into polygons.

## 0.2.0 (2026-12-20)

Codes made with 0.1 encode and read exactly as before.

### Added

- **Erasures.** `reedSolomon(k).dec(word, maxErr, erasures)` fixes `e` errors and `f` known-bad digits whenever 2e + f ≤ n − k. `layRead` takes how sure each slot is and retries a failing word with its unsure digits as erasures, leaving at least `SPARE_CHECK_BITS` (20) bits of checks unused. When nothing reads plainly, `scanRing` tries erasures at the likeliest slants; reads that needed them say how many digits were `erased`. Turn it off with `erasures: false`.
- **Reed-Solomon over bytes.** `reedSolomon(k, { n, symbol: 8 })` gives RS(n, k) over GF(256) for any n up to 255. Four-bit codes can be shortened with `n` too.
- **Bigger layouts.** A layout's `symbol` (4 or 8) and `n` (digits a word) set its words; both default to 0.1's four-bit, 15-digit words. `dataBits` says how many bits a layout carries; `layoutCode` gives its code and checks that its rings hold the words exactly.
- **Payloads.** `numberPayload`, `bigintPayload`, `bytesPayload` and `textPayload` (any alphabet, any length up to the most that fits, with `BASE32` built in) turn values into data digits and back, with an optional 4- to 32-bit CRC. Their `accept` goes straight to the scanner. `digitsToBits`, `bitsToDigits`, `bytesToDigits`, `digitsToBytes` and `crcBits` are there for formats of your own.
- **Tone bit style.** `style: 'tone'`: same-size dots, a dark dot for 1 and a light dot or none for 0. Each style has its own threshold (`BIT_THRESHOLD`); the size style's is unchanged.
- **Designs and art.** A `Design` is a layout, an anchor, art and a payload. `render(design, value)` gives a list of plain shapes (rect, circle, annulus, path), each with a role, that `toSvg` turns into an SVG document and `drawCanvas` draws onto a 2D canvas. `Art` sets ink, paper and light-dot colours (checked for contrast), decoration outside the band or in the clear middle (clipped there), and the dots' shape (kept to each dot's colour and circle). `plainArt` is black on white. `scanDesign` reads a design back.

### Changed

- `ReedSolomon` objects now say their `n`, `k` and `symbol`, and `dec` takes erasures.
- `layBits` and `layRead` throw a `RangeError` when a layout's rings don't hold its words exactly.
- `layRead` takes options as a fourth argument.

## 0.1.0

- First release: Reed-Solomon RS(15, k) over GF(16), ring layouts with interleaved words and a mask, a scanner that finds a ring code in pixels at a slant and reads it, and SVG path pieces.
