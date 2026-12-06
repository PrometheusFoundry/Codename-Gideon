//! AEGIS: the secret scan must be linear. Inputs that used to cost O(n^2) finish fast, and results do not change.
use gideon_core::memory::{has_secret, redact_more};
use std::time::{Duration, Instant};

fn fast<T>(f: impl FnOnce() -> T) -> T {
    let t = Instant::now();
    let r = f();
    assert!(t.elapsed() < Duration::from_secs(1), "took {:?}", t.elapsed());
    r
}

#[test]
fn repeated_prefix_without_digit_is_linear() {
    let s = "token=".repeat(200_000);
    assert!(!fast(|| has_secret(&s)));
    assert_eq!(fast(|| redact_more(&s)), s);
}

#[test]
fn bearer_and_colon_prefixes_are_linear() {
    let s = "Bearer ".repeat(200_000);
    assert!(!fast(|| has_secret(&s)));
    let t = "api_key: ".repeat(100_000) + "x";
    assert!(!fast(|| has_secret(&t)));
    assert_eq!(fast(|| redact_more(&t)), t);
}

#[test]
fn a_prefix_inside_a_failed_run_that_reaches_past_it_still_matches() {
    // The run after the first "token=" is "a=token" (no digit, fails); the inner "token = 12345" has a different run and must redact.
    assert_eq!(redact_more("token=a=token = 12345"), "token=a=[redacted]");
    assert!(has_secret("token=a=token = 12345"));
    assert_eq!(redact_more("token=ab12 token=abcd"), "[redacted] token=abcd");
}
