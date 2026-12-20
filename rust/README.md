# sigilcode-rs

Encode Sigilcode byte payloads into interleaved slot bits.

## Try it

Add a path dependency with `sigilcode-rs = { path = "../sigilcode/rust" }` under `[dependencies]`.

```rust
use sigilcode::Layout;

let layout = Layout { symbol: 4, n: 15, k: 9, words: 1, check: 4 };
let slots = layout.encode(&[1, 2, 3, 4], &[0; 60]).unwrap();
assert_eq!(slots.len(), 60);
```

## Behavior and limits

The package is sigilcode-rs and the Rust library is sigilcode. Supply the mask from your design. Symbols are 4 or 8 bits wide. Each of the words holds k data symbols and n minus k parity symbols. Provide exactly floor((k × words × symbol − check) / 8) bytes. Supported CRC widths are 0, 4, 8, 12, 16, 24 and 32. Mask length must equal words × n × symbol.

The encoder is tested against 42 fixtures from the TypeScript implementation. From the repository root, run `npm ci`, `npm run build` and `node rust/tests/generate.mjs | diff -u rust/tests/fixtures.txt -` to check compatibility. This is a byte encoder only. Rendering, decoding, camera scanning and text payloads remain outside this first version.

## Development

Run these commands from the rust directory using stable Rust. Run `cargo test --locked` and `cargo clippy --locked --all-targets -- -D warnings`. The Rust encoder is experimental and MIT-licensed. Registry publication is disabled.
