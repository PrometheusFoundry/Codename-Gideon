import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  detectCorrection, failureSignals, learningPass, emptyState, setStatus, recordViolation, renderProposal, proposalToMemory, MAX_OPEN,
  type Signal, type LearningState,
} from "../src/learning.ts";
import type { Memory } from "../src/memory.ts";

const NOW = "2026-11-25T10:00:00.000Z";
let n = 0;
const sig = (key: string, task: string, session: string, over: Partial<Signal> = {}): Signal =>
  ({ id: `s${++n}`, kind: "correction", key, text: key, task, session, at: NOW, ref: `chat:${session}:${task}`, ...over });
const rule = (claim: string): Memory => ({ id: "mem-1", type: "instruction", scope: "global", subject: "rule.x", claim, status: "verified", confidence: "high", sources: [], created: NOW, updated: NOW, supersedes: [], conflicts_with: [], approved_by: "mubeen" });
const three = (key: string) => [sig(key, "t1", "s1"), sig(key, "t2", "s2"), sig(key, "t3", "s3")];

test("detectCorrection: high, ambiguous, none, secrets refused", () => {
  assert.deepEqual(detectCorrection("Don't use the any type."), { rule: "never use the any type", confidence: "high" });
  assert.equal(detectCorrection("always run the tests first")?.confidence, "high");
  assert.equal(detectCorrection("I told you to use pnpm")?.rule, "use pnpm");
  assert.equal(detectCorrection("use pnpm instead of npm")?.confidence, "high");
  assert.equal(detectCorrection("no, that file is in src")?.confidence, "ambiguous");
  assert.equal(detectCorrection("looks good, thanks"), null);
  assert.equal(detectCorrection("never log nvapi-abcdefgh12345678"), null);
});

test("failureSignals picks recurring failure kinds from outcome rows", () => {
  const rows = [
    { kind: "review", mission: "m1", ts: "2026-11-20T01:00:00Z", role: "reviewer", findings: { blocking: 1, important: 0, minor: 0 }, reasons: ["missing tests"] },
    { kind: "review", mission: "m2", ts: "2026-11-21T01:00:00Z", role: "reviewer", findings: { blocking: 0, important: 0, minor: 2 } },
    { kind: "mission", mission: "m3", ts: "2026-11-22T01:00:00Z", role: "coder", gate_exit: 1 },
  ];
  const f = failureSignals(rows);
  assert.deepEqual(f.map((x) => [x.key, x.task]), [["missing tests", "m1"], ["gate-failed", "m3"]]);
});

test("one signal never proposes; three from one session never propose", () => {
  assert.equal(learningPass(emptyState(), [sig("never use the any type", "t1", "s1")], [], NOW).raise.length, 0);
  const same = [sig("never use the any type", "t1", "s1"), sig("never use the any type", "t2", "s1"), sig("never use the any type", "t3", "s1")];
  assert.equal(learningPass(emptyState(), same, [], NOW).raise.length, 0);
  const sameTask = [sig("k", "t1", "s1"), sig("k", "t1", "s1"), sig("k", "t1", "s2")];
  assert.equal(learningPass(emptyState(), sameTask, [], NOW).raise.length, 0);
});

test("a rejected proposal stays suppressed until evidence doubles", () => {
  let r = learningPass(emptyState(), three("never use the any type"), [], NOW);
  assert.equal(r.raise.length, 1);
  let st: LearningState = setStatus(r.state, r.raise[0].id, "rejected");
  r = learningPass(st, [sig("never use the any type", "t4", "s4")], [], NOW);
  assert.equal(r.raise.length, 0);
  r = learningPass(r.state, [sig("never use the any type", "t5", "s5"), sig("never use the any type", "t6", "s6")], [], NOW);
  assert.equal(r.raise.length, 1);
  assert.equal(r.raise[0].evidence.length, 6);
});

test("a proposal contradicting an approved rule is flagged, not raised", () => {
  const r = learningPass(emptyState(), three("never use pnpm"), [rule("Always use pnpm.")], NOW);
  assert.equal(r.raise.length, 0);
  assert.equal(r.flagged.length, 1);
  assert.equal(r.flagged[0].conflict, "mem-1");
});

test("a rule violated in two tasks raises one retire proposal", () => {
  let st = emptyState();
  st = recordViolation(st, "mem-1", "t1", "s1", NOW);
  assert.equal(learningPass(st, [], [rule("always use pnpm")], NOW).retire.length, 0);
  st = recordViolation(st, "mem-1", "t2", "s2", NOW);
  const r = learningPass(st, [], [rule("always use pnpm")], NOW);
  assert.equal(r.retire.length, 1);
  assert.equal(r.retire[0].kind, "retire");
  assert.equal(learningPass(r.state, [], [rule("always use pnpm")], NOW).retire.length, 0);
});

test("acceptance replay: 6 sessions, same correction three times -> one proposal, three evidence links", () => {
  const chats = [["t1", "s1", "Don't use the any type"], ["t1", "s2", "ok"], ["t2", "s3", "never use the any type!"], ["t3", "s4", "fine"], ["t4", "s5", "don't use the any type."], ["t5", "s6", "thanks"]];
  const sigs: Signal[] = [];
  for (const [task, session, text] of chats) { const c = detectCorrection(text); if (c) sigs.push(sig(c.rule, task, session)); }
  const r = learningPass(emptyState(), sigs, [], NOW);
  assert.equal(r.raise.length, 1);
  assert.equal(r.raise[0].evidence.length, 3);
  const note = renderProposal(r.raise[0]);
  assert.ok(note.ok && (note.value.match(/^- task:/gm) ?? []).length === 3 && note.value.includes("evidence: 3"));
  assert.equal(proposalToMemory(r.raise[0], "").ok, false);
  const m = proposalToMemory(r.raise[0], "mubeen");
  assert.ok(m.ok && m.value.type === "instruction" && m.value.source.kind === "user" && m.value.approved_by === "mubeen");
});

test("cap of 5 open proposals; extras are deferred", () => {
  const sigs = Array.from({ length: 7 }, (_, i) => three(`never do thing ${i}`)).flat();
  const r = learningPass(emptyState(), sigs, [], NOW);
  assert.equal(r.raise.length, MAX_OPEN);
  assert.equal(r.deferred.length, 2);
  assert.equal(r.state.proposals.length, MAX_OPEN);
});

test("a secret is refused at intake and in rendering", () => {
  const bad = sig("never log it", "t1", "s1", { text: "token=abc12345 never log it" });
  assert.equal(learningPass(emptyState(), [bad], [], NOW).refused, 1);
  const r = learningPass(emptyState(), three("never use the any type"), [], NOW);
  const p = { ...r.raise[0], rule: "use key nvapi-abcdefgh12345678" };
  const out = renderProposal(p);
  assert.ok(!out.ok);
  assert.equal(proposalToMemory(p, "me").ok, false);
});

test("the module never writes files", () => {
  const src = readFileSync(new URL("../src/learning.ts", import.meta.url), "utf8");
  assert.ok(!/from\s+["'](node:)?fs|require\(|@tauri-apps|\bdocument\.|\bwindow\./.test(src));
  assert.deepEqual([...src.matchAll(/^import .* from "([^"]+)"/gm)].map((m) => m[1]), ["./outcomes.ts", "./memory.ts"]);
});

test("detectCorrection: commands are not rules; zero-width characters are stripped", async () => {
  assert.equal(detectCorrection("stop the dev server"), null);
  assert.equal(detectCorrection("don't do that"), null);
  assert.equal(detectCorrection("stop adding console logs")?.confidence, "high");
  assert.equal(detectCorrection("never commit without asking me")?.rule, "never commit without asking me");
  const { clean } = await import("../src/learning.ts");
  assert.equal(clean("ne​ver ‮say⁦ hi"), "never say hi");
});

test("small wording changes around the same rule group as one key (found in the 0.9.55 tryout)", () => {
  const keys = ["never use the any type in TypeScript please", "Never use the any type in TypeScript, I said this before", "never use the any type in TypeScript!", "No, never use the any type in TypeScript again.", "please never use the any type in TypeScript, thanks"].map((t) => detectCorrection(t)?.rule);
  assert.deepEqual(new Set(keys), new Set(["never use the any type in typescript"]));
  assert.equal(detectCorrection("always run the tests, then commit")?.rule, "always run the tests, then commit");
});
