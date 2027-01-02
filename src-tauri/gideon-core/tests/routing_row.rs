// The model-routing row (kind "routing") must pass the same validator the app uses to write the outcomes log.
use gideon_core::outcomes::build_row;
use serde_json::json;

#[test]
fn a_routing_row_with_every_promised_field_is_accepted() {
    let row = json!({
        "kind": "routing", "role": "FORGE", "model": "claude-opus-5-5", "initial": "claude-sonnet-5-5", "task": "t1", "retries": 2,
        "reasons": ["capability limit"], "verdict": "pending", "warnings": ["unapproved-5-6"], "note": "200 ok", "tokens": 1200, "cost": 0.05
    });
    let line = build_row(&row, "2027-01-02T00:00:00.000Z", None).expect("accepted");
    let back: serde_json::Value = serde_json::from_str(&line).unwrap();
    assert_eq!(back["kind"], "routing");
    assert_eq!(back["initial"], "claude-sonnet-5-5");
    assert_eq!(back["retries"], 2);
    assert_eq!(back["model"], "claude-opus-5-5");
}

#[test]
fn a_bad_retries_value_is_refused() {
    let row = json!({ "kind": "routing", "role": "FORGE", "model": "claude-opus-5-5", "retries": -1 });
    assert!(build_row(&row, "2027-01-02T00:00:00.000Z", None).is_err());
}
