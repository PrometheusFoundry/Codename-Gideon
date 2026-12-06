// Frozen TS-vs-Rust parity fixtures for src/learning.ts and src/learningio.ts. Run: npm run parity:gen
import {
  detectCorrection, failureSignals, learningPass, emptyState, setStatus, recordApplied, recordViolation, renderProposal, proposalToMemory, polarity, conflictsWith, clean, qualifies,
  type Signal, type LearningState, type LProposal,
} from "../../src/learning.ts";
import { guardPath, loadState, recordCorrection, correctionSignal, missionFinished, runPass, userApproveProposal, userRejectProposal, openProposals, appendIntake, sanitizeState, STATE_FILE } from "../../src/learningio.ts";
import { memoryCommand } from "../../src/memorycli.ts";
import type { Memory } from "../../src/memory.ts";
import { Sc } from "./sc.ts";
import { writeFixture, wellFormed } from "./util.ts";

const NOW = "2026-11-25T10:00:00.000Z";
const V = "/vault";
let n = 0;
const sig = (key: string, task: string, session: string, over: Partial<Signal> = {}): Signal => ({ id: `s${++n}`, kind: "correction", key, text: key, task, session, at: NOW, ref: `chat:${session}:${task}`, ...over });
const rule = (claim: string, over: Partial<Memory> = {}): Memory => ({ id: "mem-1", type: "instruction", scope: "global", subject: "rule.x", claim, status: "verified", confidence: "high", sources: [], created: NOW, updated: NOW, supersedes: [], conflicts_with: [], approved_by: "mubeen", ...over });
const three = (key: string, base = "") => [sig(key, base + "t1", "s1"), sig(key, base + "t2", "s2"), sig(key, base + "t3", "s3")];
const K = "never use the any type";

// ---- detectCorrection / clean --------------------------------------------------------------------------------------------------
const chat = ["Don't use the any type.", "always run the tests first", "I told you to use pnpm", "I already told you not to touch main", "I told you that we use pnpm please", "I told you", "I told you: use pnpm", "i told you,use pnpm", "use pnpm instead of npm", "Use pnpm  instead of   npm please",
  "use instead of npm", "use a instead of b", "no, that file is in src", "No. use the other one", "no!", "no, ok", "no, use pnpm instead of npm", "looks good, thanks", "never log nvapi-abcdefgh12345678", "stop the dev server", "don't do that", "stop adding console logs", "STOP ADDING LOGS",
  "stop ing", "stop running now", "stop the running", "stop running_x", "stop it", "never commit without asking me", "never ask", "never ask me", "never ask me twice", "Never   ask\u00a0me\u2003twice  ", "don't use the any type in TypeScript please", "dont use the any type", "do not use the any type", "DO NOT use the any type",
  "always use tabs", "Always use tabs!", "always, use tabs here", "please never use the any type in TypeScript, thanks", "never use the any type in TypeScript, I said this before", "never use the any type in TypeScript!", "No, never use the any type in TypeScript again.", "always run the tests, then commit",
  "never do this. Always do that", "never do this thing; do that", "never do this thing - ok", "never do this thing, please", "never do this thing, thanks, again.", "never do this thing again!!", "never do this thing, ok okay thanks", "never do this thing, like so", "never do this thing, okayx", "never do this thing, remember it", "never do this thing,I said",
  "don't ever use the any type", "I told you never to use the any type.", "never use the any type 3.5 times", "never use the any... type here", "never use e.g. any type", "", " ", "no", "no,", "no, a", "no, abc", "ok", "😀 never use the any type", "never use the any type 😀", "اردو never do this thing", "never ا ب ج",
  "never\tdo\nthis thing", "\u00a0never do this thing\u2003", "NEVER do THIS thing", "Never do this thing, You should know", "never do this thing, we agreed", "never do this thing,I'm sure", "never do this thing, i've said it", "never do this thing, thank you", "Never. Do. This.", "never do this thing?", "never do this thing ?!", "never do this thing, please, thanks, again, ok.",
  "use X instead of Y then use Z instead of W", "Use  a  instead of b instead of c", "use a instead of", "use a instead of ", "token=abc12345 never log it", "no, please use pnpm", "please use pnpm instead of npm", "please, never do this thing", "no please never do this thing", "no, no, never do this thing"];
const detect = chat.map((t) => ({ in: t, out: detectCorrection(t) }));
const cleanIn = ["ne\u200bver \u202esay\u2066 hi", "key nvapi-abcdefgh12345678 x", "token=abc12345 and password=hunter2", "a\u0000b\u007fc\u001fd", "  spaced \n\t out  ", "", "Bearer abcdefghijkl12345", "اردو 😀 ✓", "\ufeffbom", "x\u2028y\u2029z", "sk-" + "a".repeat(20) + " eyJabcdefgh.abcdefgh.abcdefgh", "-----BEGIN PRIVATE KEY-----"]; // check:allow-secret (fake test inputs)
const cleaned = cleanIn.map((t) => ({ in: t, out: clean(t) }));

// ---- failureSignals ------------------------------------------------------------------------------------------------------------
const rv = (extra: Record<string, unknown>) => ({ kind: "review", mission: "m", ts: "t", ...extra });
const mi = (extra: Record<string, unknown>) => ({ kind: "mission", mission: "m", ...extra });
const rows: unknown[][] = [
  [{ kind: "review", mission: "m1", ts: "2026-11-20T01:00:00Z", role: "reviewer", findings: { blocking: 1, important: 0, minor: 0 }, reasons: ["missing tests"] },
    { kind: "review", mission: "m2", ts: "2026-11-21T01:00:00Z", role: "reviewer", findings: { blocking: 0, important: 0, minor: 2 } },
    { kind: "mission", mission: "m3", ts: "2026-11-22T01:00:00Z", role: "coder", gate_exit: 1 }],
  [{ blocking: "2" }, { blocking: "abc" }, { blocking: true }, { blocking: null }, { blocking: [3] }, { blocking: [1, 2] }, { blocking: "0x10" }, { blocking: " 5 " }, { blocking: "" }, { blocking: "-1" }, { blocking: "1e3" }, { blocking: "Infinity" }, { blocking: "inf" }, { blocking: {} }, { blocking: "0b11" }, { blocking: "1_0" }, { blocking: ".5" }, { blocking: "5." }, { blocking: "+3" }]
    .map((findings) => rv({ findings })).concat([rv({ findings: "blocking" }), rv({ findings: 5 }), rv({ findings: null }), rv({ findings: [] })]),
  ["FAILED", "rejected by user", "blocked", "pass", ["fail"], 5, null, " fail", "Fail", { v: 1 }, "failure then pass", "REJECT", "Blocker"].map((verdict, i) => mi({ mission: `v${i}`, verdict })),
  [mi({ gate_exit: 0 }), mi({ gate_exit: -1 }), mi({ gate_exit: "1" }), mi({ gate_exit: 2, reasons: ["a", "b", "token=abc12345", "  ", 5, null, ["x", "y"], { z: 1 }, "A".repeat(400)] }), { kind: "mission", gate_exit: 1 },
    mi({ mission: "", gate_exit: 1, session: "", ts: "2026-11-22T01:00:00Z" }), mi({ gate_exit: 1, session: "sess", ts: 5, role: "r\u200b" }), mi({ gate_exit: 1, ts: "2026-11-22T01:00:00Z", reasons: [] }), mi({ gate_exit: 1, reasons: "text" }),
    mi({ mission: "nvapi-abcdefgh12345678", gate_exit: 1 }), mi({ gate_exit: 1, role: "sk-" + "a".repeat(20) }), { kind: "other", gate_exit: 1 }, { kind: "review" }, mi({ gate_exit: 1, ts: null, session: null })],
  [null, 5, "x", [], [{ kind: "review", findings: { blocking: 1 } }], {}, mi({ gate_exit: 1 })],
  [],
];
const failCases = rows.map((r) => { let i = 0; return { rows: r, out: failureSignals(r as never, () => `sig-f-${++i}`) }; });
const failDefault = rows.slice(0, 2).map((r) => ({ rows: r, out: failureSignals(r as never) }));

// ---- polarity / conflictsWith -------------------------------------------------------------------------------------------------------------
const ruleTexts = ["never use pnpm", "Always use pnpm.", "you should always use pnpm", "we must use pnpm", "must use pnpm", "should use pnpm", "avoid pnpm", "stop using pnpm", "don't use pnpm", "dont use pnpm", "do not use pnpm", "ensure pnpm", "use pnpm", "pnpm is fine", "", "Never  use\tpnpm!", "never", "never ", "always use", "you never use pnpm", "we should never use pnpm", "YOU SHOULD NEVER USE PNPM", "must never use pnpm", "should must use pnpm", "use pnpm instead of npm", "always run the type check first", "never run the type check first"];
const polCases = ruleTexts.map((r) => ({ in: r, out: polarity(r) }));
const approvedSets: Memory[][] = [[], [rule("Always use pnpm.")], [rule("never use pnpm"), rule("always run tests", { id: "mem-2" })], [rule("always use pnpm", { status: "retracted" })], [rule("always use pnpm", { type: "preference" })], [rule("always use pnpm", { id: "mem-9", status: "proposed" }), rule("always use pnpm", { id: "mem-10" })]];
const conflictCases = approvedSets.flatMap((approved) => ruleTexts.slice(0, 14).map((r) => ({ rule: r, approved, out: conflictsWith(r, approved)?.id ?? null })));

// ---- learningPass --------------------------------------------------------------------------------------------------------------------
type PassIn = { state: LearningState; signals: Signal[]; approved: Memory[]; now: string };
const passIns: PassIn[] = [];
const P = (state: LearningState, signals: Signal[], approved: Memory[] = [], now = NOW) => passIns.push({ state, signals, approved, now });
P(emptyState(), [sig(K, "t1", "s1")]);
P(emptyState(), [sig(K, "t1", "s1"), sig(K, "t2", "s1"), sig(K, "t3", "s1")]);
P(emptyState(), [sig("k", "t1", "s1"), sig("k", "t1", "s1"), sig("k", "t1", "s2")]);
P(emptyState(), three(K));
P(emptyState(), three("never use pnpm"), [rule("Always use pnpm.")]);
P(emptyState(), Array.from({ length: 7 }, (_, i) => three(`never do thing ${i}`)).flat());
P(emptyState(), [...three("a"), sig("self", "t1", "s1", { kind: "self-assessment", key: "" }), sig("self", "t2", "s2", { kind: "self-assessment", key: "" }), sig("sa", "t1", "s1", { kind: "self-assessment" }), sig("sa", "t2", "s2", { kind: "self-assessment" }), sig("sa", "t3", "s3", { kind: "self-assessment" })]);
P(emptyState(), [sig("k", "t1", "s1", { kind: "failure", text: "missing tests" }), sig("k", "t2", "s2", { kind: "failure", text: "missing tests" }), sig("k", "t3", "s3", { kind: "failure", text: "missing tests" })]);
P(emptyState(), [sig("bad", "t1", "s1", { text: "token=abc12345 never log it" }), sig("bad2", "t1", "s1", { key: "sk-" + "a".repeat(20) }), sig("bad3", "t1", "s1", { ref: "Bearer abcdefghijkl12345" }), ...three("ok")]);
P(emptyState(), [{ ...sig(K, "t1", "s1"), id: "dup" }, { ...sig(K, "t2", "s2"), id: "dup" }, ...three("zz")]);
P(emptyState(), three(K), [], "2026-12-31T23:59:59.999Z");
const afterRaise = learningPass(emptyState(), three(K), [], NOW).state;
P(afterRaise, [sig(K, "t4", "s4")]); // existing open proposal gets more evidence
P(setStatus(afterRaise, afterRaise.proposals[0].id, "approved"), [sig(K, "t4", "s4")]);
const rejected = setStatus(afterRaise, afterRaise.proposals[0].id, "rejected");
P(rejected, [sig(K, "t4", "s4")]);
P(rejected, [sig(K, "t4", "s4"), sig(K, "t5", "s5"), sig(K, "t6", "s6")]);
P(rejected, [sig(K, "t4", "s4"), sig(K, "t5", "s5")]);
const numericKeys = learningPass(emptyState(), [...three("404"), ...three("500"), ...three("b key")], [], NOW).state;
P(numericKeys, []);
P(setStatus(setStatus(setStatus(numericKeys, numericKeys.proposals[0].id, "rejected"), numericKeys.proposals[1].id, "rejected"), numericKeys.proposals[2].id, "rejected"), [sig("404", "t9", "s9")]);
let viol = emptyState();
viol = recordViolation(viol, "mem-1", "t1", "s1", NOW); P(viol, [], [rule("always use pnpm")]);
viol = recordViolation(viol, "mem-1", "t2", "s2", NOW); P(viol, [], [rule("always use pnpm")]); P(viol, [], []);
viol = recordViolation(recordViolation(viol, "42", "t1", "s1", NOW), "42", "t2", "s2", NOW); viol = recordViolation(recordViolation(viol, "7", "t1", "s1", NOW), "7", "t2", "s2", NOW); P(viol, [], [rule("always use pnpm"), rule("never x", { id: "42" })]);
P(viol, [], [], "2027-01-01T00:00:00.000Z");
const withRetire = learningPass(viol, [], [rule("always use pnpm")], NOW);
P(withRetire.state, [], [rule("always use pnpm")]);
P(setStatus(withRetire.state, withRetire.retire[0].id, "rejected"), [], [rule("always use pnpm")]);
P(recordApplied(recordApplied(emptyState(), "mem-1"), "mem-1"), []);
P({ ...emptyState(), missions: 4 }, three("m")); P({ ...emptyState(), suppressed: { "x y": 2, "3": 1 } }, three("x y"));
P(emptyState(), [...three(K), ...three("never use pnpm", "p")], [rule("Always use pnpm."), rule("never use the any type", { id: "mem-3" }), rule("always use the any type", { id: "mem-4" })]);
P(emptyState(), three("😀 never emoji"), [], "2026-11-25T10:00:00Z"); P(emptyState(), three("اردو rule"), [], NOW);
P(emptyState(), [...three("a"), ...three("b"), ...three("c"), ...three("d"), ...three("e")].concat(three("f")));
const full = learningPass(emptyState(), Array.from({ length: 5 }, (_, i) => three(`never do thing ${i}`)).flat(), [], NOW).state;
P(full, [...three("never do thing 99")]); P(full, [...three("never do thing 0", "x")]);
const passCases = passIns.map((c, i) => {
  const custom = i % 3 !== 0;
  let k = 0;
  const r = custom ? learningPass(c.state, c.signals, c.approved, c.now, () => `id-${++k}`) : learningPass(c.state, c.signals, c.approved, c.now);
  return { ...c, customIds: custom, out: r };
});
const swr = { ...afterRaise, proposals: [{ ...afterRaise.proposals[0], key: "__proto__" }] };
const ops = [
  ...passIns.slice(0, 3).map((c) => ({ state: c.state, op: "recordApplied", args: ["mem-1"], out: recordApplied(c.state, "mem-1") })),
  { state: viol, op: "recordApplied", args: ["42"], out: recordApplied(viol, "42") }, { state: viol, op: "recordApplied", args: ["new"], out: recordApplied(viol, "new") },
  { state: viol, op: "recordViolation", args: ["mem-1", "t9", "s9", NOW], out: recordViolation(viol, "mem-1", "t9", "s9", NOW) }, { state: viol, op: "recordViolation", args: ["99", "t9", "s9", NOW], out: recordViolation(viol, "99", "t9", "s9", NOW) },
  { state: afterRaise, op: "setStatus", args: [afterRaise.proposals[0].id, "approved"], out: setStatus(afterRaise, afterRaise.proposals[0].id, "approved") },
  { state: afterRaise, op: "setStatus", args: [afterRaise.proposals[0].id, "rejected"], out: setStatus(afterRaise, afterRaise.proposals[0].id, "rejected") },
  { state: afterRaise, op: "setStatus", args: ["nope", "rejected"], out: setStatus(afterRaise, "nope", "rejected") },
  { state: rejected, op: "setStatus", args: [rejected.proposals[0].id, "approved"], out: setStatus(rejected, rejected.proposals[0].id, "approved") },
  { state: swr, op: "setStatus", args: [afterRaise.proposals[0].id, "rejected"], out: setStatus(swr, afterRaise.proposals[0].id, "rejected") },
];
const ev = (task: string, session: string) => ({ task, session, ref: "" });
const qual = [[], [ev("a", "x")], [ev("a", "x"), ev("a", "x")], [ev("a", "x"), ev("a", "x"), ev("b", "y")], [ev("a", "x"), ev("a", "x"), ev("a", "x")], [ev("a", "x"), ev("b", "x"), ev("c", "x")], [ev("a", "x"), ev("a", "y"), ev("a", "z")], [ev("a", "x"), ev("b", "y"), ev("c", "z"), ev("d", "w")]]
  .map((e) => ({ ev: e, out: qualifies(e) }));

// ---- render / proposalToMemory ----------------------------------------------------------------------------------------------------------------
const raised = learningPass(emptyState(), three(K), [], NOW).raise[0];
const lp = (o: Partial<LProposal>): LProposal => ({ ...raised, ...o });
const renderIn: LProposal[] = [raised, lp({ kind: "retire", target: "mem-1", rule: "always use pnpm", key: "retire:mem-1" }), lp({ rule: "use key nvapi-abcdefgh12345678" }), lp({ id: "bad id" }), lp({ id: "../x" }), lp({ id: "a".repeat(61) }), lp({ id: "a".repeat(62) }), lp({ id: "-a" }), lp({ id: "ID-OK-1" }),
  lp({ rule: "md [link](x) <b>html</b> `code` $x! \\ and\nnewline\u200b zero" }), lp({ rule: "x".repeat(400) }), lp({ evidence: [] }), lp({ evidence: [{ task: "t".repeat(200), session: "s".repeat(200), ref: "r".repeat(300) }] }), lp({ evidence: [{ task: "token=abc12345", session: "s", ref: "r" }] }),
  lp({ key: "Bearer abcdefghijkl12345" }), lp({ target: "sk-" + "a".repeat(20), kind: "retire" }), lp({ kind: "retire", target: undefined }), lp({ kind: "retire", target: "t".repeat(100) }), lp({ rule: "اردو 😀 ✓ rule" }), lp({ status: "approved", created: "2026-01-01" }), lp({ evidence: [{ task: "a[b]", session: "c<d>", ref: "e`f`" }] })];
const renderCases = renderIn.map((p) => ({ p, out: renderProposal(p) }));
const approvers = ["mubeen", "", "  ", " user ", "u".repeat(150), "اردو", "\u00a0x\u00a0", "😀".repeat(60)];
const ptmIn: LProposal[] = [raised, lp({ kind: "retire", target: "mem-1" }), lp({ rule: "token=abc12345" }), lp({ key: "UPPER case! key" }), lp({ key: "---" }), lp({ key: "" }), lp({ key: "a".repeat(100) }), lp({ key: "اردو" }), lp({ key: "x y z", rule: "ne\u200bver  do\tthis" }), lp({ id: "p-9", rule: "key nvapi-abcdefgh12345678 inside" }), lp({ key: "a-b_c.d" }), lp({ key: "-lead-and-trail-" })];
const ptmCases = ptmIn.flatMap((p) => approvers.slice(0, p === raised ? 8 : 2).map((by) => ({ p, by, out: proposalToMemory(p, by) })));

// ---- sanitizeState / guardPath --------------------------------------------------------------------------------------------------------------
const gp = { id: "p-1", kind: "raise", status: "open", created: "x", key: "k", rule: "r", evidence: [{ task: "t", session: "s", ref: "r" }] };
const gs = (i: number, over: Record<string, unknown> = {}) => ({ id: `x${i}`, kind: "correction", key: "k", text: "k", task: `t${i}`, session: "s", at: NOW, ref: "r", ...over });
const rawStates: unknown[] = [
  null, 5, "x", [], {}, { signals: "no", proposals: 5 }, { proposals: [null, 5, { ...gp, status: "bogus" }, { ...gp, id: "../x" }, gp, { ...gp, id: "p-2", target: "mem-1", kind: "retire" }, { ...gp, id: "p-3", target: null }, { ...gp, id: "p-4", target: "bad id" }, { ...gp, id: "p-5", evidence: [1] }, { ...gp, id: "p-6" }, { ...gp, id: "p-7", rule: "r".repeat(2001) }, { ...gp, id: "p-8", rule: "r".repeat(2000) }, { ...gp, id: "p-9", kind: "other" }] },
  { signals: [null, 5, ...Array.from({ length: 520 }, (_, i) => gs(i))] }, { signals: [gs(1, { kind: "bogus" }), gs(2, { id: "bad id" }), gs(3, { text: "t".repeat(601) }), gs(4, { text: "t".repeat(600) }), gs(5, { at: 5 }), gs(6, { id: "a:b._-" }), gs(7, { id: ".a" }), gs(8, { kind: "self-assessment", key: "" }), gs(9), gs(10, { text: "😀".repeat(300) }), gs(11, { text: "😀".repeat(301) })] },
  { proposals: Array.from({ length: 230 }, (_, i) => ({ ...gp, id: `p${i}` })) },
  { suppressed: { a: 2, b: "x", c: -1, d: 1.5, e: 0, "42": 3, "7": 1, "x y": 2, __proto__x: 1, ["k".repeat(601)]: 1, ["k".repeat(600)]: 4, f: null, g: true, h: 1e21, i: -0 } }, JSON.parse('{"suppressed":{"__proto__":3,"ok":1}}'),
  { applied: { "mem-1": { applied: 1, violated: "nope" }, bad: null, "mem 2": { applied: 1 }, "3": { applied: 2, violated: [{ task: "t", session: "s", at: "a" }, { task: 1 }, null] }, "mem-4": { applied: -1, violated: [] }, "mem-5": { applied: 1.5 }, "mem-6": { applied: "2", violated: Array.from({ length: 60 }, (_, i) => ({ task: `t${i}`, session: "s", at: "a" })) }, "mem-7": [], "mem-8": { applied: 7, violated: [{ task: "t", session: "s", at: "a" }] } } },
  { suppressed: Object.fromEntries(Array.from({ length: 520 }, (_, i) => [`k${i}`, 1])) }, { applied: Object.fromEntries(Array.from({ length: 520 }, (_, i) => [`m${i}`, { applied: 1, violated: [] }])) },
  { missions: -3 }, { missions: 4 }, { missions: 2.5 }, { missions: "5" }, { missions: 0 }, { missions: null }, { missions: 1e21 },
];
const sanitizeCases = rawStates.map((raw) => ({ raw, out: sanitizeState(raw) }));
const gpIn: [string, string][] = [[V, `${V}/Gideon/Proposals/a.md`], [V, `${V}/Other/a.md`], [V, `${V}/Gideon/../x.md`], [V, "/etc/passwd"], [V, `${V}x/Gideon/a.md`], [V + "/", `${V}/Gideon/a.md`], [V + "//", `${V}/Gideon/a.md`], [V + "\\", `${V}/Gideon/a.md`],
  ["", "/Gideon/a.md"], ["", "Gideon/a.md"], [V, `${V}/Gideon/a\u0001.md`], [V, `${V}/Gideon/a\u007f.md`], [V, `${V}/Gideon/..`], [V, `${V}/Gideon/a/..`], [V, `${V}/Gideon/a/../b`], [V, `${V}/Gideon/..a/b`], [V, `${V}/Gideon/a..b`], [V, `${V}/Gideon/a\\..\\b`], [V, `${V}/Gideon/`], [V, `${V}/Gideon`],
  ["C:\\Users\\v", "C:\\Users\\v/Gideon/a.md"], ["C:\\Users\\v\\", "C:\\Users\\v/Gideon/a.md"], ["C:\\Users\\v", "C:\\Users\\v\\Gideon\\a.md"], [V, `${V}/Gideon/...`], [V, `${V}/gideon/a.md`], [V, `${V}/Gideon/日本/😀.md`], [V, `${V}/Gideon/a\n.md`]];
const guardCases = gpIn.map(([vault, path]) => { try { return { vault, path, out: { ok: guardPath(vault, path) } }; } catch (e) { return { vault, path, out: { error: (e as Error).message } }; } });

// ---- learningio scenarios ---------------------------------------------------------------------------------------------------------------------
const scenarios: (() => Promise<unknown>)[] = [];
const sc = (name: string, body: (s: Sc) => Promise<void>, initial: Record<string, string> = {}, io = {}, prefix: number[] = []) => { const s = new Sc(name, initial, io, prefix); scenarios.push(async () => { await body(s); return s.done(); }); };
const who = { vault: V, project: "gideon", by: "coder", session: "s1" };
const mc = (s: Sc, pos: string[], flags: Record<string, string> = {}, now = NOW) => s.step("memoryCommand", { who, pos, flags, now }, () => memoryCommand(s.io, who, pos, flags, new Date(now), s.rng));
const AP = (s: Sc, id: string, edited?: string, now = NOW, vault = V) => s.step("userApproveProposal", { vault, id, ...(edited !== undefined ? { edited } : {}), now }, () => userApproveProposal(s.io, vault, id, edited, new Date(now)));
const RJ = (s: Sc, id: string, vault = V) => s.step("userRejectProposal", { vault, id }, () => userRejectProposal(s.io, vault, id));
const LS = (s: Sc, vault = V) => s.step("loadState", { vault }, () => loadState(s.io, vault));
const RC = (s: Sc, text: string, task: string, session: string, vault = V, now = NOW) => s.step("recordCorrection", { vault, text, task, session, now }, () => recordCorrection(s.io, vault, text, task, session, new Date(now)));
const RP = (s: Sc, outcomes: Record<string, unknown>[], vault = V, now = NOW) => s.step("runPass", { vault, outcomes, now }, () => runPass(s.io, vault, outcomes, new Date(now)));
const MF = (s: Sc, outcomes: string | null, vault = V, now = NOW) => s.step("missionFinished", { vault, outcomes, now }, () => missionFinished(s.io, vault, async () => { if (outcomes === null) throw new Error("io"); return outcomes; }, new Date(now)));
const OP = (s: Sc, vault = V) => s.step("openProposals", { vault }, () => openProposals(s.io, vault));
const seed = (s: Sc, key = K) => {
  const r = learningPass(emptyState(), [sig(key, "t1", "s1"), sig(key, "t2", "s2"), sig(key, "t3", "s3")], [], NOW);
  s.plant(`${V}/${STATE_FILE}`, JSON.stringify(r.state));
  return r.raise[0];
};

sc("approve writes a verified instruction, an event row and the proposal note", async (s) => {
  const p = seed(s);
  await OP(s); await AP(s, p.id); await AP(s, p.id); await RJ(s, p.id); await AP(s, "nope"); await RJ(s, "nope"); await LS(s);
  await mc(s, ["list"]); await mc(s, ["search", "any", "type"]); await mc(s, ["compact"]); await OP(s);
});
sc("approving changes the next mission: the claim is in the recall pack", async (s) => {
  const p = seed(s, "always run the type check before reporting");
  await mc(s, ["search", "type", "check", "the", "router"]); await AP(s, p.id); await mc(s, ["search", "type", "check", "the", "router"]);
});
sc("edit before approving is validated", async (s) => {
  const p = seed(s);
  await AP(s, p.id, "use key nvapi-abcdefgh12345678"); await AP(s, p.id, "   "); await AP(s, p.id, ""); await AP(s, p.id, "token=abc12345 x");
  await mc(s, ["list"]); await AP(s, p.id, "never   use the any\ttype in tests\u200b"); await mc(s, ["list"]);
});
sc("an edit that contradicts an approved rule is refused", async (s) => {
  const a = seed(s, "always run the type check first");
  await AP(s, a.id);
  const st = (await LS(s)).ok;
  const extra = (id: string, key: string) => ({ id, kind: "raise", status: "open", created: "x", key, rule: key, evidence: [] });
  s.plant(`${V}/${STATE_FILE}`, JSON.stringify({ ...st, proposals: [...st.proposals, extra("p-2", "other thing here"), extra("p-3", "third thing here")] }));
  await AP(s, "p-2", "never run the type check first"); await AP(s, "p-2", "never run the type check first, ok"); await AP(s, "p-3", "always run the type check first"); await AP(s, "p-3", "never use the any type"); await LS(s);
});
sc("reject suppresses the proposal until evidence doubles", async (s) => {
  const p = seed(s);
  await RJ(s, p.id); await mc(s, ["list"]); await LS(s); await OP(s); await AP(s, p.id);
  await RC(s, "never use the any type", "t4", "s4"); await RP(s, []);
});
sc("a retire proposal approves through retract", async (s) => {
  const p = seed(s);
  await AP(s, p.id);
  const id = (await mc(s, ["list"])).ok.split("  ")[0];
  const st = (await LS(s)).ok;
  st.applied[id] = { applied: 3, violated: [{ task: "t1", session: "s1", at: "a" }, { task: "t2", session: "s2", at: "b" }] };
  s.plant(`${V}/${STATE_FILE}`, JSON.stringify(st));
  const r = await RP(s, []);
  const rid = r.ok.retire[0].id;
  await AP(s, rid, "edited"); await AP(s, rid); await mc(s, ["list"], { all: "1" }); await AP(s, rid); await LS(s); await RP(s, []);
});
sc("retire proposals with a missing or retracted target are refused", async (s) => {
  const p = seed(s);
  await AP(s, p.id);
  const st = (await LS(s)).ok;
  const retire = { id: "ret-1", kind: "retire", status: "open", created: "x", key: "retire:mem-nope", rule: "r", evidence: [], target: "mem-nope" };
  s.plant(`${V}/${STATE_FILE}`, JSON.stringify({ ...st, proposals: [...st.proposals, retire, { ...retire, id: "ret-2", target: undefined }, { ...retire, id: "ret-3", status: "approved" }] }));
  await AP(s, "ret-1"); await AP(s, "ret-2"); await AP(s, "ret-3"); await RJ(s, "ret-1"); await LS(s);
});
sc("intake records a high correction, ignores chatter; the 5th mission runs the pass", async (s) => {
  for (const text of ["thanks, looks good", "Don't use the any type", "no, that is in src"]) await s.step("correctionSignal", { text, task: "t", session: "s", at: NOW }, async () => correctionSignal(text, "t", "s", NOW));
  await RC(s, "Don't use the any type", "t1", "s1"); await RC(s, "hello", "t2", "s1"); await RC(s, "no, that file is in src", "t2", "s1"); await RC(s, "Don't use the any type", "t1", "s1", ""); await LS(s);
  const rows = ["m1", "m2", "m3"].map((m, i) => JSON.stringify({ kind: "review", mission: m, ts: `2026-11-2${i}T01:00:00Z`, role: "reviewer", findings: { blocking: 1, important: 0, minor: 0 }, reasons: ["missing tests"] })).join("\n");
  for (let i = 0; i < 4; i++) await MF(s, rows);
  await LS(s); await MF(s, rows); await LS(s); await MF(s, null); await MF(s, rows, ""); await OP(s);
  const odd = "garbage\n\n[1]\n5\nnull\n" + rows.replace(/\n/g, "\r\n");
  for (let i = 0; i < 4; i++) await MF(s, odd);
  await MF(s, odd); await LS(s);
});
sc("the 5th mission with no outcomes, a broken state file and odd rows", async (s) => {
  for (let i = 0; i < 5; i++) await MF(s, "");
  await LS(s);
  s.plant(`${V}/${STATE_FILE}`, "{broken");
  await MF(s, ""); await RC(s, "never use the any type here", "t", "s"); await LS(s); await OP(s); await RP(s, []); await AP(s, "x"); await RJ(s, "x");
  s.plant(`${V}/${STATE_FILE}`, "  \n ");
  await LS(s); await MF(s, ""); await LS(s);
  s.plant(`${V}/${STATE_FILE}`, "\ufeff{}"); await LS(s);
  s.plant(`${V}/${STATE_FILE}`, JSON.stringify({ missions: 9 })); await MF(s, '{"kind":"mission","mission":"mx","gate_exit":1}\n'.repeat(3)); await LS(s);
});
sc("a correction that contradicts an approved rule records a violation; two tasks raise a retire proposal", async (s) => {
  const p = seed(s, "always run the type check first");
  await AP(s, p.id);
  await RC(s, "never run the type check first", "t1", "s1"); await LS(s); await RC(s, "never run the type check first", "t2", "s2"); const r = await RP(s, []);
  await OP(s); await AP(s, r.ok.retire[0].id); await mc(s, ["list"], { all: "1" }); await LS(s);
});
sc("recorded corrections leave memory writable: Inbox notes are not memory notes", async (s) => {
  for (const [t, ss] of [["t1", "s1"], ["t2", "s2"], ["t3", "s3"]]) await RC(s, "never use the any type in TypeScript", t, ss);
  await mc(s, ["list"]);
  for (let i = 0; i < 5; i++) await MF(s, "");
  await RP(s, []);
  const open = (await OP(s)).ok;
  await AP(s, open[0].id); await mc(s, ["search", "TypeScript", "any", "type"]); await mc(s, ["list"]);
});
sc("failure outcomes become proposals through runPass", async (s) => {
  const rowsIn = [1, 2, 3].map((i) => ({ kind: "review", mission: `m${i}`, ts: `2026-11-2${i}T01:00:00Z`, role: "reviewer", session: `s${i}`, findings: { blocking: 1 }, reasons: ["missing tests", "token=abc12345", "needs more evidence"] }));
  await RP(s, rowsIn); await RP(s, rowsIn); await LS(s); await OP(s); await RP(s, [...rowsIn, { kind: "mission", mission: "m9", ts: "2026-11-29T01:00:00Z", gate_exit: 3 }], V, "2026-12-01T00:00:00.000Z");
  const open = (await OP(s)).ok; await AP(s, open[0].id); await RJ(s, open[1].id); await LS(s);
});
sc("every write stays under Gideon: a vault with a trailing slash is refused", async (s) => {
  const p = seed(s);
  s.plant(`/vault//${STATE_FILE}`, s.files.get(`${V}/${STATE_FILE}`)!);
  await RC(s, "never use the any type", "t1", "s1", "/vault/"); await RP(s, [], "/vault/"); await AP(s, p.id, undefined, NOW, "/vault/"); await RJ(s, p.id, "/vault/"); await MF(s, "", "/vault/"); await LS(s, "/vault/");
});
sc("appendIntake: redacted, Markdown-safe, one line per signal, header once", async (s) => {
  const sigs = [sig("k", "t1", "s1", { text: "token=abc12345 and [link](x) <b>x</b> `c` $m \\ back\nnewline\ttab", task: "task [x]", session: "sess <y>" }), sig("k", "t".repeat(100), "s".repeat(100), { text: "x".repeat(400) }), sig("k", "😀".repeat(50), "اردو", { text: "😀".repeat(200) }), sig("k", "t", "s", { text: "Bearer abcdefghijkl12345 ok" })];
  await s.step("appendIntake", { vault: V, sigs, date: "2026-11-25" }, () => appendIntake(s.io, V, sigs, "2026-11-25"));
  await s.step("appendIntake", { vault: V, sigs: sigs.slice(0, 1), date: "2026-11-25" }, () => appendIntake(s.io, V, sigs.slice(0, 1), "2026-11-25"));
  await s.step("appendIntake", { vault: V, sigs: [], date: "2026-11-26" }, () => appendIntake(s.io, V, [], "2026-11-26"));
});
sc("a write error and a read error surface from the learning calls", async (s) => {
  const p = seed(s);
  s.ioOpts.writeError = { suffix: "learning-state.json", message: "locked" }; await AP(s, p.id); await RJ(s, p.id); await RC(s, "never use the any type", "t9", "s9"); await RP(s, []);
  delete s.ioOpts.writeError; s.ioOpts.readError = { suffix: "learning-state.json", message: "denied" }; await LS(s); await OP(s); await MF(s, ""); await RJ(s, p.id);
  delete s.ioOpts.readError; s.ioOpts.listError = "list failed"; await AP(s, p.id); await RC(s, "never use the any type", "t9", "s9"); await RP(s, []);
  delete s.ioOpts.listError; s.ioOpts.writeError = { suffix: "events.jsonl", message: "no log" }; await AP(s, p.id); await LS(s);
  delete s.ioOpts.writeError; await AP(s, p.id); await LS(s);
});

const resolved: unknown[] = [];
for (const run of scenarios) resolved.push(await run());
const size1 = writeFixture("learning/pure.json", wellFormed({ detect, cleaned, failCases, failDefault, polCases, conflictCases, passCases, ops, qual, renderCases, ptmCases, sanitizeCases, guardCases }));
const size2 = writeFixture("learning/scenarios.json", { scenarios: resolved });
console.log(`learning: ${detect.length} detect, ${cleaned.length} clean, ${failCases.length + failDefault.length} failure sets, ${polCases.length} polarity, ${conflictCases.length} conflicts, ${passCases.length} passes, ${ops.length} ops, ${renderCases.length} render, ${ptmCases.length} toMemory, ${sanitizeCases.length} sanitize, ${guardCases.length} guard; ${resolved.length} scenarios (${(resolved as { steps: unknown[] }[]).reduce((k, x) => k + x.steps.length, 0)} steps); ${size1} + ${size2} bytes`);
