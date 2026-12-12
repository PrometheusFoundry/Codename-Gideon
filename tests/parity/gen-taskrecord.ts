// Writes the frozen TS-vs-Rust parity fixture for task records (src/taskrecord.ts renderers + the file sequence of the old src/taskio.ts).
// Run: node --experimental-strip-types tests/parity/gen-taskrecord.ts   (npm run parity:gen:task)
import { TASK_STATES } from "../../src/taskstate.ts";
import { newRecord, advance, fromMission, fromTeamRun, fromPipeline, withGit, nextAction, outcomeLabel, renderTaskNote, taskNotePath, currentStateBlock, mergeHandoff, serializeRecord } from "../../src/taskrecord.ts";
import type { TaskRecord } from "../../src/taskrecord.ts";
import { writeFixture, wellFormed } from "./util.ts";

const AT = "2026-11-22T10:00:00.000Z", T0 = Date.parse("2026-11-22T09:00:00.000Z");
// Obviously fake secrets, each below the repo checker's length limits (scripts/check.mjs) but long enough for SECRETS and MORE_SECRETS.
const FAKE = { nv: "nvapi-" + "abcdefgh12345678", ant: "sk-ant-" + "abcdefgh1234", gh: "ghp_" + "a1b2c3d4e5f6a7b8c9d0e1f2", sk: "sk-" + "aaaaaaaaaaaaaaaaaaaa", jwt: "eyJabcdefgh.abcdefgh.abcdefgh", bearer: "Bearer " + "abcdefghij1234567890", akia: "AKIA" + "ABCDEFGHIJKLMNOP", env: "NVIDIA_API_KEY=" + "fakevalue123" };
const sub = (type: string, status: "running" | "done", result?: string) => ({ type, model: "claude-sonnet-5-5", description: `${type} job`, status, result });
const base = (): TaskRecord => newRecord({ id: "m1-abc123", engine: "mission", project: "Gideon", request: "Add the clamp helper", at: AT });
const mk = (o: Record<string, unknown>): TaskRecord => ({ ...base(), ...o }) as TaskRecord;
const agents = [
  { role: "coder", model: "claude-sonnet-5-5", description: "write src/clamp.ts", status: "done", result: "wrote src/clamp.ts" },
  { role: "tester", model: "haiku", description: "run the tests", status: "done", result: "pass 12/12 tests" },
  { role: "reviewer", model: "claude-sonnet-5-5", description: "review the diff", status: "running" },
];

const named: [string, TaskRecord][] = [];
const add = (name: string, r: TaskRecord) => named.push([name, wellFormed(r)]);

// every state, with and without running agents
for (const state of TASK_STATES) {
  add(`state ${state} plain`, mk({ state }));
  add(`state ${state} agents+open items`, mk({ state, agents, incomplete: ["finish the docs"], failures: ["gate exit 1"], tests: ["tester: pass (12/12 tests)", "AC-1 PASS ok", "AC-2 FAIL broke", "AC-3 NOT RUN x"], verdict: "verified", endedAt: AT, committed: true, commits: ["abc1234 add clamp"] }));
}
for (const v of ["verified", "done (verified)", "Done ( Verified )", "approve", "unverified", "failed", "", "VERIFIED "]) {
  add(`completed verdict ${JSON.stringify(v)}`, mk({ state: "completed", verdict: v, incomplete: [] }));
  add(`completed verdict ${JSON.stringify(v)} + pass test`, mk({ state: "completed", verdict: v, incomplete: [], tests: ["approver: approve"] }));
}

// builders
add("fromMission verified", fromMission({ id: "m1", task: "Add the clamp helper", status: "done", summary: "Added clamp.", startedAt: T0, endedAt: T0 + 60000, subs: [sub("coder", "done", "wrote src/clamp.ts"), sub("tester", "done", "pass 12/12 tests")] }, "Gideon", "verified", AT));
add("fromMission failed", fromMission({ id: "m2", task: "Fix it", status: "done", startedAt: T0, subs: [sub("tester", "done", "FAIL 3 tests")] }, "Gideon", "failed", AT));
add("fromMission stopped", fromMission({ id: "m3", task: "Long thing", status: "stopped", startedAt: T0, subs: [sub("coder", "running")] }, "Gideon", undefined, AT));
add("fromMission capped", fromMission({ id: "m4", task: "Long thing", status: "running", capped: true, startedAt: T0, subs: [sub("coder", "running")] }, "Gideon", undefined, AT));
add("fromMission emoji+Urdu", fromMission({ id: "م۱-😀", task: "ٹاسک: add 😀 support — اردو متن", status: "done", summary: "Done 👩‍👩‍👧 اردو", startedAt: T0, endedAt: T0 + 5, subs: [sub("coder", "done", "ok ✓")] }, "پروجیکٹ", "done (unverified)", AT));
add("fromTeamRun", fromTeamRun("Team job", { id: "run-9", workers: { a: { label: "Alpha", role: "coder", model: "sonnet", state: "verified", summary: "ok" }, b: { label: "Beta", state: "failed", summary: "boom" }, c: { state: "running" } } }, "Gideon", AT));
add("fromPipeline", fromPipeline("Pipe it", { id: "p-1", stage: "approval", spec: "the spec", round: 2, approver: { verdict: "human", reasons: ["needs eyes", "risky"] }, startedAt: T0, log: [{ at: T0, text: "stage" }] }, "Gideon", AT));
add("withGit", withGit(base(), "1\t2\tsrc/a.ts\n-\t-\timg/x.png\n3\t0\tsrc/ü 😀.ts", "abcdef1234567 first commit\n1234567 second"));

// hostile and extreme text
const long = (n: number, c = "x") => c.repeat(n);
add("secrets everywhere", mk({ id: `id-${FAKE.nv}`, project: FAKE.sk, request: `use ${FAKE.nv} and ${FAKE.ant} and ${FAKE.gh}`, state: "paused", agents: [{ role: FAKE.akia, model: FAKE.bearer, description: FAKE.env, status: "done", result: FAKE.jwt }], tests: [`pass ${FAKE.sk}`], incomplete: [FAKE.nv], failures: [FAKE.ant], handoffs: [FAKE.gh], links: [FAKE.bearer], summary: FAKE.env, verdict: FAKE.akia, files: [FAKE.nv], commits: [FAKE.sk], history: [{ at: AT, state: "received", note: FAKE.env }] }));
add("long strings truncate", mk({ id: long(200), project: long(200), request: long(3000), state: "paused", summary: long(3000), verdict: long(300), incomplete: [long(1000)], failures: [long(1000)], handoffs: [long(1000)], links: [long(1000)], tests: [long(1000)], files: Array.from({ length: 70 }, (_, i) => `f${i}.ts ${long(400)}`), commits: Array.from({ length: 30 }, (_, i) => `c${i} ${long(300)}`), agents: [{ role: long(100), model: long(100), description: long(500), status: long(50), result: long(900) }], history: [{ at: long(100), state: "running", note: long(500) }] }));
add("emoji and Urdu everywhere", mk({ id: "😀😀😀-اردو-x", project: "پروجیکٹ 😀", request: "😀".repeat(40) + " اردو " + "ا".repeat(80), state: "paused", summary: "خلاصہ 😀", incomplete: ["باقی کام"], handoffs: ["اگلا قدم 😀"], links: ["[[نوٹ]]"], tests: ["ٹیسٹ pass"], agents: [{ role: "کوڈر", model: "m😀", description: "کام", status: "done", result: "ٹھیک ہے" }] }));
// Known divergence (not a fixture): where JS cuts a surrogate pair in half it keeps a lone surrogate; Rust drops that half (see the unit test in taskrecord.rs).
add("markdown and obsidian characters", mk({ request: "Fix [[Home]] #tag ^block | pipe `tick` *star* _under_ <b>x</b>\r\nnext\tline sep\u0000nul", state: "paused", incomplete: ["- [ ] nested", "# heading", "> quote", "```fence"], links: ["[[A|B]]", "![img](x)"], handoffs: ["line1\nline2", "<!-- gideon:current-state -->"] }));
add("front matter lookalike request", mk({ request: "---\ntitle: x\n---", id: 'q"uote\\slash', project: 'p"q', state: "paused" }));
add("empty record", mk({ id: "", project: "", request: "", state: "received", startedAt: "", history: [], next: "" }));
add("undated and odd started", mk({ startedAt: "2026-1-2", state: "paused" }));
add("gates line", mk({ state: "completed", verdict: "verified", gates: "Gates R2: 5 pass, 1 fail (Tests), 2 blocked (Regression, PR readiness)" }));
add("gates line hostile", mk({ state: "paused", gates: `Gates R3: [[x]] | #t ${FAKE.nv}\nnext ${long(400)}` }));
add("gates empty string", mk({ state: "paused", gates: "" }));
add("started with time", mk({ startedAt: "2026-11-22T10:00:00.000Z", state: "paused" }));
add("unsorted request", mk({ request: "Unsorted", state: "paused" }));
add("request without a title", mk({ request: "[]#^|", state: "paused" }));
add("request with only unsafe chars", mk({ request: "///???", state: "paused" }));
add("dup agents and models", mk({ agents: [agents[0], { ...agents[0] }, agents[1]], state: "running" }));
add("verifier results", mk({ state: "completed", verdict: "verified", agents: [
  { role: "QA lead", model: "m", description: "d", status: "done", result: "Pass: all green" },
  { role: "verifier", model: "m", description: "d", status: "verified", result: "failing 2" },
  { role: "coder", model: "m", description: "d", status: "failed" },
  { role: "reviewer", model: "m", description: "d", status: "merged", result: "no passing here, bypass" },
  { role: "Tester", model: "m", description: "d", status: "done", result: "FAIL and pass" },
  { role: "ÜBER-TEST", model: "m", description: "d", status: "done", result: "PASS" }] }));
add("test labels", mk({ state: "completed", tests: ["AC-1 PASS fine", "AC-12 FAIL bad", "AC-3 FAIL", "AC-4 NOT RUN why", "ac-5 pass x", "AC-6 PASS", "approver: approve", "Approved by x", "failed run", "unfail", "bypass", "passing", "xfail", "no result", "tester: pass (3/3 tests)"] }));
add("advance chain", (() => { let r = base(); for (const s of ["analyzing", "planning", "awaiting_approval", "queued", "running", "verifying", "completed"] as const) { const a = advance(r, s, AT, s === "running" ? "go 😀" : undefined); if (a.ok) r = a.record; } return r; })());

const cases = named.map(([name, r]) => {
  const record = JSON.parse(JSON.stringify(r));
  const file = r.id.replace(/[^A-Za-z0-9._-]/g, "_").replace(/^\.+/, "_").slice(0, 80);
  return { name, record, note: renderTaskNote(r), path: taskNotePath(r), block: currentStateBlock(r), json: serializeRecord(r), file, next: nextAction(r), outcome: outcomeLabel(r) };
});

// task file names (taskio.ts rule), including ids no record builder would make
const nameIn = ["m1-abc123", "", "...", ".hidden", "..x..", "a/b\\c:d", "a b", "😀", "اردو", "a😀b", "x".repeat(100), "." + "y".repeat(100), "m1-😀-" + "z".repeat(90), "CON", "a.b-c_d", "-lead", "tab\tnl\n"];
const names = nameIn.map((id) => ({ in: id, out: id.replace(/[^A-Za-z0-9._-]/g, "_").replace(/^\.+/, "_").slice(0, 80) }));

// HANDOFF.md merges
const blk = currentStateBlock(mk({ state: "paused", request: "Merge test 😀" }));
const S = "<!-- gideon:current-state -->", E = "<!-- /gideon:current-state -->";
const old = `${S}\n## Current state\n\n- old\n${E}`;
const existing = [
  "", "\n", "# Handoff\n\nbody\n", "# Handoff\r\n\r\nbody\r\n", "no newline at end", `# H\n\n${old}\n\nrest\n`, `# H\r\n\r\n${old.replace(/\n/g, "\r\n")}\r\n\r\nrest\r\n`,
  `---\ntitle: x\n---\n# H\n`, `---\r\ntitle: x\r\n---\r\n# H\r\n`, `﻿---\ntitle: x\n---\n# H\n`, `---\ntitle: x\n---`, `---\ntitle: x\n---   \n\nbody`, `---\nunterminated\n# H\n`,
  `# H\n\n\`\`\`\n${old}\n\`\`\`\n\nafter\n`, `# H\n\n~~~\n${old}\n~~~\n\nafter\n`, `# H\n\n\`\`\`\n${S}\n\`\`\`\n${E}\n`, `# H\n\n\`\`\`md\n${old}\n\`\`\`\n${old}\n\n\`\`\`\nx\n\`\`\`\n`,
  `# H\n\n    \`\`\`\n${old}\n`, `# H\n\n   \`\`\`\n${old}\n   \`\`\`\n`, `# H\n\n\`\`\`\nunterminated\n${old}\n`, `# H\n\n\`\`\`\n~~~\n${old}\n~~~\n\`\`\`\n${old}\n`,
  `# H\n${S}\norphan start\n`, `# H\n${E}\norphan end\n`, `${E}\n${S}\n`, `# H\n${S} inline ${E}\n`, `# H\n  text ${S}\nmid\n${E} tail\nmore\n`, `${old}\n${old}\n`,
  `# Handoff 😀 اردو\n\n${old}\n\nباقی\n`, `﻿# H\n`, "line1\r\nline2\nline3\r\n", `${S}\n${E}`, `x${S}\n\n\n${E}y`,
];
const blocks = [blk, `${S}\r\n## Current state\r\n- x\r\n${E}`, `\n\n  ${S}\nA\n${E}  \n\n`, `${S}\n${E}`];
const merges = existing.flatMap((e) => blocks.map((b) => ({ existing: e, block: b, out: mergeHandoff(e, b) })));

// the file sequence of the old writeTaskFiles (src/taskio.ts at the time of the move), over a fake io
type Fake = { files: Record<string, string>; failWrite?: string[]; };
async function oldWriteTaskFiles(io: { write(p: string, t: string): Promise<void>; read(p: string): Promise<string> }, cwd: string, vault: string, rec: TaskRecord, opts: { gideon?: boolean } = {}) {
  try {
    const dir = `${cwd}/.paddock`, note = renderTaskNote(rec), file = rec.id.replace(/[^A-Za-z0-9._-]/g, "_").replace(/^\.+/, "_").slice(0, 80);
    await io.write(`${dir}/.gitignore`, "*\n").catch(() => {});
    await io.write(`${dir}/tasks/${file}.json`, serializeRecord(rec));
    if (vault) await io.write(`${vault}/${taskNotePath(rec)}`, note).catch(() => {});
    if (opts.gideon) {
      await io.write(`${dir}/tasks/CURRENT.md`, note);
      const handoff = await io.read(`${cwd}/HANDOFF.md`).catch(() => "");
      if (handoff) await io.write(`${cwd}/HANDOFF.md`, mergeHandoff(handoff, currentStateBlock(rec)));
    }
  } catch { /* swallowed */ }
}
const fileScenarios = [
  { name: "team run with vault", rec: base(), vault: "V", gideon: false, files: {} },
  { name: "no vault", rec: base(), vault: "", gideon: false, files: {} },
  { name: "gideon, no HANDOFF.md", rec: mk({ state: "paused" }), vault: "V", gideon: true, files: {} },
  { name: "gideon, HANDOFF.md with block", rec: mk({ state: "paused", request: "Resume 😀" }), vault: "V", gideon: true, files: { "R/HANDOFF.md": `# H\r\n\r\n${old.replace(/\n/g, "\r\n")}\r\n\r\ntail\r\n` } },
  { name: "gideon, HANDOFF.md without block", rec: mk({ state: "completed", verdict: "verified" }), vault: "V", gideon: true, files: { "R/HANDOFF.md": "# H\n\nplain\n" } },
  { name: "gideon, empty HANDOFF.md", rec: base(), vault: "V", gideon: true, files: { "R/HANDOFF.md": "" } },
  { name: "gideon, handoff with front matter", rec: base(), vault: "", gideon: true, files: { "R/HANDOFF.md": "---\nk: v\n---\nbody\n" } },
  { name: "json write fails: nothing else is written", rec: base(), vault: "V", gideon: true, files: {}, failWrite: [".json"] },
  { name: "vault note write fails: the rest goes on", rec: base(), vault: "V", gideon: true, files: { "R/HANDOFF.md": "# H\n" }, failWrite: [".md"] , failOnly: "Tasks" },
  { name: "CURRENT.md write fails: handoff untouched", rec: base(), vault: "V", gideon: true, files: { "R/HANDOFF.md": "# H\n" }, failWrite: ["CURRENT.md"] },
  { name: ".gitignore write fails: the rest goes on", rec: base(), vault: "V", gideon: false, files: {}, failWrite: [".gitignore"] },
  { name: "odd id", rec: mk({ id: "😀/..\\x" }), vault: "V", gideon: false, files: {} },
  { name: "leading-dot id", rec: mk({ id: "...secret" }), vault: "V", gideon: false, files: {} },
];
const fileCases: unknown[] = [];
for (const sc of fileScenarios) {
  const writes: [string, string][] = [], files = new Map(Object.entries(sc.files));
  const failWrite = (sc as Fake & { failOnly?: string }).failWrite ?? [], failOnly = (sc as { failOnly?: string }).failOnly;
  const io = {
    read: async (p: string) => { if (!files.has(p)) throw new Error("No such file or directory (os error 2)"); return files.get(p)!; },
    write: async (p: string, t: string) => { if (failWrite.some((s) => p.endsWith(s)) && (!failOnly || p.includes(failOnly))) throw new Error("disk full"); files.set(p, t); writes.push([p, t]); },
  };
  await oldWriteTaskFiles(io, "R", sc.vault, sc.rec, { gideon: sc.gideon });
  fileCases.push({ name: sc.name, record: JSON.parse(JSON.stringify(sc.rec)), cwd: "R", vault: sc.vault, gideon: sc.gideon, files: sc.files, failWrite, failOnly: failOnly ?? null, writes });
}

const lone = (v: unknown): boolean => typeof v === "string" ? !v.isWellFormed() : Array.isArray(v) ? v.some(lone) : v && typeof v === "object" ? Object.entries(v).some(([k, x]) => lone(k) || lone(x)) : false;
if (lone({ cases, names, merges, fileCases })) throw new Error("a lone surrogate reached the fixture");
const size = writeFixture("taskrecord/render.json", { cases, names, merges, files: fileCases });
console.log(`taskrecord/render.json: ${cases.length} records, ${names.length} names, ${merges.length} merges, ${fileCases.length} file sequences, ${size} bytes`);
