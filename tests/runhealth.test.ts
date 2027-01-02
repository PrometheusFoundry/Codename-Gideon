import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_ATTENTION, attention, bottlenecks, classifyFailure, failureCounts, tokenPace, describeBottleneck } from "../src/runhealth.ts";

const NOW = Date.parse("2027-01-02T12:00:00Z");
const run = (o: Record<string, unknown> = {}) => ({ at: NOW - 60_000, kind: "run", role: "coder", model: "claude-sonnet-5-5", verdict: "pass", secs: 60, ...o });

test("classifyFailure: one class per failure, none for passes and plan rows", () => {
  assert.equal(classifyFailure(run()), undefined);
  assert.equal(classifyFailure(run({ kind: "routing", verdict: "failed" })), undefined);
  assert.equal(classifyFailure(run({ verdict: "stopped" })), "stopped");
  assert.equal(classifyFailure(run({ verdict: "fail", warnings: ["safeguard"] })), "safeguard");
  assert.equal(classifyFailure(run({ verdict: "fail", warnings: ["rate-limited"] })), "provider");
  assert.equal(classifyFailure(run({ verdict: "failed", reasons: ["task budget reached"] })), "budget");
  assert.equal(classifyFailure(run({ verdict: "done", gate_exit: 1 })), "gate");
  assert.equal(classifyFailure(run({ kind: "review", verdict: "changes" })), "review");
  assert.equal(classifyFailure(run({ role: "tester", verdict: "fail" })), "check");
  assert.equal(classifyFailure(run({ verdict: "fail" })), "other");
  assert.equal(classifyFailure(run({ verdict: "done", gate_exit: 0 })), undefined);
});

test("attention: three failures in a row on one role and model", () => {
  const rows = [1, 2, 3].map((i) => run({ at: NOW - i * 1000, verdict: "fail" }));
  const a = attention(rows, NOW);
  assert.equal(a.length, 1);
  assert.equal(a[0].kind, "repeat-failure");
  assert.equal(a[0].severity, "error");
  assert.equal(attention([...rows.slice(0, 2), run({ at: NOW })], NOW).length, 0, "a pass in the last three breaks the streak");
});

test("attention: slow and costly need enough history, and never invent a flag", () => {
  const hist = [1, 2, 3, 4, 5].map((i) => run({ at: NOW - (i + 1) * 60_000, secs: 60, cost: 0.1 }));
  assert.equal(attention([...hist, run({ secs: 400, cost: 1 })], NOW).map((x) => x.kind).sort().join(), "cost,slow");
  assert.equal(attention([...hist.slice(0, 3), run({ secs: 400, cost: 1 })], NOW).length, 0, "fewer than five earlier runs: not enough data");
  assert.equal(attention([...hist, run({ secs: undefined, cost: undefined })], NOW).length, 0, "missing numbers never flag");
  assert.equal(attention([...hist, run({ secs: 100 })], NOW).length, 0, "under the factor");
});

test("attention: retries and unverified tasks, old rows ignored", () => {
  const a = attention([run({ retries: 2, verdict: "fail" }), { at: NOW - 5000, kind: "mission", role: "orchestrator", model: "claude-opus-5-5", verdict: "unverified", mission: "m1" }, run({ at: NOW - 10 * 864e5, retries: 5 })], NOW);
  assert.deepEqual(a.map((x) => x.kind).sort(), ["retries", "unverified"]);
});

test("attention lines carry ids and numbers, never notes or prompt text", () => {
  const a = attention([run({ retries: 3, note: "SECRET PROMPT TEXT", verdict: "fail" } as never)], NOW);
  assert.ok(a.length && !JSON.stringify(a).includes("SECRET"));
});

test("tokenPace: warns only on a steady overrun, with enough of the day gone", () => {
  const day = Date.parse("2027-01-02T00:00:00Z");
  assert.equal(tokenPace(10, 0, day + 12 * 36e5, day), undefined, "no limit");
  assert.equal(tokenPace(60, 100, day + 1 * 36e5, day), undefined, "too early in the day");
  assert.equal(tokenPace(30, 100, day + 12 * 36e5, day), undefined, "on pace (60% projected)");
  assert.equal(tokenPace(120, 100, day + 12 * 36e5, day), undefined, "past the limit: the budget check speaks");
  const p = tokenPace(70, 100, day + 12 * 36e5, day);
  assert.equal(p?.kind, "pace");
  assert.match(p!.text, /140%/);
});

test("bottlenecks and counts", () => {
  const rows = [run({ secs: 100 }), run({ secs: 200, verdict: "fail" }), run({ secs: 300, verdict: "fail", warnings: ["safeguard"] }), run({ role: "tester", secs: 5 }), run({ role: "tester", secs: 5 })];
  const b = bottlenecks(rows);
  assert.equal(b.length, 1, "testers have fewer than three runs");
  assert.equal(b[0].role, "coder");
  assert.equal(b[0].failed, 2);
  assert.equal(b[0].medianSecs, 200);
  assert.match(describeBottleneck(b[0]), /coder: 3 runs, 2 failed \(66\.7%\)/);
  assert.deepEqual(failureCounts(rows), { other: 1, safeguard: 1 });
});

test("policy defaults are conservative", () => {
  assert.ok(DEFAULT_ATTENTION.minHistory >= 5 && DEFAULT_ATTENTION.repeatFailures >= 3);
});
