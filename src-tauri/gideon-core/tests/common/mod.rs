//! Shared by the IO parity tests: an in-memory vault that behaves like the TS fake in tests/parity/sc.ts, and a scenario runner.
use gideon_core::learning::*;
use gideon_core::learningio::*;
use gideon_core::memory::Proposal;
use gideon_core::memorycli::*;
use serde_json::{Map, Value, json};

pub fn fixture(rel: &str) -> Value {
    let p = format!("{}/../../tests/fixtures/parity/{rel}", env!("CARGO_MANIFEST_DIR"));
    serde_json::from_str(&std::fs::read_to_string(p).expect("frozen fixture missing: restore tests/fixtures/parity from git (its generator was removed with the TS)")).unwrap()
}
pub fn s(v: &Value) -> &str { v.as_str().unwrap() }
/// Integral floats become integers, so a Rust f64 `3.0` equals a JSON `3`.
pub fn norm(v: &Value) -> Value {
    match v {
        Value::Number(n) => match n.as_f64() { Some(f) if f.fract() == 0.0 && f.abs() < 9e15 => json!(f as i64), _ => v.clone() },
        Value::Array(a) => Value::Array(a.iter().map(norm).collect()),
        Value::Object(o) => Value::Object(o.iter().map(|(k, x)| (k.clone(), norm(x))).collect()),
        _ => v.clone(),
    }
}

#[derive(Default)]
pub struct FakeIo { pub files: Vec<(String, String)>, pub writes: Vec<String>, pub opts: Value }
impl FakeIo {
    pub fn new(initial: &Value) -> Self { FakeIo { files: initial.as_object().map_or(vec![], |o| o.iter().map(|(k, v)| (k.clone(), s(v).to_string())).collect()), ..Default::default() } }
    fn fail(&self, which: &str, path: &str) -> Option<String> { let e = &self.opts[which]; (e.is_object() && path.ends_with(s(&e["suffix"]))).then(|| s(&e["message"]).to_string()) }
}
impl MemoryIo for FakeIo {
    fn list(&mut self, root: &str) -> Result<Vec<String>, String> {
        if let Some(m) = self.opts["listError"].as_str() { return Err(m.into()); }
        if let Some(n) = self.opts["listCount"].as_u64() { return Ok((0..n).map(|i| format!("Global/n{i}.md")).collect()); }
        let pre = format!("{root}/");
        Ok(self.files.iter().filter_map(|(k, _)| k.strip_prefix(&pre)).filter(|r| r.ends_with(".md") && !r.split('/').any(|p| p.starts_with('.'))).map(String::from).collect())
    }
    fn read(&mut self, path: &str) -> Result<String, String> {
        if let Some(m) = self.fail("readError", path) { return Err(m); }
        Ok(self.files.iter().find(|(k, _)| k == path).map_or(String::new(), |x| x.1.clone()))
    }
    fn write(&mut self, path: &str, text: &str) -> Result<(), String> {
        if let Some(m) = self.fail("writeError", path) { return Err(m); }
        self.writes.push(path.into());
        match self.files.iter_mut().find(|(k, _)| k == path) { Some(e) => e.1 = text.into(), None => self.files.push((path.into(), text.into())) }
        Ok(())
    }
}

fn out<T: serde::Serialize>(r: Result<T, String>) -> Value {
    match r { Ok(v) => json!({ "ok": serde_json::to_value(v).unwrap() }), Err(e) => json!({ "error": e }) }
}
fn flags(v: &Value) -> Flags { v.as_object().unwrap().iter().map(|(k, x)| (k.clone(), s(x).to_string())).collect() }
fn opt_s(v: &Value) -> Option<String> { v.as_str().map(String::from) }

fn step(io: &mut FakeIo, st: &Value, rand: &mut dyn FnMut() -> f64) -> Value {
    io.opts = st["io"].clone();
    let a = &st["args"];
    let now = a["now"].as_str().unwrap_or("");
    match s(&st["fn"]) {
        "memoryCommand" => {
            let w = &a["who"];
            let who = MemoryCaller { vault: s(&w["vault"]).into(), project: s(&w["project"]).into(), by: s(&w["by"]).into(), session: opt_s(&w["session"]), model: opt_s(&w["model"]) };
            let pos: Vec<String> = a["pos"].as_array().unwrap().iter().map(|x| s(x).to_string()).collect();
            out(memory_command(io, &who, &pos, &flags(&a["flags"]), now, rand))
        }
        "memoryUserAction" => out(memory_user_action(io, s(&a["vault"]), s(&a["action"]), s(&a["id"]), s(&a["by"]), now)),
        "memoryAll" => out(memory_all(io, s(&a["vault"])).map(|(notes, unreadable)| json!({ "notes": notes, "unreadable": unreadable }))),
        "memoryApprovedWrite" => { let p: Proposal = serde_json::from_value(a["p"].clone()).unwrap(); out(memory_approved_write(io, s(&a["vault"]), &p, now, rand)) }
        "appendIntake" => { let sigs: Vec<Signal> = serde_json::from_value(a["sigs"].clone()).unwrap(); out(append_intake(io, s(&a["vault"]), &sigs, s(&a["date"])).map(|_| Value::Null)) }
        "correctionSignal" => out(Ok(correction_signal(s(&a["text"]), s(&a["task"]), s(&a["session"]), s(&a["at"]), rand))),
        "recordCorrection" => out(record_correction(io, s(&a["vault"]), s(&a["text"]), s(&a["task"]), s(&a["session"]), now, rand).map(|_| Value::Null)),
        "runPass" => { let rows: Vec<Value> = a["outcomes"].as_array().unwrap().clone(); out(run_pass(io, s(&a["vault"]), &rows, now)) }
        "missionFinished" => {
            let text = opt_s(&a["outcomes"]);
            mission_finished(io, s(&a["vault"]), &mut || text.clone().ok_or_else(|| "io".to_string()), now);
            out(Ok(Value::Null))
        }
        "openProposals" => out(open_proposals(io, s(&a["vault"]))),
        "userApproveProposal" => out(user_approve_proposal(io, s(&a["vault"]), s(&a["id"]), a["edited"].as_str(), now, rand)),
        "userRejectProposal" => out(user_reject_proposal(io, s(&a["vault"]), s(&a["id"]))),
        "plant" => { let (p, t) = (s(&a["path"]), s(&a["text"])); match io.files.iter_mut().find(|(k, _)| k == p) { Some(e) => e.1 = t.into(), None => io.files.push((p.into(), t.into())) } out(Ok(Value::Null)) }
        "loadState" => out(load_state(io, s(&a["vault"]))),
        f => panic!("unknown step fn {f}"),
    }
}

/// Replays every scenario of a fixture file and checks each return value, the final files, the write order and the random draws used.
pub fn run_scenarios(rel: &str) -> usize {
    let fx = fixture(rel);
    let mut steps = 0;
    for sc in fx["scenarios"].as_array().unwrap() {
        let name = s(&sc["name"]);
        let mut io = FakeIo::new(&sc["initial"]);
        let draws: Vec<f64> = sc["draws"].as_array().unwrap().iter().map(|x| x.as_f64().unwrap()).collect();
        let mut i = 0;
        let mut rand = || { let v = *draws.get(i).unwrap_or_else(|| panic!("{name}: more random draws than TS used")); i += 1; v };
        for (n, st) in sc["steps"].as_array().unwrap().iter().enumerate() {
            let got = step(&mut io, st, &mut rand);
            assert_eq!(norm(&got), norm(&st["out"]), "{name} step {n} {} {}", st["fn"], st["args"]);
            steps += 1;
        }
        assert_eq!(i, draws.len(), "{name}: random draws used");
        let mut got: Vec<(String, String)> = io.files.clone();
        got.sort();
        let mut want: Vec<(String, String)> = sc["filesAfter"].as_object().unwrap().iter().map(|(k, v)| (k.clone(), s(v).to_string())).collect();
        want.sort();
        for (g, w) in got.iter().zip(&want) { assert_eq!(g, w, "{name}: file {}", w.0); }
        assert_eq!(got.len(), want.len(), "{name}: file count");
        let writes: Vec<&str> = sc["writes"].as_array().unwrap().iter().map(s).collect();
        assert_eq!(io.writes.iter().map(String::as_str).collect::<Vec<_>>(), writes, "{name}: write order");
    }
    steps
}
#[allow(dead_code)]
pub fn obj(v: &Value) -> &Map<String, Value> { v.as_object().unwrap() }
