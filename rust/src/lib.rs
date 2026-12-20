//! Sigilcode byte payloads, checks and masked slot encoding.
#[derive(Clone, Copy, Debug)]
pub struct Layout {
    pub symbol: usize,
    pub n: usize,
    pub k: usize,
    pub words: usize,
    pub check: usize,
}
fn multiply(mut a: u16, mut b: u16, bits: usize) -> u16 {
    let mut c = 0;
    while b > 0 {
        if b & 1 != 0 {
            c ^= a
        }
        b >>= 1;
        a <<= 1;
        if a >= 1 << bits {
            a ^= if bits == 4 { 0x13 } else { 0x11d }
        }
    }
    c
}
fn bits(byte: u8, width: usize) -> impl Iterator<Item = u8> {
    (0..width).rev().map(move |i| (byte >> i) & 1)
}
impl Layout {
    /// Return one bit per slot, in ring order. The caller supplies the design's mask.
    pub fn encode(self, bytes: &[u8], mask: &[u8]) -> Result<Vec<u8>, &'static str> {
        let Self {
            symbol,
            n,
            k,
            words,
            check,
        } = self;
        if !matches!(symbol, 4 | 8) || k == 0 || k >= n || n >= 1 << symbol || words == 0 {
            return Err("invalid word parameters");
        }
        if !mask.len().is_multiple_of(n * symbol)
            || mask.len() / (n * symbol) != words
            || mask.iter().any(|&v| v > 1)
        {
            return Err("invalid mask");
        }
        let poly: u64 = match check {
            0 => 0,
            4 => 3,
            8 => 7,
            12 => 0x80f,
            16 => 0x1021,
            24 => 0x864cfb,
            32 => 0x04c11db7,
            _ => return Err("unsupported CRC"),
        };
        let size = (k * words * symbol)
            .checked_sub(check)
            .ok_or("insufficient capacity")?;
        if bytes.is_empty() || bytes.len() != size / 8 {
            return Err("wrong payload length");
        }
        let mut data: Vec<_> = bytes.iter().flat_map(|&v| bits(v, 8)).collect();
        data.resize(size, 0);
        if check > 0 {
            let all = (1u64 << check) - 1;
            let mut c = all;
            for &bit in &data {
                let feedback = (c >> (check - 1)) ^ bit as u64;
                c = (c << 1) & all;
                if feedback == 1 {
                    c ^= poly
                }
            }
            data.extend((0..check).rev().map(|i| ((c >> i) & 1) as u8));
        }
        let mut generator = vec![1u16];
        let mut alpha = 1;
        for _ in k..n {
            generator.push(0);
            for j in (1..generator.len()).rev() {
                generator[j] ^= multiply(generator[j - 1], alpha, symbol);
            }
            alpha = multiply(alpha, 2, symbol);
        }
        let mut out = mask.to_vec();
        for (w, chunk) in data.chunks_exact(k * symbol).enumerate() {
            let digits: Vec<u16> = chunk
                .chunks_exact(symbol)
                .map(|x| x.iter().fold(0, |a, &b| a * 2 + b as u16))
                .collect();
            let mut code = digits.clone();
            code.resize(n, 0);
            for i in 0..k {
                let c = code[i];
                for j in 1..generator.len() {
                    code[i + j] ^= multiply(generator[j], c, symbol)
                }
            }
            code[..k].copy_from_slice(&digits);
            for (i, d) in code.into_iter().enumerate() {
                for (j, b) in bits(d as u8, symbol).enumerate() {
                    out[(i * words + w) * symbol + j] ^= b;
                }
            }
        }
        Ok(out)
    }
}
#[test]
fn invalid_masks() {
    let l = Layout {
        symbol: 4,
        n: 15,
        k: 9,
        words: 1,
        check: 4,
    };
    assert!(l.encode(&[0; 4], &[2; 60]).is_err());
    assert!(l.encode(&[], &[0; 60]).is_err());
}
