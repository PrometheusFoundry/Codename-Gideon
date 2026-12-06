import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { guardPath, loadState, recordCorrection, correctionSignal, missionFinished, runPass, userApproveProposal, userRejectProposal, STATE_FILE, proposalPath } from "../src/learningio.ts";
import { memoryAll, type MemoryIo } from "../src/memorycli.ts";
import { recall, packText } from "../src/recall.ts";
import { learningPass, emptyState, type Signal } from "../src/learning.ts";

const V = "/vault", NOW = new Date("2026-11-25T10:00:00.000Z");
function fakeIo() {
  const files = new Map<string, string>(), writes: string[] = [];
  const io: MemoryIo = {
    list: async (root) => [...files.keys()].filter((k) => k.startsWith(root + "/") && k.endsWith(".md")).map((k) => k.slice(root.length + 1)),
    read: async (p) => files.get(p) ?? "",
    write: async (p, t) => { writes.push(p); files.set(p, t); },
  };
  return { io, files, writes };
}
const sig = (key: string, task: string, session: string): Signal => ({ id: `${task}${session}${key}`, kind: "correction", key, text: key, task, session, at: NOW.toISOString(), ref: `chat:${session}:${task}` });
async function seed(f: ReturnType<typeof fakeIo>, key = "never use the any type") {
  const r = learningPass(emptyState(), [sig(key, "t1", "s1"), sig(key, "t2", "s2"), sig(key, "t3", "s3")], [], NOW.toISOString());
  f.files.set(`${V}/${STATE_FILE}`, JSON.stringify(r.state));
  return r.raise[0];
}

test("guardPath keeps writes inside <vault>/Gideon/", () => {
  assert.equal(guardPath(V, `${V}/Gideon/Proposals/a.md`), `${V}/Gideon/Proposals/a.md`);
  for (const bad of [`${V}/Other/a.md`, `${V}/Gideon/../x.md`, `/etc/passwd`, `${V}x/Gideon/a.md`]) assert.throws(() => guardPath(V, bad), /outside/);
});

test("approve writes a verified instruction with approved_by, an event row, and the proposal note", async () => {
  const f = fakeIo(), p = await seed(f);
  await userApproveProposal(f.io, V, p.id, undefined, NOW);
  const { notes } = await memoryAll(f.io, V);
  assert.equal(notes.length, 1);
  assert.deepEqual([notes[0].type, notes[0].status, notes[0].approved_by], ["instruction", "verified", "user"]);
  assert.ok(f.files.get(`${V}/Gideon/.memory/events.jsonl`)?.includes(notes[0].id));
  assert.match(f.files.get(`${V}/${proposalPath(p.id)}`)!, /status: approved/);
  assert.equal((await loadState(f.io, V)).proposals[0].status, "approved");
  assert.ok(f.writes.every((w) => w.startsWith(`${V}/Gideon/`)));
  await assert.rejects(userApproveProposal(f.io, V, p.id, undefined, NOW), /not open/); // stale click
});

test("approving changes the next mission: the claim is in the recall pack", async () => {
  const f = fakeIo(), p = await seed(f, "always run the type check before reporting");
  assert.equal(packText(recall((await memoryAll(f.io, V)).notes, { task: "type check the router", project: "gideon", now: NOW.toISOString() })), "");
  await userApproveProposal(f.io, V, p.id, undefined, NOW);
  const pack = packText(recall((await memoryAll(f.io, V)).notes, { task: "type check the router", project: "gideon", now: NOW.toISOString() }));
  assert.match(pack, /standing rules \(approved\)/);
  assert.match(pack, /always run the type check before reporting/);
});

test("edit before approving is validated: a secret is refused, a clean edit is written", async () => {
  const f = fakeIo(), p = await seed(f);
  await assert.rejects(userApproveProposal(f.io, V, p.id, "use key nvapi-abcdefgh12345678", NOW), /secret/);
  assert.equal((await memoryAll(f.io, V)).notes.length, 0);
  await userApproveProposal(f.io, V, p.id, "never use the any type in tests", NOW);
  assert.equal((await memoryAll(f.io, V)).notes[0].claim, "never use the any type in tests");
});

test("reject suppresses the proposal until evidence doubles", async () => {
  const f = fakeIo(), p = await seed(f);
  await userRejectProposal(f.io, V, p.id);
  assert.equal((await memoryAll(f.io, V)).notes.length, 0);
  const st = await loadState(f.io, V);
  assert.equal(st.suppressed["never use the any type"], 3);
  assert.equal(learningPass(st, [sig("never use the any type", "t4", "s4")], [], NOW.toISOString()).raise.length, 0);
});

test("a retire proposal approves through retract", async () => {
  const f = fakeIo(), p = await seed(f);
  await userApproveProposal(f.io, V, p.id, undefined, NOW);
  const id = (await memoryAll(f.io, V)).notes[0].id;
  const st = await loadState(f.io, V);
  st.applied[id] = { applied: 3, violated: [{ task: "t1", session: "s1", at: "a" }, { task: "t2", session: "s2", at: "b" }] };
  f.files.set(`${V}/${STATE_FILE}`, JSON.stringify(st));
  const r = await runPass(f.io, V, [], NOW);
  assert.equal(r.retire.length, 1);
  await userApproveProposal(f.io, V, r.retire[0].id, undefined, NOW);
  assert.equal((await memoryAll(f.io, V)).notes[0].status, "retracted");
});

test("intake records a high correction, ignores chatter, and the 5th mission runs the pass", async () => {
  const f = fakeIo();
  assert.equal(correctionSignal("thanks, looks good", "t", "s", NOW.toISOString()), null);
  await recordCorrection(f.io, V, "Don't use the any type", "t1", "s1", NOW);
  await recordCorrection(f.io, V, "hello", "t2", "s1", NOW);
  assert.equal((await loadState(f.io, V)).signals.length, 1);
  assert.match(f.files.get(`${V}/Gideon/Memory/Inbox/2026-11-25.md`)!, /never use the any type/);
  const rows = ["m1", "m2", "m3"].map((m, i) => JSON.stringify({ kind: "review", mission: m, ts: `2026-11-2${i}T01:00:00Z`, role: "reviewer", findings: { blocking: 1, important: 0, minor: 0 }, reasons: ["missing tests"] })).join("\n");
  for (let i = 0; i < 4; i++) await missionFinished(f.io, V, async () => rows, NOW);
  assert.equal((await loadState(f.io, V)).proposals.length, 0);
  await missionFinished(f.io, V, async () => rows, NOW);
  const st = await loadState(f.io, V);
  assert.equal(st.missions, 5);
  assert.equal(st.proposals.length, 1);
  assert.ok(f.files.has(`${V}/${proposalPath(st.proposals[0].id)}`));
  await missionFinished(f.io, V, async () => { throw new Error("io"); }, NOW); // never throws
});

test("source: mission.ts hooks intake and the pass; no agent-facing code can approve", () => {
  const read = (f: string) => readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");
  const mission = read("mission.ts");
  assert.match(mission, /recordCorrection\(/);
  assert.match(mission, /missionFinished\(/);
  assert.match(read("learningio.ts"), /detectCorrection/);
  assert.match(read("learningio.ts"), /learningPass/);
  assert.match(mission, /EVOLVE runs the learning pass/);
  const guarded = /userApproveProposal|userRejectProposal|memoryApprovedWrite/;
  const users = readdirSync(new URL("../src/", import.meta.url)).filter((f) => f.endsWith(".ts") && guarded.test(read(f))).sort();
  assert.deepEqual(users, ["command.ts", "learningio.ts", "memoryadmin.ts", "memorycli.ts"]);
  assert.ok(!/userApproveProposal|memoryApprovedWrite/.test(mission));
  assert.ok(!/memoryApprovedWrite/.test(read("command.ts")));
  for (const f of ["main.ts", "mission.ts"]) assert.ok(!/memoryadmin/.test(read(f)), `${f} must not import memoryadmin`);
});

import { sanitizeState, MAX_SIGNALS } from "../src/learningio.ts";
import { proposalView } from "../src/memorytab.ts";

test("loadState drops malformed entries, validates missions, caps signals", async () => {
  const good = { id: "p-1", kind: "raise", status: "open", created: "x", key: "k", rule: "r", evidence: [{ task: "t", session: "s", ref: "r" }] };
  const sigs = Array.from({ length: MAX_SIGNALS + 20 }, (_, i) => ({ ...sig("k", `t${i}`, "s"), id: `x${i}` }));
  const st = sanitizeState({ proposals: [null, 5, { ...good, status: "bogus" }, { ...good, id: "../x" }, good], signals: [null, ...sigs], suppressed: { a: 2, b: "x", c: -1 }, applied: { "mem-1": { applied: 1, violated: "nope" }, bad: null }, missions: -3 });
  assert.deepEqual(st.proposals.map((p) => p.id), ["p-1"]);
  assert.equal(st.signals.length, MAX_SIGNALS);
  assert.equal(st.signals.at(-1)!.id, `x${MAX_SIGNALS + 19}`);
  assert.deepEqual(st.suppressed, { a: 2 });
  assert.deepEqual(st.applied, { "mem-1": { applied: 1, violated: [] } });
  assert.equal(st.missions, undefined);
  const f = fakeIo();
  f.files.set(`${V}/${STATE_FILE}`, JSON.stringify({ proposals: [null], applied: { m: { violated: 5 } } }));
  assert.equal((await loadState(f.io, V)).proposals.length, 0);
});

test("retire: view shows the target claim; approve refuses a missing or retracted target and edits", async () => {
  const f = fakeIo(), p = await seed(f);
  await userApproveProposal(f.io, V, p.id, undefined, NOW);
  const rule = (await memoryAll(f.io, V)).notes[0];
  assert.ok((await loadState(f.io, V)).applied[rule.id], "applied tracking starts on approval");
  const retire = { id: "ret-1", kind: "retire" as const, status: "open" as const, created: "x", key: "retire:" + rule.id, rule: rule.claim, evidence: [], target: rule.id };
  const v = proposalView(retire, [rule]);
  assert.equal(v.target, rule.id); assert.equal(v.targetClaim, rule.claim); assert.equal(v.editable, false);
  const st = await loadState(f.io, V);
  f.files.set(`${V}/${STATE_FILE}`, JSON.stringify({ ...st, proposals: [...st.proposals, retire, { ...retire, id: "ret-2", target: "mem-nope" }] }));
  await assert.rejects(userApproveProposal(f.io, V, "ret-1", "edited", NOW), /no text to edit/);
  await assert.rejects(userApproveProposal(f.io, V, "ret-2", undefined, NOW), /not a verified, approved/);
  await userApproveProposal(f.io, V, "ret-1", undefined, NOW);
  assert.equal((await memoryAll(f.io, V)).notes[0].status, "retracted");
});

test("proposalView shows the cleaned claim that will be written", () => {
  const v = proposalView({ id: "p", kind: "raise", rule: "never​ use  nvapi-abcdefgh12345678", evidence: [] });
  assert.equal(v.claim, "never use [redacted]");
});

test("a correction that contradicts an approved rule records a violation; two tasks raise a retire proposal", async () => {
  const f = fakeIo(), p = await seed(f, "always run the type check first");
  await userApproveProposal(f.io, V, p.id, undefined, NOW);
  const id = (await memoryAll(f.io, V)).notes[0].id;
  await recordCorrection(f.io, V, "never run the type check first", "t1", "s1", NOW);
  assert.equal((await loadState(f.io, V)).applied[id].violated.length, 1);
  await recordCorrection(f.io, V, "never run the type check first", "t2", "s2", NOW);
  const r = await runPass(f.io, V, [], NOW);
  assert.equal(r.retire.length, 1);
  assert.equal(r.retire[0].target, id);
});

test("an edit that contradicts an approved rule is refused", async () => {
  const f = fakeIo(), a = await seed(f, "always run the type check first");
  await userApproveProposal(f.io, V, a.id, undefined, NOW);
  const st = await loadState(f.io, V);
  const b = { id: "p-2", kind: "raise" as const, status: "open" as const, created: "x", key: "other thing here", rule: "other thing here", evidence: [] };
  f.files.set(`${V}/${STATE_FILE}`, JSON.stringify({ ...st, proposals: [...st.proposals, b] }));
  await assert.rejects(userApproveProposal(f.io, V, "p-2", "never run the type check first", NOW), /contradicts/);
});

test("source: only the user's chat send passes fromUser", () => {
  const read = (f: string) => readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");
  assert.match(read("mission.ts"), /if \(fromUser\)[^\n]*\n[^\n]*recordCorrection\(/);
  assert.match(read("command.ts"), /mc\?\.give\(text, true\)/);
  assert.ok(!/give\([^)]*true\)/.test(read("main.ts")));
});

test("recorded corrections leave memory writable: Inbox notes are not memory notes (found in the 0.9.55 tryout)", async () => {
  const f = fakeIo();
  for (const [t, s] of [["t1", "s1"], ["t2", "s2"], ["t3", "s3"]]) await recordCorrection(f.io, V, "never use the any type in TypeScript", t, s, NOW);
  assert.ok([...f.files.keys()].some((k) => k.startsWith(`${V}/Gideon/Memory/Inbox/`) && k.endsWith(".md")), "intake note written");
  const all = await memoryAll(f.io, V);
  assert.equal(all.unreadable, 0);
  for (let i = 0; i < 5; i++) await missionFinished(f.io, V, async () => "", NOW);
  const r = await runPass(f.io, V, [], NOW);
  const state = JSON.parse(f.files.get(`${V}/${STATE_FILE}`)!);
  const p = state.proposals.find((x: any) => x.status === "open");
  assert.ok(p, "proposal raised");
  assert.match(await userApproveProposal(f.io, V, p.id, undefined, NOW), /./);
  assert.match(packText(recall((await memoryAll(f.io, V)).notes, { task: "TypeScript any type", project: "gideon", now: NOW.toISOString() })), /any type/i);
});
