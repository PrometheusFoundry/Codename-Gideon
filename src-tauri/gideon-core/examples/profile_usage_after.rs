//! Phase profile of the NEW scan as collapsed stacks (cold = empty cache, warm = full cache).
//! cargo run --release --example profile_usage_after -- <projects dir> <since> <cold|warm>
use gideon_core::claudeusage::*;
use std::path::PathBuf;
use std::time::Instant;
fn main() {
    let a: Vec<String> = std::env::args().collect();
    let roots = [PathBuf::from(&a[1])]; let since = a[2].as_str(); let warm = a[3] == "warm";
    let sd = day_number(since);
    let mut cache = Cache::default();
    if warm { let _ = scan_cached(&roots, since, &mut cache); }
    let t = Instant::now(); let mut metas = vec![]; jsonl_meta(&roots[0], &mut metas); let walk = t.elapsed();
    let (mut parse, mut parsed_files, mut kept) = (std::time::Duration::ZERO, 0, 0);
    if !warm { for (p, _, mt) in &metas { if too_old(*mt, sd) { continue; } kept += 1; let t = Instant::now(); let e = parse_file(p); parse += t.elapsed(); if !e.is_empty() { parsed_files += 1; } } }
    let t = Instant::now(); let _ = scan_cached(&roots, since, &mut cache); let total_scan = t.elapsed();
    let rest = if warm { total_scan.saturating_sub(walk) } else { std::time::Duration::ZERO };
    let label = if warm { "claude_usage_warm" } else { "claude_usage_cold" };
    println!("{label};walk_dir_with_metadata {}", walk.as_micros());
    if warm { println!("{label};cache_check_and_aggregate {}", rest.as_micros()); }
    else { println!("{label};parse_changed_transcripts {}", parse.as_micros()); println!("{label};skipped_old_transcripts 0"); }
    eprintln!("{} files listed, {kept} inside window, {parsed_files} with usage lines", metas.len());
}
