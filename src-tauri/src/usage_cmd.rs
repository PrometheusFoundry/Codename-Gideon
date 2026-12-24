//! The `usage_summary` Tauri command: the Usage page's scan, LLM log read, limits-file read and aggregation (gideon-core `usage`) in one call.
//! Files are read through the same functions as before: `usage_scan` (default ~/.claude only), `usage_llm_log`, and `read_text` (scope-checked).
use gideon_core::usage::{self, ClaudeRow, DayBound};
use serde::Deserialize;
use serde_json::Value;
use std::sync::Mutex;
use tauri::AppHandle;

/// Last good scan: a failed scan shows the previous rows (as before the Rust move). Empty until the first success.
static LAST_ROWS: Mutex<Vec<ClaudeRow>> = Mutex::new(Vec::new());

/// Ok stores and returns the rows; Err returns the stored ones. The bool is "the scan failed".
fn rows_or_last(cache: &mut Vec<ClaudeRow>, scan: Result<Vec<ClaudeRow>, String>) -> (Vec<ClaudeRow>, bool) {
    match scan { Ok(r) => { *cache = r.clone(); (r, false) } Err(_) => (cache.clone(), true) }
}

#[derive(Deserialize)]
pub struct Day { day: String, start: f64, end: f64 }

#[tauri::command]
pub async fn usage_summary(app: AppHandle, now_ms: f64, today_start_ms: f64, days: Vec<Day>) -> Result<Value, String> {
    // The old page asked for 8 days of transcripts; a failed scan still shows the LLM log (scanFailed tells the page).
    let scan = crate::extras::usage_scan((now_ms - 8.0 * 86_400_000.0).max(0.0) as u64, String::new()).await;
    let roots = crate::extras::allowed_roots(&app);
    let log_app = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let fresh = scan.map(|v| v.into_iter().map(|r| ClaudeRow {
            at: r.at as f64, model: r.model, input: r.input as f64, output: r.output as f64, cache_read: r.cache_read as f64, cache_write_5m: r.cache_write_5m as f64, cache_write_1h: r.cache_write_1h as f64,
        }).collect::<Vec<_>>());
        let (rows, scan_failed) = rows_or_last(&mut LAST_ROWS.lock().unwrap_or_else(|e| e.into_inner()), fresh);
        let log = usage::parse_usage_log(&crate::extras::usage_llm_log(log_app));
        let home = crate::extras::home_dir();
        let limits = if home.is_empty() { String::new() } else { crate::extras::read_text_in(&roots, &format!("{home}/.paddock/claude-limits.json")).unwrap_or_default() };
        let days: Vec<DayBound> = days.into_iter().take(31).map(|d| DayBound { day: d.day, start: d.start, end: d.end }).collect();
        let mut v = usage::summarize(&rows, &log, &limits, now_ms, today_start_ms, &days);
        v["scanFailed"] = scan_failed.into();
        v
    }).await.map_err(|e| e.to_string())
}

/// Days of Claude totals kept in `usage-days.json` so the Week, Month and Year views outlive Claude Code's own transcript cleanup.
const KEEP_DAYS: usize = 800;
/// Days rescanned on every load once a store exists (Claude Code keeps transcripts about 30 days).
const RESCAN_DAYS: f64 = 40.0;
static LAST_HIST_ROWS: Mutex<Vec<ClaudeRow>> = Mutex::new(Vec::new());

fn read_store(path: &std::path::Path) -> Vec<(String, usage::Totals)> {
    let Ok(text) = std::fs::read_to_string(path) else { return vec![] };
    let Ok(Value::Object(m)) = serde_json::from_str::<Value>(&text) else { return vec![] };
    m.iter().filter(|(k, _)| k.len() == 10).map(|(k, v)| (k.clone(), usage::totals_from_json(v))).collect()
}

/// The long Usage views: daily Claude totals for the requested days (scan merged with the stored history), the 5 h session blocks and the limits view.
/// Runs on demand (Day/Week/Month/Year/Session tabs), not on the page's minute timer.
#[tauri::command]
pub async fn usage_history(app: AppHandle, now_ms: f64, days: Vec<Day>, max_sessions: usize) -> Result<Value, String> {
    let days: Vec<Day> = days.into_iter().take(800).collect();
    let store_path = crate::extras::usage_log(&app).map(|p| p.with_file_name("usage-days.json"));
    // Once days are saved, only the recent ones are rescanned (a full scan of every transcript took minutes); the first run, with nothing saved, scans the whole range.
    let saved = store_path.as_deref().map(read_store).is_some_and(|s| !s.is_empty());
    // Day-aligned, so the oldest rescanned day is whole and never overwrites a saved full day with a partial one.
    let from = if saved { days.iter().map(|d| d.start).filter(|s| *s >= now_ms - RESCAN_DAYS * 86_400_000.0).fold(now_ms, f64::min) } else { days.iter().map(|d| d.start).fold(now_ms - 8.0 * 86_400_000.0, f64::min) };
    let scan = crate::extras::usage_scan(from.max(0.0) as u64, String::new()).await;
    let roots = crate::extras::allowed_roots(&app);
    tauri::async_runtime::spawn_blocking(move || {
        let fresh = scan.map(|v| v.into_iter().map(|r| ClaudeRow {
            at: r.at as f64, model: r.model, input: r.input as f64, output: r.output as f64, cache_read: r.cache_read as f64, cache_write_5m: r.cache_write_5m as f64, cache_write_1h: r.cache_write_1h as f64,
        }).collect::<Vec<_>>());
        let (rows, scan_failed) = rows_or_last(&mut LAST_HIST_ROWS.lock().unwrap_or_else(|e| e.into_inner()), fresh);
        let bounds: Vec<DayBound> = days.iter().map(|d| DayBound { day: d.day.clone(), start: d.start, end: d.end }).collect();
        let scanned = usage::by_day(&rows, &[], &bounds);
        let stored = store_path.as_deref().map(read_store).unwrap_or_default();
        let names: Vec<String> = days.iter().map(|d| d.day.clone()).collect();
        let (merged, keep) = usage::merge_days(&scanned, &stored, &names, KEEP_DAYS);
        if !scan_failed {
            if let Some(p) = &store_path {
                let obj: serde_json::Map<String, Value> = keep.iter().map(|(k, t)| (k.clone(), usage::totals_to_json(t))).collect();
                let tmp = p.with_extension("json.tmp");
                if std::fs::write(&tmp, Value::Object(obj).to_string()).is_ok() { let _ = std::fs::rename(&tmp, p); }
            }
        }
        let home = crate::extras::home_dir();
        let limits = if home.is_empty() { String::new() } else { crate::extras::read_text_in(&roots, &format!("{home}/.paddock/claude-limits.json")).unwrap_or_default() };
        let limits_v = usage::limits_view(&limits, now_ms);
        // The plan's real session window, when the bridge is fresh enough to trust: resets_at - 5 h .. resets_at.
        let anchor = (limits_v["state"] == "ok" && limits_v["ageMs"].as_f64().is_some_and(|a| a < 15.0 * 60_000.0))
            .then(|| limits_v["fiveHour"]["resetsAt"].as_f64()).flatten().map(|e| (e - 5.0 * 3_600_000.0, e));
        serde_json::json!({
            "scanFailed": scan_failed, "nowMs": now_ms,
            "days": merged.iter().map(|(d, t)| serde_json::json!({ "day": d, "total": usage::totals_to_json(t) })).collect::<Vec<_>>(),
            "sessions": usage::sessions_json(&usage::sessions_anchored(&rows, now_ms, max_sessions.min(200), anchor)),
            "limits": limits_v,
        })
    }).await.map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    fn row(at: f64) -> ClaudeRow { ClaudeRow { at, model: "m".into(), input: 1.0, output: 1.0, cache_read: 0.0, cache_write_5m: 0.0, cache_write_1h: 0.0 } }
    #[test]
    fn ok_stores_err_reuses_first_err_is_empty() {
        let mut c = vec![];
        assert_eq!(rows_or_last(&mut c, Err("x".into())), (vec![], true));
        assert_eq!(rows_or_last(&mut c, Ok(vec![row(1.0)])), (vec![row(1.0)], false));
        assert_eq!(rows_or_last(&mut c, Err("x".into())), (vec![row(1.0)], true));
        assert_eq!(rows_or_last(&mut c, Ok(vec![])), (vec![], false));
        assert_eq!(rows_or_last(&mut c, Err("x".into())), (vec![], true));
    }
}
