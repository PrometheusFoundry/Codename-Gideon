//! The command palette's "Migrate patterns" (was scripts/migrate-patterns.mjs): Patterns.md entries become `pattern` memories from an agent. User-only: not a `gideon memory` verb.
use gideon_core::memorycli::*;
use std::collections::BTreeMap;

#[derive(Default)]
struct Fake(BTreeMap<String, String>);
impl MemoryIo for Fake {
    fn list(&mut self, root: &str) -> Result<Vec<String>, String> { let p = format!("{root}/"); Ok(self.0.keys().filter_map(|k| k.strip_prefix(&p).filter(|r| r.ends_with(".md")).map(String::from)).collect()) }
    fn read(&mut self, path: &str) -> Result<String, String> { Ok(self.0.get(path).cloned().unwrap_or_default()) }
    fn write(&mut self, path: &str, text: &str) -> Result<(), String> { self.0.insert(path.into(), text.into()); Ok(()) }
}
fn run(io: &mut Fake, write: bool) -> String {
    let mut n = 0.0;
    migrate_patterns(io, "V", write, "2026-12-06T10:00:00.000Z", &mut || { n += 0.137; n % 1.0 }).unwrap()
}

#[test]
fn dry_run_by_default_then_write() {
    let mut io = Fake::default();
    io.0.insert("V/Gideon/Projects/demo/Patterns.md".into(), "# Patterns\n\n## 2026-11-20 Use cargo test\nRun cargo test before every commit.\n".into());
    io.0.insert("V/Gideon/Projects/demo/Tasks/x.md".into(), "## ignore me\nnot a patterns file\n".into());
    let dry = run(&mut io, false);
    assert!(dry.contains("[dry run] demo  pattern.use-cargo-test: ") && dry.contains("1 pattern entry found (dry run; pass write to write)."), "{dry}");
    assert!(!io.0.keys().any(|k| k.starts_with("V/Gideon/Memory/")), "a dry run wrote a note");
    let done = run(&mut io, true);
    assert!(done.contains("demo  pattern.use-cargo-test: Created mem-") && done.ends_with("1 pattern entry proposed."), "{done}");
    let notes: Vec<&String> = io.0.iter().filter(|(k, _)| k.contains("/Memory/Projects/demo/mem-")).map(|x| x.1).collect();
    assert_eq!(notes.len(), 1, "{:?}", io.0.keys().collect::<Vec<_>>());
    assert!(notes[0].contains("type: \"pattern\"") && notes[0].contains("scope: \"project:demo\"") && notes[0].contains("agent"), "{}", notes[0]);
}

#[test]
fn nothing_to_migrate_says_so() {
    assert_eq!(run(&mut Fake::default(), false), "0 pattern entries found (dry run; pass write to write).");
}

#[test]
fn an_agent_cannot_reach_it_through_gideon_memory() {
    let mut io = Fake::default();
    io.0.insert("V/Gideon/Projects/demo/Patterns.md".into(), "## 2026-11-20 Use cargo test
Run cargo test before every commit.
".into());
    let who = MemoryCaller { vault: "V".into(), project: "other".into(), by: "evil".into(), session: None, model: None };
    let fl: Flags = [("write".to_string(), "true".to_string())].into();
    for verb in ["migrate-patterns", "migrate"] {
        let out = memory_command(&mut io, &who, &[verb.to_string()], &fl, "2026-12-06T10:00:00.000Z", &mut || 0.5).unwrap();
        assert_eq!(out, MEMORY_HELP, "{verb} must be an unknown verb");
    }
    assert!(!io.0.keys().any(|k| k.contains("/Memory/")), "an agent wrote memory through the migration");
}
