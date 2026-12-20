# sigilcode-rs

Encode Sigilcode byte payloads into interleaved slot bits.

## Try it

Add a path dependency with `sigilcode-rs = { path = "../sigilcode-rs" }` under `[dependencies]`.

```rust
use sigilcode::Layout;

let layout = Layout { symbol: 4, n: 15, k: 9, words: 1, check: 4 };
let slots = layout.encode(&[1, 2, 3, 4], &[0; 60]).unwrap();
assert_eq!(slots.len(), 60);
```

## Behavior and limits

The package is sigilcode-rs and the Rust library is sigilcode. Supply the mask from your design. Symbols are 4 or 8 bits wide. Each of the words holds k data symbols and n minus k parity symbols. Provide exactly floor((k × words × symbol − check) / 8) bytes. Supported CRC widths are 0, 4, 8, 12, 16, 24 and 32. Mask length must equal words × n × symbol.

The encoder is tested against 42 fixtures from the TypeScript implementation. Regenerate with `node tests/generate.mjs ../sigilcode/dist/index.js > tests/fixtures.txt` after building the sibling TypeScript project. This is a byte encoder only. Rendering, decoding, camera scanning and text payloads remain outside this first version.

## Development

Use current stable Rust. Run `cargo test --locked` and `cargo clippy --locked --all-targets -- -D warnings`. This MIT-licensed project is a local prototype. Registry publication is disabled.
