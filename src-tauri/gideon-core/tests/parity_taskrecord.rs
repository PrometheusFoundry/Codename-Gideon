//! Parity of task records with the frozen TS output (tests/fixtures/parity/taskrecord/render.json, made by tests/parity/gen-taskrecord.ts).
use gideon_core::outcomes::FileIo;
use gideon_core::taskrecord::*;
use serde_json::Value;

fn fixture() -> Value {
    let p = concat!(env!("CARGO_MANIFEST_DIR"), "/../../tests/fixtures/parity/taskrecord/render.json");
    serde_json::from_str(&std::fs::read_to_string(p).expect("run `npm run parity:gen:task` first")).unwrap()
}
fn s(v: &Value) -> &str { v.as_str().unwrap() }
fn rec(v: &Value) -> TaskRecord { serde_json::from_value(v.clone()).unwrap() }

#[test]
fn render_matches_ts() {
    let f = fixture();
    let cases = f["cases"].as_array().unwrap();
    assert!(cases.len() > 60);
    for c in cases {
        let (name, raw) = (s(&c["name"]), &c["record"]);
        let r = rec(raw);
        assert_eq!(render_task_note(&r), s(&c["note"]), "note: {name}");
        assert_eq!(task_note_path(&r), s(&c["path"]), "path: {name}");
        assert_eq!(current_state_block(&r), s(&c["block"]), "block: {name}");
        assert_eq!(serialize_record(raw), s(&c["json"]), "json: {name}");
        assert_eq!(task_file_name(&r.id), s(&c["file"]), "file name: {name}");
        assert_eq!(next_action(&r), s(&c["next"]), "next: {name}");
        assert_eq!(outcome_label(&r), s(&c["outcome"]), "outcome: {name}");
    }
}

#[test]
fn file_names_match_ts() {
    for c in fixture()["names"].as_array().unwrap() { assert_eq!(task_file_name(s(&c["in"])), s(&c["out"]), "{}", c["in"]); }
}

#[test]
fn handoff_merge_matches_ts() {
    let f = fixture();
    let merges = f["merges"].as_array().unwrap();
    assert!(merges.len() > 100);
    for c in merges { assert_eq!(merge_handoff(s(&c["existing"]), s(&c["block"])), s(&c["out"]), "existing {:?} block {:?}", c["existing"], c["block"]); }
}

struct Fake { files: Vec<(String, String)>, writes: Vec<(String, String)>, fail: Vec<String>, only: Option<String> }
impl FileIo for Fake {
    fn read(&mut self, path: &str) -> Result<String, String> { self.files.iter().find(|(k, _)| k == path).map(|x| x.1.clone()).ok_or_else(|| "No such file or directory (os error 2)".into()) }
    fn write(&mut self, path: &str, text: &str) -> Result<(), String> {
        if self.fail.iter().any(|f| path.ends_with(f.as_str())) && self.only.as_ref().is_none_or(|o| path.contains(o.as_str())) { return Err("disk full".into()); }
        self.writes.push((path.into(), text.into()));
        match self.files.iter_mut().find(|(k, _)| k == path) { Some(e) => e.1 = text.into(), None => self.files.push((path.into(), text.into())) }
        Ok(())
    }
}

#[test]
fn write_task_files_matches_the_old_taskio_sequence() {
    for c in fixture()["files"].as_array().unwrap() {
        let name = s(&c["name"]);
        let mut io = Fake {
            files: c["files"].as_object().unwrap().iter().map(|(k, v)| (k.clone(), s(v).to_string())).collect(), writes: vec![],
            fail: c["failWrite"].as_array().unwrap().iter().map(|x| s(x).to_string()).collect(), only: c["failOnly"].as_str().map(String::from),
        };
        // Like the TS, a failure of the record file stops the rest; the command swallows the error.
        let _ = write_task_files(&mut io, s(&c["cwd"]), s(&c["vault"]), &c["record"], c["gideon"].as_bool().unwrap());
        let want: Vec<(String, String)> = c["writes"].as_array().unwrap().iter().map(|w| (s(&w[0]).to_string(), s(&w[1]).to_string())).collect();
        assert_eq!(io.writes.len(), want.len(), "number of writes: {name}: {:?}", io.writes.iter().map(|w| &w.0).collect::<Vec<_>>());
        for (got, want) in io.writes.iter().zip(&want) { assert_eq!(got, want, "{name}"); }
    }
}
