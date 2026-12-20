use sigilcode::Layout;
#[test]
fn typescript_vectors() {
    let cases = include_str!("fixtures.txt");
    assert_eq!(cases.lines().count(), 42);
    for line in cases.lines() {
        let a: Vec<_> = line.split_whitespace().collect();
        let num = |i: usize| a[i].parse::<usize>().unwrap();
        let l = Layout {
            symbol: num(0),
            n: num(1),
            k: num(2),
            words: num(3),
            check: num(4),
        };
        let bytes: Vec<_> = (0..a[5].len())
            .step_by(2)
            .map(|i| u8::from_str_radix(&a[5][i..i + 2], 16).unwrap())
            .collect();
        let binary = |s: &str| s.bytes().map(|b| b - b'0').collect::<Vec<_>>();
        assert_eq!(l.encode(&bytes, &binary(a[6])).unwrap(), binary(a[7]));
    }
}
