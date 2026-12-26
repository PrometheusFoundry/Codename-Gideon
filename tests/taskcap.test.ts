// Characterization of the per-task token cap (0.9.59). mission.ts imports Tauri and the DOM, so the real source of checkTaskCap,
// totals, fresh and family is cut out of the file, stripped of types and run against fakes. A change to the code changes the test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { family } from "../src/independence.ts";
import { taskBudgetVerdict, budgetMessage, claudeSpend, isFreeModelId } from "../src/budget.ts";

const src = readFileSync(new URL("../src/mission.ts", import.meta.url), "utf8").replaceAll("\r\n", "\n");
const cut = (start: string, end: string) => { const a = src.indexOf(start); assert.ok(a >= 0, start); const b = src.indexOf(end, a); assert.ok(b > a, end); return src.slice(a, b + end.length); };
const code = [cut("const fresh = ", "\n"), cut("  function checkTaskCap(", "\n  }\n"), cut("  function totals(", "\n  }\n")].join("\n");

type Call = { id: unknown; title: string; body: string; ring?: boolean };
function rig(limit: number | undefined) {
  const calls: Call[] = []; let saves = 0;
  const host = { taskTokens: limit === undefined ? undefined : () => limit, notify: (id: unknown, title: string, body: string, ring?: boolean) => calls.push({ id, title, body, ring }), save: () => { saves++; } };
  const make = new Function("host", "taskBudgetVerdict", "budgetMessage", "claudeSpend", "isFreeModelId", "family", `${stripTypeScriptTypes(code)}\nreturn checkTaskCap;`);
  return { calls, saves: () => saves, check: make(host, taskBudgetVerdict, budgetMessage, claudeSpend, isFreeModelId, family) as (c: any) => void };
}
const row = (by_model: Record<string, { input: number; output: number; cache_read: number; cache_write: number }>, file = "orchestrator") => ({ file, by_model });
const t = (input: number, output = 0) => ({ input, output, cache_read: 0, cache_write: 0 });
const mission = (tokens: any[], base: any = { fresh: 0, byFamily: {} }) => ({ masterId: "m1", tokens, base, capLevel: undefined as string | undefined });

test("task cap: nothing happens with no limit, limit 0, no setting or no base", () => {
  for (const lim of [undefined, 0, -5]) { const r = rig(lim); const c = mission([row({ "claude-opus-5-5": t(1e6) })]); r.check(c); assert.deepEqual(r.calls, []); assert.equal(c.capLevel, undefined); }
  const r = rig(100); const c = mission([row({ "claude-opus-5-5": t(1e6) })], null); r.check(c); assert.deepEqual(r.calls, []);
});
test("task cap: under 80% is silent", () => {
  const r = rig(1000); const c = mission([row({ "claude-opus-5-5": t(500, 299) })]); r.check(c);
  assert.deepEqual(r.calls, []); assert.equal(c.capLevel, undefined); assert.equal(r.saves(), 0);
});
test("task cap: warns once at 80%, quietly, then once at 100% with a ring, and never again", () => {
  const r = rig(1000); const c = mission([row({ "claude-opus-5-5": t(600, 200) })]);
  r.check(c); r.check(c);
  assert.equal(r.calls.length, 1); assert.equal(c.capLevel, "warn"); assert.equal(r.saves(), 1);
  assert.deepEqual(r.calls[0], { id: "m1", title: "Token budget", body: "Tokens this task: 800 of 1k (80%).", ring: undefined });
  c.tokens = [row({ "claude-opus-5-5": t(900, 100) })];
  r.check(c); r.check(c);
  assert.equal(r.calls.length, 2); assert.equal(c.capLevel, "stop"); assert.equal(r.saves(), 2);
  assert.equal(r.calls[1].ring, true);
  assert.equal(r.calls[1].body, "Tokens this task: 1k of 1k (100%). The task budget is reached; GIDEON keeps running. Stop it yourself if that is too much.");
  c.tokens = [row({ "claude-opus-5-5": t(5000) })]; r.check(c); // way over: still silent, and the task is never stopped by this code
  assert.equal(r.calls.length, 2);
});
test("task cap: a jump straight past 100% goes to stop, and a later 80%-level check does not downgrade it", () => {
  const r = rig(1000); const c = mission([row({ "claude-sonnet-5-5": t(2000) })]); r.check(c);
  assert.equal(c.capLevel, "stop"); assert.equal(r.calls.length, 1);
  c.tokens = [row({ "claude-sonnet-5-5": t(850) })]; r.check(c); assert.equal(c.capLevel, "stop"); assert.equal(r.calls.length, 1);
});
test("task cap: free-model tokens, cached tokens and the tokens before base are not counted", () => {
  const r = rig(1000);
  const c = mission([row({ "nv:minimaxai/minimax-m3.1-flash": t(9e6), "claude-haiku-5-5": { input: 100, output: 0, cache_read: 9e6, cache_write: 9e6 } })]);
  r.check(c); assert.deepEqual(r.calls, []); // only 100 fresh Claude tokens
  const d = mission([row({ "claude-opus-5-5": t(5000) })], { fresh: 4500, byFamily: { opus: 4500 } }); r.check(d); assert.deepEqual(r.calls, []); // 500 since base
  const e = mission([row({ "claude-opus-5-5": t(5000) })], { fresh: 4100, byFamily: { opus: 4100 } }); r.check(e); assert.equal(e.capLevel, "warn"); // 900 since base
});
test("task cap: unknown model families count (fails closed) and sub-agent rows add up", () => {
  const r = rig(100); const c = mission([row({ "claude-opus-5-5": t(30) }), row({ "claude-brandnew-9": t(60) }, "sub1")]); r.check(c);
  assert.equal(c.capLevel, "warn"); assert.equal(r.calls[0].body, "Tokens this task: 90 of 100 (90%).");
});
test("task cap: a new task (capLevel reset) can warn again", () => {
  const r = rig(100); const c = mission([row({ "claude-opus-5-5": t(90) })]); r.check(c); c.capLevel = undefined; r.check(c);
  assert.equal(r.calls.length, 2);
});

// ----- S3-05: the daily budget gate at the top of give() (same method: the real lines, cut from mission.ts) -----
import { budgetLevel, startOfLocalDay } from "../src/budget.ts";
const gateSrc = cut("    const limit = host.dailyTokens();", "\n    }\n");
function gate(limit: number, used: number) {
  const notes: string[] = []; const days: number[] = [];
  const host = { dailyTokens: () => limit, spentToday: (d0: number) => { days.push(d0); return used; }, notify: (...a: unknown[]) => notes.push(a.slice(0, 3).join("|")) };
  const run = new Function("host", "budgetLevel", "budgetMessage", "startOfLocalDay", `${stripTypeScriptTypes(`function g() {\n${gateSrc}\n}`)}\nreturn g();`) as (...a: unknown[]) => string | undefined;
  return { out: run(host, budgetLevel, budgetMessage, startOfLocalDay), notes, days };
}
test("daily gate: no limit lets every task through without reading the spend", () => {
  const g = gate(0, 1e9); assert.equal(g.out, undefined); assert.deepEqual(g.notes, []); assert.deepEqual(g.days, []);
});
test("daily gate: under 80% is silent, 80% warns once and proceeds, 100% refuses with the Settings hint", () => {
  assert.deepEqual([gate(1000, 799).out, gate(1000, 799).notes], [undefined, []]);
  const w = gate(1000, 800); assert.equal(w.out, undefined); assert.deepEqual(w.notes, ["|Token budget|Tokens today: 800 of 1k (80%)."]);
  const s = gate(1000, 1000); assert.equal(s.out, "Tokens today: 1k of 1k (100%). The daily budget is spent, so GIDEON did not take this task. Raise it in Settings → Limits to continue."); assert.deepEqual(s.notes, []);
});
test("daily gate: the spend is read for today (local midnight)", () => {
  const g = gate(1000, 1); assert.equal(g.days.length, 1); assert.equal(g.days[0], startOfLocalDay(g.days[0]));
  assert.ok(Math.abs(g.days[0] - startOfLocalDay(Date.now())) <= 86400000);
});
