//! Parity of the usage summary with the frozen TS output (tests/fixtures/parity/usage/summary.json, made by tests/parity/gen-usage.ts).
use gideon_core::usage::{self, ClaudeRow, PRICES};
use serde_json::Value;

fn fixture() -> Value {
    let p = concat!(env!("CARGO_MANIFEST_DIR"), "/../../tests/fixtures/parity/usage/summary.json");
    serde_json::from_str(&std::fs::read_to_string(p).expect("run `npm run parity:gen:usage` first")).unwrap()
}
/// JSON equality with numbers compared as f64 (JS writes 10 where Rust writes 10.0); object key order does not matter, array order does.
fn same(a: &Value, b: &Value, path: &str) -> Result<(), String> {
    match (a, b) {
        (Value::Number(x), Value::Number(y)) if x.as_f64() == y.as_f64() => Ok(()),
        (Value::Array(x), Value::Array(y)) if x.len() == y.len() => x.iter().zip(y).enumerate().try_for_each(|(i, (p, q))| same(p, q, &format!("{path}[{i}]"))),
        (Value::Object(x), Value::Object(y)) if x.len() == y.len() => x.iter().try_for_each(|(k, p)| y.get(k).ok_or_else(|| format!("{path}.{k} missing")).and_then(|q| same(p, q, &format!("{path}.{k}")))),
        _ if a == b => Ok(()),
        _ => Err(format!("{path}: got {a}, TS gave {b}")),
    }
}

#[test]
fn summary_matches_ts() {
    let f = fixture();
    let cases = f["cases"].as_array().unwrap();
    assert!(cases.len() >= 50, "{} cases", cases.len());
    for c in cases { same(&usage::summarize_json(&c["input"]), &c["out"], "").unwrap_or_else(|e| panic!("{}: {e}", c["name"])); }
}

#[test]
fn price_table_and_lookups_match_ts() {
    let f = fixture();
    let ts = f["priceTable"].as_object().unwrap();
    assert_eq!(ts.len(), PRICES.len(), "the TS table and the Rust copy differ in size");
    for (k, p) in PRICES {
        let t = &ts[k];
        let got = [p.input, p.write5m, p.write1h, p.read, p.output];
        let want = ["input", "write5m", "write1h", "read", "output"].map(|n| t[n].as_f64().unwrap());
        assert_eq!(got, want, "price of {k}");
    }
    let probe = |m: &str| ClaudeRow { at: 1.0, model: m.into(), input: 1234567.0, output: 89012.0, cache_read: 345678.0, cache_write_5m: 4567.0, cache_write_1h: 890.0 };
    for c in f["prices"].as_array().unwrap() {
        let m = c["model"].as_str().unwrap();
        match (usage::price_for(m), c["price"].as_object()) {
            (None, None) => assert!(c["cost"].is_null(), "{m:?}"),
            (Some(p), Some(w)) => {
                assert_eq!([p.input, p.write5m, p.write1h, p.read, p.output], ["input", "write5m", "write1h", "read", "output"].map(|n| w[n].as_f64().unwrap()), "{m:?}");
                assert_eq!(usage::cost_of(&probe(m)), c["cost"].as_f64(), "cost of {m:?}");
            }
            (got, want) => panic!("{m:?}: Rust {got:?}, TS {want:?}"),
        }
    }
}
