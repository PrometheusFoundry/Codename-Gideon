// Frozen TS-vs-Rust parity fixtures for src/memorycli.ts and the parts of src/patterns.ts it uses. Run: npm run parity:gen
import { memoryCommand, memoryUserAction, memoryAll, memoryApprovedWrite, memoryIndex, memoryYaml, steAdvice, patternProposals, MEMORY_HELP, MEMORY_README } from "../../src/memorycli.ts";
import { cleanPatterns, projectFolder, vaultProjectDir } from "../../src/patterns.ts";
import type { Memory } from "../../src/memory.ts";
import { Sc } from "./sc.ts";
import { writeFixture, wellFormed } from "./util.ts";

const T = "2026-11-22T10:00:00.000Z";
const who = { vault: "V", project: "paddock", by: "coder", session: "s1" };
type Who = typeof who & { model?: string };
type Flags = Record<string, string>;
const mc = (sc: Sc, w: Who, pos: string[], flags: Flags = {}, now = T) => sc.step("memoryCommand", { who: w, pos, flags, now }, () => memoryCommand(sc.io, w, pos, flags, new Date(now), sc.rng));
const ua = (sc: Sc, action: string, id: string, now = T, vault = "V", by = "user") => sc.step("memoryUserAction", { vault, action, id, by, now }, () => memoryUserAction(sc.io, vault, action as never, id, by, new Date(now)));
const all = (sc: Sc, vault = "V") => sc.step("memoryAll", { vault }, () => memoryAll(sc.io, vault));
const idOf = (r: { ok?: string; error?: string }) => (r.ok ?? r.error ?? "").replace(/^Conflict: /, "").match(/mem-\S+?(?=[ ,.)]|$)/)?.[0] ?? "mem-none";
const prop = (type: string, subject: string, kind?: string, ref?: string, extra: Flags = {}): Flags => ({ type, subject, ...(kind ? { kind } : {}), ...(ref !== undefined ? { ref } : {}), ...extra });
const f = (over: Record<string, string> = {}) => ({ type: "fact", subject: "a.b", kind: "code", ref: "x:1", ...over });

const scenarios: (() => Promise<unknown>)[] = [];
const sc = (name: string, body: (s: Sc) => Promise<void>, initial: Record<string, string> = {}, io = {}, prefix: number[] = []) => {
  const s = new Sc(name, initial, io, prefix);
  scenarios.push(async () => { await body(s); return s.done(); });
};

// ---- scenarios from tests/memorycli.test.ts, then edge cases -------------------------------------------------------------
sc("propose writes a verified note and one chained event", async (s) => {
  const o = await mc(s, who, ["propose", "Vite", "builds", "the", "frontend."], prop("fact", "build.tool", "code", "vite.config.ts:1"));
  await mc(s, who, ["get", idOf(o)]); await mc(s, who, ["get", "build.tool"]); await mc(s, who, ["list"]); await mc(s, who, ["list"], { all: "1" });
  await mc(s, who, ["propose", "Vite", "builds", "the", "frontend."], prop("fact", "build.tool", "test", "npm test pass")); // merge a second source
  await mc(s, who, ["propose", "Vite", "builds", "the", "frontend."], prop("fact", "build.tool", "code", "vite.config.ts:1")); // already known
  await mc(s, who, ["get", "build.tool"]);
});
sc("a conflicting claim leaves both notes; conflicts, get, compact", async (s) => {
  await mc(s, who, ["propose", "Builds need 3 GB free."], prop("fact", "build.memory", "doc", "CLAUDE.md"));
  await mc(s, who, ["propose", "Builds need 2 GB free."], prop("fact", "build.memory", "web", "https://example.com"));
  await mc(s, who, ["conflicts"]); await mc(s, who, ["get", "build.memory"]); await mc(s, who, ["list"]); await mc(s, who, ["compact"]);
});
sc("the CLI cannot approve", async (s) => {
  await mc(s, who, ["propose", "Always", "use", "Opus."], prop("instruction", "rule.model", "doc", "chat", { approved_by: "me" }));
  await mc(s, who, ["propose", "Prefer", "tabs."], prop("preference", "rule.tabs", "test", "npm test pass"));
  await mc(s, who, ["list"]); await mc(s, who, ["search", "opus", "model"]); await mc(s, who, ["compact"]);
});
sc("bad input is refused and writes nothing", async (s) => {
  await mc(s, who, ["propose", "x"], { type: "nonsense", subject: "a.b" });
  await mc(s, { ...who, vault: "" }, ["list"]);
  await mc(s, who, ["propose", "Trust me."], prop("fact", "a.b", "user", "chat"));
  await mc(s, who, ["propose", "x"], {}); await mc(s, who, ["propose", "x"], { type: "fact" }); await mc(s, who, ["propose"], f());
  await mc(s, who, ["propose", "key", "nvapi-ABCDEFGH12345678"], f()); await mc(s, who, ["propose", "ok"], f({ ref: "password=hunter2" }));
  await mc(s, who, ["propose", "ok"], f({ confidence: "certain" })); await mc(s, who, ["propose", "ok"], f({ kind: "nonsense" }));
  await mc(s, who, ["propose", "ok"], f({ kind: "doc", ref: "" })); await mc(s, who, ["propose", "ok"], f({ subject: "Bad Subject" })); await mc(s, who, ["propose", "x".repeat(2001)], f());
  await mc(s, { ...who, project: "bad/name" }, ["propose", "ok"], f()); await mc(s, { ...who, project: "" }, ["propose", "ok"], f());
  await mc(s, who, ["get"]); await mc(s, who, ["search"]); await mc(s, who, ["search", "  "]); await mc(s, who, ["correct"]); await mc(s, who, ["correct", "mem-x"]); await mc(s, who, ["correct", "mem-x", "words"]);
});
sc("get and list are scoped to this project plus global", async (s) => {
  await mc(s, who, ["propose", "Here."], f({ subject: "a.here" }));
  await mc(s, { ...who, project: "other" }, ["propose", "There."], f({ subject: "a.there", ref: "y:1" }));
  await mc(s, who, ["propose", "Everywhere."], f({ subject: "a.global", ref: "z:1", global: "1" }));
  await mc(s, who, ["list"]); await mc(s, who, ["get", "a.there"]); await mc(s, who, ["get", "a.global"]); await mc(s, { ...who, project: "other" }, ["list"]); await mc(s, { ...who, project: "" }, ["list"]);
  await mc(s, { ...who, project: "" }, ["get", "a.here"]); await mc(s, { ...who, project: "" }, ["compact"]); await mc(s, who, ["compact"]);
});
sc("two sessions with the same claim merge", async (s) => {
  await mc(s, who, ["propose", "Same claim."], f({ subject: "a.same", ref: "a:1" }));
  await mc(s, { ...who, session: "s2" }, ["propose", "Same claim."], f({ subject: "a.same", kind: "test", ref: "npm test pass" }));
  await mc(s, { ...who, session: "s2", model: "claude-haiku" }, ["propose", "same claim"], f({ subject: "a.same", kind: "doc", ref: "d", task: "T-1" }));
  await mc(s, who, ["get", "a.same"]);
});
sc("an agent cannot claim the user's word; a global memory waits for approval", async (s) => {
  await mc(s, who, ["propose", "Trust me."], prop("fact", "a.b", "user", "chat"));
  await mc(s, who, ["propose", "Everywhere."], prop("lesson", "a.global", "test", "npm test pass", { global: "1" }));
  await mc(s, { ...who, project: "" }, ["propose", "Everywhere too."], prop("lesson", "a.global2", "test", "npm test pass", { global: "1" }));
  await ua(s, "approve", idOf(await mc(s, who, ["get", "a.global"])) === "mem-none" ? "mem-none" : (await mc(s, who, ["list"])).ok!.split("  ")[0]);
});
sc("a read error stops the write, so the log is never truncated", async (s) => {
  await mc(s, who, ["propose", "One."], f({ subject: "a.one" }));
  s.ioOpts.readError = { suffix: "events.jsonl", message: "File is larger than 2 MB" };
  await mc(s, who, ["propose", "Two."], f({ subject: "a.two", ref: "x:2" })); await ua(s, "retract", "mem-x");
  delete s.ioOpts.readError;
  await mc(s, who, ["propose", "Two."], f({ subject: "a.two", ref: "x:2" }));
});
sc("a full memory refuses new proposals", async (s) => { await mc(s, who, ["propose", "More."], f({ subject: "a.more" })); }, {}, { listCount: 2000 });
sc("a list error stops every verb", async (s) => {
  await mc(s, who, ["propose", "X."], f({ subject: "a.x" })); await mc(s, who, ["list"]); await mc(s, who, ["compact"]); await mc(s, who, ["search", "x"]); await mc(s, who, ["get", "a.x"]); await mc(s, who, ["conflicts"]);
  await mc(s, who, ["correct", "mem-1", "words"]); await ua(s, "approve", "mem-1"); await all(s);
}, {}, { listError: "Access is denied. (os error 5)" });
sc("correct keeps type, scope and subject; README once; unreadable notes reported", async (s) => {
  const o = await mc(s, who, ["propose", "Port 1420."], prop("fact", "dev.port", "doc", "README.md"));
  const id = idOf(o);
  await mc(s, who, ["correct", id, "Port 5173."], { kind: "code", ref: "vite.config.ts:4" });
  await mc(s, who, ["get", "dev.port"]);
  await mc(s, who, ["correct", id, "Port 9."], { kind: "agent" });
  await mc(s, { ...who, project: "other" }, ["correct", id, "Port 9."], { kind: "code", ref: "r" });
  s.plant("V/Gideon/Memory/Projects/paddock/hand-edited.md", "---\ntitle: x\n---\n");
  await mc(s, who, ["list"]); await mc(s, who, ["compact"]);
  await mc(s, who, ["propose", "Blocked."], f({ subject: "a.blocked" })); await mc(s, who, ["correct", id, "Blocked."], f());
  await all(s);
});
sc("a hand-edited, planted duplicate or misplaced note is counted unreadable", async (s) => {
  await mc(s, who, ["propose", "Real."], prop("fact", "r.x", "doc", "a"));
  const [path, text] = [...s.files.entries()].find(([k]) => k.includes("/Projects/paddock/mem-"))!;
  s.plant(path.replace("/Projects/paddock/", "/Projects/other/"), text);
  s.plant(path.replace(".md", "-copy.md"), text);
  s.plant("V/Gideon/Memory/Inbox/learning.md", "# x");
  s.plant("V/Gideon/Memory/.hidden/x.md", text);
  await all(s); await mc(s, who, ["list"]);
});
sc("user actions: approve, keep one, keep both, undo, retract", async (s) => {
  const rule = idOf(await mc(s, who, ["propose", "Always", "run", "tsc."], prop("instruction", "rule.tsc", "doc", "CLAUDE.md")));
  await ua(s, "approve", rule);
  const a = idOf(await mc(s, who, ["propose", "Needs 3 GB."], prop("fact", "b.mem", "doc", "a")));
  const b = idOf(await mc(s, who, ["propose", "Needs 2 GB."], prop("fact", "b.mem", "doc", "b")));
  await ua(s, "keep", a); await all(s);
  const c = idOf(await mc(s, who, ["propose", "Port 1."], prop("fact", "c.port", "doc", "a")));
  const d = idOf(await mc(s, who, ["propose", "Port 2."], prop("fact", "c.port", "doc", "b")));
  await ua(s, "keep-both", d); await all(s);
  const e = idOf(await mc(s, who, ["propose", "Uses npm."], prop("fact", "d.pm", "doc", "a")));
  const f2 = idOf(await mc(s, who, ["propose", "Uses pnpm."], prop("fact", "d.pm", "code", "package.json:1")));
  await ua(s, "undo", f2); await all(s);
  await ua(s, "retract", e); await ua(s, "keep", e); await ua(s, "approve", e); await ua(s, "retract", e); await ua(s, "undo", e); await ua(s, "keep-both", c); await ua(s, "keep", b);
  await ua(s, "bogus", a); await ua(s, "approve", "mem-nope"); await ua(s, "approve", a, T, ""); await ua(s, "undo", a); await ua(s, "approve", c);
  await mc(s, who, ["list"], { all: "1" }); await mc(s, who, ["compact"], {}, "2027-08-01T00:00:00.000Z");
});
sc("resolving a conflict never revives a retracted partner; undo after keep leaves no orphan", async (s) => {
  const a = idOf(await mc(s, who, ["propose", "Uses npm."], prop("fact", "p.m", "doc", "a")));
  const b = idOf(await mc(s, who, ["propose", "Uses pnpm."], prop("fact", "p.m", "doc", "b")));
  const c = idOf(await mc(s, who, ["propose", "Uses yarn."], prop("fact", "p.m", "doc", "c")));
  await ua(s, "retract", a); await ua(s, "keep-both", b); await all(s); await ua(s, "retract", b);
  const d = idOf(await mc(s, who, ["propose", "Uses bun."], prop("fact", "p.m", "doc", "d")));
  await ua(s, "keep", d); await ua(s, "undo", d); await all(s); void c;
});
sc("retracting one side of a two-way conflict settles the other", async (s) => {
  const a = idOf(await mc(s, who, ["propose", "Port 1."], prop("fact", "q.port", "doc", "a")));
  await mc(s, who, ["propose", "Port 2."], prop("fact", "q.port", "doc", "b"));
  await ua(s, "retract", a); await all(s);
});
sc("verbs that are not memory verbs give the help text", async (s) => { for (const v of ["approve", "retract", "keep", "keep-both", "undo", "resolve", "", "PROPOSE"]) await mc(s, who, [v, "mem-x"]); await mc(s, who, []); });
sc("index.md and memory.yaml are refreshed for every scope", async (s) => {
  await mc(s, who, ["propose", "Vite builds it."], prop("fact", "build.tool", "code", "vite.config.ts:1"));
  for (const [p, subj] of [["Gideon app", "z.last"], ["TKNL OS", "a.first"], ["alpha", "m.mid"], ["a  b", "x.one"], ["a b", "x.two"], ["CON", "x.con"], ["con.", "x.con2"], ["اردو", "x.urdu"], ["Beta", "b.beta"]])
    await mc(s, { ...who, project: p }, ["propose", `Claim for ${p} with [link] and <b>html</b> \`code\` $x!`], f({ subject: subj, ref: "r:1" }));
  await mc(s, who, ["propose", "A global one."], f({ subject: "g.one", global: "1" }));
  await mc(s, { ...who, project: "alpha" }, ["compact"]);
});
sc("search returns the ranked envelope", async (s) => {
  await mc(s, who, ["propose", "Tauri builds need 3 GB free commit memory."], prop("fact", "build.memory", "doc", "CLAUDE.md"));
  await mc(s, who, ["search", "tauri", "build", "memory"]); await mc(s, who, ["search", "kubernetes"]); await mc(s, { ...who, project: "" }, ["search", "tauri"]);
  await mc(s, who, ["search", "tauri"], {}, "2030-01-01T00:00:00.000Z");
});
sc("compact: YAML with a conflict, a proposed rule and a stale entry", async (s) => {
  await mc(s, who, ["propose", "Vite builds the frontend."], prop("fact", "build.tool", "code", "vite.config.ts:1"));
  await mc(s, who, ["propose", "Rollup builds it."], prop("fact", "build.tool", "agent"));
  await mc(s, who, ["propose", "Say \"done\" when done: really."], prop("lesson", "report.style", "doc", "x.md"));
  await mc(s, who, ["propose", "Always use tabs."], prop("preference", "style.tabs"));
  await mc(s, who, ["propose", "Pattern one   with a line separator \u0085 and unicode ✓ اردو."], prop("pattern", "pat.one", "doc", "ref \t with   spaces"));
  await mc(s, who, ["propose", "A decision."], prop("decision", "dec.one", "test", "npm test ok"));
  await mc(s, who, ["compact"], {}, "2027-08-01T00:00:00.000Z"); await mc(s, who, ["compact"]);
});
sc("STE advice is appended and never blocks", async (s) => {
  await mc(s, who, ["propose", "Vite builds; Tauri packs."], prop("fact", "build.tool", "code", "vite.config.ts:1"));
  await mc(s, who, ["propose", "Rust packs the app."], prop("fact", "pack.tool", "code", "a.rs:1"));
  await mc(s, who, ["propose", "We spin up a server and perform the migration with robust code."], prop("fact", "ste.many", "code", "a.rs:2"));
});
sc("a freshly drawn id that is taken is drawn again", async (s) => {
  await mc(s, who, ["propose", "One."], f({ subject: "a.one" }));
  await mc(s, who, ["propose", "Two."], f({ subject: "a.two" }));
}, {}, {}, [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6]);
sc("a write error stops the command; a failed index refresh is ignored", async (s) => {
  await mc(s, who, ["propose", "One."], f({ subject: "a.one" }));
  s.ioOpts.writeError = { suffix: "index.md", message: "disk full" };
  await mc(s, who, ["propose", "Two."], f({ subject: "a.two", ref: "x:2" })); await mc(s, who, ["list"]);
  s.ioOpts.writeError = { suffix: "events.jsonl", message: "locked" };
  await mc(s, who, ["propose", "Three."], f({ subject: "a.three", ref: "x:3" })); await mc(s, who, ["list"]);
  s.ioOpts.writeError = { suffix: "README.md", message: "no readme" };
  await mc(s, who, ["propose", "Four."], f({ subject: "a.four", ref: "x:4" }));
});
sc("the log's last line decides prev; odd logs", async (s) => {
  await mc(s, who, ["propose", "One."], f({ subject: "a.one" }));
  for (const [i, log] of ["", "\n\n", "garbage", '{"hash":5}', '{"hash":null}', '{"hash":["a",null,1]}', '{"hash":{"x":1}}', '{"hash":true}', '[1]', '"s"', "null", '{"hash":"abc"}\r\n', 'x\n{"hash":"h1"}\n   \n'].entries())
    { s.plant("V/Gideon/.memory/events.jsonl", log); await mc(s, who, ["propose", `Claim ${i}.`], f({ subject: `a.log${i}`, ref: `r${i}` })); }
});
sc("unicode and long claims", async (s) => {
  await mc(s, who, ["propose", "a".repeat(100) + "😀".repeat(20) + "tail"], f({ subject: "u.long" }));
  await mc(s, who, ["propose", "اردو 😀 ✓     spaced\tout"], f({ subject: "u.mixed", ref: "r x" }));
  await mc(s, who, ["propose", "x".repeat(1999) + "é"], f({ subject: "u.max" }));
  await mc(s, who, ["list"]); await mc(s, who, ["get", "u.mixed"]); await mc(s, who, ["compact"]);
});
sc("approved write: user-approved memory lands verified; merges; upgrades", async (s) => {
  const p = (over: Record<string, unknown> = {}) => ({ type: "instruction", scope: "global", subject: "rule.x", claim: "never use the any type", source: { kind: "user", ref: "proposal:p-1" }, confidence: "high", approved_by: "user", ...over });
  const aw = (pp: unknown, vault = "V", now = T) => s.step("memoryApprovedWrite", { vault, p: pp, now }, () => memoryApprovedWrite(s.io, vault, pp as never, new Date(now), s.rng));
  await aw(p()); await aw(p()); await aw(p({ approved_by: "" })); await aw(p({ approved_by: undefined })); await aw(p({ claim: "token=abc12345" })); await aw(p(), ""); await aw(p({ type: "bogus" }));
  await aw(p({ subject: "rule.y", claim: "always run tests", source: { kind: "user", ref: "proposal:p-2" } }), "V", "2026-11-23T10:00:00.000Z");
  await aw(p({ claim: "always run the tests first", subject: "rule.y", source: { kind: "user", ref: "proposal:p-3" } }));
  await mc(s, who, ["propose", "Agent rule."], prop("instruction", "rule.agent", "doc", "chat"));
  await aw(p({ subject: "rule.agent", scope: "project:paddock", claim: "Agent rule." }));
  s.plant("V/Gideon/Memory/Global/hand.md", "---\nbad\n---\n");
  await aw(p({ subject: "rule.z" }));
});
sc("a vault whose events log has a note with every status", async (s) => {
  const n = await mc(s, who, ["propose", "Rule one."], prop("instruction", "r.one", "doc", "chat"));
  await ua(s, "approve", idOf(n));
  await mc(s, who, ["propose", "Fact."], f({ subject: "f.one" })); await mc(s, who, ["propose", "Fact."], f({ subject: "f.one", kind: "agent", ref: "" }));
  await mc(s, who, ["propose", "Rule one changed."], prop("instruction", "r.one", "user", "chat"));
  await mc(s, who, ["propose", "Inferred."], prop("fact", "f.inf", "web", "https://x"));
  await mc(s, who, ["list"], { all: "1" }); await mc(s, who, ["conflicts"]); await mc(s, who, ["compact"]); await mc(s, who, ["search", "rule fact inferred"]);
});

// ---- pure functions -----------------------------------------------------------------------------------------------------
const mem = (id: string, o: Partial<Memory> = {}): Memory => ({ id, type: "fact", scope: "project:paddock", subject: "s.k", claim: "c", status: "verified", confidence: "high",
  sources: [{ kind: "code", ref: "a.ts:1", at: T }], created: T, updated: T, last_verified: T, supersedes: [], conflicts_with: [], ...o } as Memory);
const notes: Memory[] = [
  mem("mem-1", { scope: "global", subject: "z.last", claim: "Global [x] <b> `c` !$ \\ claim" }), mem("mem-2", { scope: "global", subject: "a.first" }), mem("mem-3", { scope: "project:Gideon app", subject: "m.mid", status: "inferred", confidence: "medium", last_verified: undefined }),
  mem("mem-4", { scope: "project:TKNL OS", subject: "a.first", status: "conflicted", conflicts_with: ["mem-5", "mem-x"], last_verified: "2025-01-01T00:00:00.000Z" }),
  mem("mem-5", { scope: "project:TKNL OS", subject: "a.first", status: "conflicted", conflicts_with: ["mem-4"] }), mem("mem-6", { scope: "project:alpha", subject: "b-b", status: "superseded", superseded_by: "mem-7" }),
  mem("mem-7", { scope: "project:alpha", subject: "b-b", supersedes: ["mem-6"], sources: [{ kind: "agent", ref: "", at: T }, { kind: "user", ref: "chat   msg\n4", at: T }, { kind: "test", ref: "t", at: T }] }),
  mem("mem-8", { scope: "project:alpha", subject: "b_b", status: "retracted" }), mem("mem-9", { scope: "project:alpha", subject: "B.upper", type: "decision" }), mem("mem-10", { scope: "project:alpha", subject: "b.upper", type: "lesson", claim: "x".repeat(200) }),
  mem("mem-11", { scope: "project:alpha", subject: "pat", type: "pattern", claim: "Line sep \u0085 nel   para", sources: [{ kind: "doc", ref: "r".repeat(150), at: T }] }),
  mem("mem-12", { scope: "project:alpha", subject: "rule.a", type: "instruction", approved_by: "user" }), mem("mem-13", { scope: "project:alpha", subject: "rule.b", type: "preference", approved_by: "user", status: "proposed" }),
  mem("mem-14", { scope: "project:alpha", subject: "rule.c", type: "instruction", approved_by: "" }), mem("mem-15", { scope: "project:alpha", subject: "rule.d", type: "preference", status: "proposed" }),
  mem("mem-16", { scope: "project:alpha", subject: "x.nosrc", sources: [] }), mem("mem-17", { scope: "project:alpha", subject: "x.emptyref", sources: [{ kind: "agent", ref: "", at: T }] }),
  mem("mem-18", { scope: "project:alpha", subject: "x.baddate", last_verified: "nope", updated: "nope" }), mem("mem-19", { scope: "project:alpha", subject: "x.future", last_verified: "2099-01-01T00:00:00.000Z" }),
  mem("mem-20", { scope: "project:alpha", subject: "x.emptylv", last_verified: "" }), mem("mem-21", { scope: "project:alpha", subject: "x.wsref", sources: [{ kind: "code", ref: "a  b\t\tc", at: T }] }),
  mem("mem-22", { scope: "project:other", subject: "o.one" }), mem("mem-23", { scope: "weird", subject: "w.one" }), mem("mem-24", { scope: "project:", subject: "w.two" }),
  mem("mem-25", { scope: "project:اردو 😀", subject: "u.one", claim: "اردو 😀 ✓" }), mem("mem-26", { scope: "project:alpha", subject: "x.dup", claim: "dup" }), mem("mem-26", { scope: "project:alpha", subject: "x.dup", claim: "dup 2" }),
  mem("mem-27", { scope: "project:alpha", subject: "x.dateonly", last_verified: "2026-11-20" }),
];
const scopeSets = [["global"], ["global", "project:alpha"], ["project:Gideon app", "project:TKNL OS", "global"], [], ["project:none"], ["global", "project:alpha", "weird", "project:", "project:other", "project:اردو 😀"], ["global", "global"]];
const nows = [T, "2027-08-01T00:00:00.000Z", "nonsense", "2026-02-01"];
const indexCases = [[], notes, notes.slice(0, 3), notes.filter((m) => m.status === "superseded"), [notes[0]], notes.slice().reverse()].map((n) => ({ notes: n, out: memoryIndex(n) }));
const yamlCases = scopeSets.flatMap((scopes, i) => nows.slice(0, i < 3 ? 4 : 1).map((now) => ({ notes, scopes, now, out: memoryYaml(notes, scopes, now) })));
yamlCases.push({ notes: [], scopes: ["global"], now: T, out: memoryYaml([], ["global"], T) });

const steIn = ["It builds; it tests.", Array(26).fill("word").join(" ") + ".", Array(25).fill("word").join(" ") + ".", "We spin up a server.", "They spun up a node.", "Reach out to the user.", "Dive into the logs.", "We dove into it.", "Kick off the build.", "Kicking off now.",
  "Circle back later.", "Touch base with them.", "A seamless flow.", "A robust design.", "Cutting-edge code.", "It works effortlessly.", "Blazing-fast speed.", "A world-class tool.", "State-of-the-art design.", "A game-changing fix.",
  "We perform the migration.", "They conducted an analysis.", "It carries out the installation.", "She performs a validation.", "Vite builds the frontend.", "The build may have failed.", "It might break. It could fail.",
  "Run `perform the migration` first. Do not use `seamless; robust`.", "Unclosed `tick; here", "``", "a `b` c `d; e` f; g", "", " ", "x. y! z? w", "One.   Two!\n\nThree? Four.", Array(13).fill("word").join(" ") + ". " + Array(13).fill("word").join(" ") + ".",
  Array(26).fill("w").join(" ") + "\n" + "ok. " + Array(5).fill("w").join(" "), "Short. " + Array(26).fill("word").join(" ") + ".", "Spin  up", "spin\tup", "SPIN UP", "Seamlessly robustly", "unseamless", "seamlessness", "perform a migration", "performed an analysis of it", "carry out the installation",
  "carried out the validation", "conduct the replacement", "perform the cat", "perform the nation", "perform the ysis", "dove into", "dive into", "a.b.c. d", "end.", "end. ", "(a). b", "你好; 世界", "NOTE: seamless; ROBUST; kick-off", "reach out", "reaches out", "reaching out to", "touching base", "Touch bases"];
const steCases = steIn.map((t) => ({ in: t, out: steAdvice(t) }));

const patIn = ["## 2026-11-01 Verify clamp WIP\nFresh reviewer found NaN.\nAgents: coder/sonnet.\nGoal: x\nFiles: y\n\n## 2026-11-02 Bad\nkey sk-ant-abcdefghijk\n", "", "no heading\nat all", "preamble\n\n## 2026-01-01 A\nline", "## A\n", "## A\nl1\nl2\nl3\nl4\nl5\n",
  "## A\nl1\nl2\nl3\nl4\n", "## A\nGoal: x\nbody line", "## A\nGoal: x\nFiles: y\n", "## A\n- Goal: x\n* Files: y\n  Do: z\nreal lesson", "## A\nDo: only one\nlesson", "## A\ndone when: x\nDone When: y\nreal", "## A\nDONE WHEN : x\nReturn:y\nlast", "## A\nSkill: a\nSkill: b\nlesson", "## A\ndoes it\ngoal\nlesson",
  "## " + "T".repeat(1300) + "\nbody", "## A\n" + "x".repeat(1190), "## A\n" + "x".repeat(1196), "## A\r\nCRLF line\r\nsecond\r\n\r\n## B\r\nmore\r\n", "## A\rCR only\r## B\rx", "## A\n\n\n   \nspaced line   \n\t\n", "## 2026-11-03   Fancy: Title!! (v2) é 日本\nbody here\n", "## 日本語\nbody", "## 2026-11-03\nbody only date",
  "## A\nkey nvapi-ABCDEFGH12345678 here\nBearer abcdefghijkl12345", "## A\nbody\n ## B\nafter separator\n", "## A\nbody ## B\nx", "text ## A\nnot at line start", "### A\nno", "##A\nno", "## A\nbody\n## B\nbody2\n## C\nGoal: a\nFiles: b\n",
  "## " + "😀".repeat(40) + "\nbody", "## 2026-11-04 " + "word ".repeat(30) + "\nbody", "## ---\nbody", "## 2026-11-05 KKelvin\nbody", "## 2026-11-05 İstanbul Σ\nbody", "## Title\nbody ".repeat(3)];
const patCases = patIn.map((t) => ({ in: t, clean: cleanPatterns(t), proposals: patternProposals(t, "paddock"), other: patternProposals(t, "bad/name") }));
const names = ["Gideon", "", "CON", "con", "con.txt", "COM1", "com10", "LPT9", "lpt¹", "conin$", "CONOUT$.log", "console", "aux.a.b", "prn ", "  spaced   out  ", "..dots..", "...", "a/b", "a\\b", "a:b*c?d", "a.b.", "a".repeat(60), "a".repeat(61), "a".repeat(59) + ".", "a".repeat(58) + ". x", "😀".repeat(30), "😀".repeat(31), "a‎b‪c⁦d", "اردو", "a  b", "NUL", "x\u0001y", "TKNL OS"];
const folderCases = names.map((n) => ({ in: n, folder: projectFolder(n), dir: vaultProjectDir(n) }));

const collatePairs: [string, string][] = [];
const alphabet = ["a", "A", "b", "B", "z", "Z", "0", "9", "1", "_", "-", ".", ":", " ", "/", "*", "$", "~", "'", "(", "[", "\t", "\u0001", "q"];
for (let i = 0; i < 400; i++) { const mk = () => Array.from({ length: i % 5 }, (_, j) => alphabet[(i * 7 + j * 13 + (j * i) % 11) % alphabet.length]).join(""); collatePairs.push([mk(), Array.from({ length: (i + 2) % 5 }, (_, j) => alphabet[(i * 3 + j * 5 + (i % 13)) % alphabet.length]).join("")]); }
collatePairs.push(["a", "A"], ["A", "a"], ["ab", "Aa"], ["a-b", "ab"], ["a b", "ab"], ["10", "2"], ["a_b", "a-b"], ["project:a", "project:B"], ["x.y", "x-y"], ["x.y", "x_y"], ["a.b", "a.B"], ["", "a"], ["a", ""], ["", ""], ["mem-20261122-abc", "mem-20261122-abd"], ["Ab", "aB"], ["aB", "Ab"], ["global", "project:x"]);
const collate = collatePairs.map(([a, b]) => ({ a, b, out: Math.sign(a.localeCompare(b)) }));

const resolved: unknown[] = [];
for (const run of scenarios) resolved.push(await run()); // one at a time: Math.random is patched per step
const size1 = writeFixture("memorycli/scenarios.json", { scenarios: resolved });
const size2 = writeFixture("memorycli/pure.json", wellFormed({ help: MEMORY_HELP, readme: MEMORY_README, index: indexCases, yaml: yamlCases, ste: steCases, patterns: patCases, folders: folderCases, collate }));
console.log(`memorycli: ${resolved.length} scenarios (${(resolved as { steps: unknown[] }[]).reduce((n, s) => n + s.steps.length, 0)} steps) ${size1} bytes; pure: ${indexCases.length} index, ${yamlCases.length} yaml, ${steCases.length} ste, ${patCases.length} patterns, ${folderCases.length} folders, ${collate.length} collate ${size2} bytes`);
