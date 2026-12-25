// Tests for src/agentstats.ts. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { agentStats, timeline, crewRecord } from "../src/agentstats.ts";

const row = (role: string, at: number, verdict = "pass", o: object = {}) => ({ at, kind: "dispatch", role, model: "sonnet", verdict, project: "g", ...o });

test("stats: runs, models, tokens and verdict counts per role, busiest first", () => {
  const s = agentStats([row("coder", 1, "pass", { tokens: 100 }), row("coder", 2, "pass", { model: "haiku", tokens: 50 }), row("coder", 3, "fail"), row("tester", 4)]);
  assert.deepEqual(s.map((x) => x.role), ["coder", "tester"]);
  assert.deepEqual(s[0].models, ["sonnet", "haiku"]);
  assert.equal(s[0].tokens, 150); assert.equal(s[0].last, 3); assert.equal(s[0].failed, 1);
  assert.deepEqual(s[0].verdicts, { pass: 2, fail: 1 });
});

test("health: new under 3 runs, ok, watch on one bad, failing when half the last five are bad", () => {
  const h = (vs: string[]) => agentStats(vs.map((v, i) => row("r", i, v)))[0].health;
  assert.equal(h(["fail", "fail"]), "new");
  assert.equal(h(["pass", "pass", "pass"]), "ok");
  assert.equal(h(["fail", "pass", "pass", "pass", "pass", "pass"]), "ok"); // the old failure is outside the last five
  assert.equal(h(["pass", "pass", "pass", "pass", "fail"]), "watch");
  assert.equal(h(["pass", "pass", "fail", "fail", "pass", "fail"]), "failing");
});

test("timeline: newest first, limited, bad verdicts flagged", () => {
  const t = timeline([row("a", 1), row("b", 3, "rejected", { mission: "m1", tokens: 9 }), row("c", 2)], 2);
  assert.deepEqual(t.map((x) => x.at), [3, 2]);
  assert.equal(t[0].bad, true);
  assert.equal(t[0].line, "dispatch · b on sonnet → rejected (m1) · 9 tokens");
});

test("the app's fail words count: changes and stopped are bad; verdict-less rows do not lift a role out of new; empty roles and empty input are safe", () => {
  assert.equal(agentStats([row("rv", 1, "changes"), row("rv", 2, "changes"), row("rv", 3, "changes")])[0].health, "failing");
  assert.equal(agentStats([row("p", 1, "stopped"), row("p", 2, "pass"), row("p", 3, "pass")])[0].failed, 1);
  assert.equal(agentStats([row("n", 1), row("n", 2, ""), row("n", 3, "")])[0].health, "new");
  assert.deepEqual(agentStats([row("", 1)]), []);
  assert.deepEqual(agentStats([]), []);
  assert.equal(timeline([row("a", 1, "changes")])[0].bad, true);
});

test("crewRecord folds roles into their persona; crewView attaches the record", async () => {
  const { crewView } = await import("../src/hive.ts");
  const rec = crewRecord([row("coder", 1, "pass"), row("quick-edit", 2, "changes"), row("coder", 3, "pass"), row("tester", 4, "pass")]);
  assert.equal(rec.forge.runs, 3); assert.equal(rec.forge.failed, 1); assert.equal(rec.forge.health, "watch");
  assert.equal(rec.sentinel.runs, 1);
  assert.equal(crewRecord([row("", 1)]).standby, undefined);
  const cv = crewView([{ project: "g", active: 0, waiting: 0, cells: [{ key: "forge", name: "FORGE", title: "", role: "seat", model: "", state: "idle", task: "", jobs: 0, at: 0, q: 0, r: 0 }] }], "", rec);
  assert.equal(cv.forge.record?.runs, 3);
  assert.equal(crewView([], "", rec).forge, undefined);
});
