import { test } from "node:test";
import assert from "node:assert/strict";
import { assignmentBrief, createRunGate, modelMatches, type AuditRow } from "../src/composerrun.ts";
import { agentFacts, buildPlan } from "../src/missionplan.ts";
import { CONTRACT } from "../src/agentcontracts.ts";
import { listModels } from "../src/modelavail.ts";
import { PERSONAS } from "../src/personas.ts";
import { toRequest, type Seg } from "../src/mentions.ts";

const roster = { architect: { model: "opus" }, coder: { model: "sonnet" }, tester: { model: "haiku" } };
const A = (id: string): Seg => ({ t: "mention", mention: { kind: "agent", id, label: id.toUpperCase() } });
const M = (spec: string, label = spec): Seg => ({ t: "mention", mention: { kind: "model", spec, label } });
const T = (t: string): Seg => ({ t: "text", text: t });
const ctx = () => ({ agents: agentFacts(PERSONAS, roster), models: listModels({ claude: { ok: true }, nvidia: { keySet: false }, ollama: { tags: ["qwen3.5:0.8b"] }, antigravity: { ok: false } }) });
const mk = () => { const rows: AuditRow[] = []; let n = 0; return { rows, gate: createRunGate({ append: async (r) => { rows.push(r); }, newId: () => `r${++n}` }) }; };

test("press writes the audit rows once, with this run's id; a blocked plan starts nothing and records the refusal", async () => {
  const { rows, gate } = mk();
  const ok = await gate.press(toRequest([A("atlas"), T(" "), M("claude-sonnet-5-6"), T(" go")]), ctx());
  assert.equal(ok!.started, true);
  assert.deepEqual(rows.map((r) => r.type), ["model.override.requested", "model.override.accepted"]);
  assert.ok(rows.every((r) => r.task === "r1"));
  const bad = await gate.press(toRequest([A("forge"), T(" "), M("local:qwen3.5:0.8b"), T(" go")]), ctx());
  assert.equal(bad!.started, false);
  assert.ok(rows.some((r) => r.type === "model.override.refused" && r.task === "r2"));
});

test("a second press while the first is still writing is ignored (no double rows)", async () => {
  const rows: AuditRow[] = []; let n = 0;
  const gate = createRunGate({ append: async (r) => { await new Promise((x) => setTimeout(x, 20)); rows.push(r); }, newId: () => `r${++n}` });
  const req = toRequest([A("atlas"), T(" "), M("claude-sonnet-5-6"), T(" go")]);
  const [a, b] = await Promise.all([gate.press(req, ctx()), gate.press(req, ctx())]);
  assert.ok(a && !b);
  assert.equal(rows.length, 2);
});

test("an append that fails does not start the mission silently: the error reaches the caller", async () => {
  const gate = createRunGate({ append: async () => { throw new Error("log full"); }, newId: () => "r1" });
  await assert.rejects(gate.press(toRequest([A("atlas"), T(" "), M("claude-sonnet-5-6"), T(" go")]), ctx()), /log full/);
});

test("modelFailed pauses, offers choices and records the failure once", async () => {
  const { rows, gate } = mk();
  const f = await gate.modelFailed("r1", "forge", "claude-opus-5-6", "rate limited", ctx().models);
  await gate.modelFailed("r1", "forge", "claude-opus-5-6", "rate limited", ctx().models);
  assert.equal(f.pause, true);
  assert.equal(rows.filter((r) => r.type === "model.override.failed").length, 1);
});

test("assignment brief: names each agent with its roster key, pins only overrides, tells GIDEON not to swap", () => {
  const plan = buildPlan(toRequest([A("forge"), T(" "), M("claude-opus-5-6"), T(" then "), A("atlas"), T(" go")]), { task: "r1", ...ctx() });
  assert.equal(plan.canRun, true, JSON.stringify(plan.issues));
  const b = assignmentBrief(plan, CONTRACT)!;
  assert.equal(b.models.coder, "claude-opus-5-6");
  assert.equal(b.models["quick-edit"], "claude-opus-5-6");
  assert.equal(b.models.architect, undefined);
  assert.match(b.block, /FORGE .*subagent_type coder or quick-edit.*claude-opus-5-6/);
  assert.match(b.block, /do not swap in another model/);
});

test("a model tag with no agent is delivered to GIDEON, never dropped", () => {
  const plan = buildPlan(toRequest([M("claude-sonnet-5-5"), T(" fix a typo")]), { task: "r1", ...ctx() });
  assert.equal(plan.canRun, true, JSON.stringify(plan.issues));
  assert.equal(plan.missionModel, "claude-sonnet-5-5");
  assert.ok(plan.issues.some((i) => i.level === "warn" && /GIDEON itself/.test(i.text)));
  const b = assignmentBrief(plan, CONTRACT)!;
  assert.deepEqual(b.models, { "*": "claude-sonnet-5-5" });
  assert.match(b.block, /claude-sonnet-5-5/);
  assert.match(b.block, /do not make the edit yourself/);
});

test("modelMatches: exact id, or a family alias of it; a different family does not match", () => {
  assert.ok(modelMatches("claude-sonnet-5-6", "claude-sonnet-5-6"));
  assert.ok(modelMatches("claude-sonnet-5-6", "sonnet"));
  assert.ok(!modelMatches("claude-sonnet-5-6", "haiku"));
  assert.ok(!modelMatches("claude-opus-5-6", "sonnet"));
});

test("verify runs after the rows are written; when it throws, the press fails and nothing is reported as started", async () => {
  const seen: string[] = [];
  const gate = createRunGate({ append: async () => {}, newId: () => "r1", verify: async (rows) => { seen.push(...rows.map((r) => r.id)); throw new Error("row r1 is not in the run log"); } });
  await assert.rejects(gate.press(toRequest([A("atlas"), T(" "), M("claude-sonnet-5-6"), T(" go")]), ctx()), /not in the run log/);
  assert.equal(seen.length, 2);
});

test("undelivered records that the mission refused, once", async () => {
  const { rows, gate } = mk();
  await gate.undelivered("r1", "needs-you"); await gate.undelivered("r1", "needs-you");
  assert.equal(rows.filter((r) => r.type === "mission.not_delivered").length, 1);
});

test("a non-Claude override is not pinned as an Agent model", () => {
  const c = ctx();
  const plan = buildPlan(toRequest([A("scribe"), T(" "), M("local:qwen3.5:0.8b"), T(" go")]), { task: "r1", ...c });
  const b = assignmentBrief(plan, CONTRACT);
  assert.deepEqual(b ? b.models : {}, {});
});
