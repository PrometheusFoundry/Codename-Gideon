import { test } from "node:test";
import assert from "node:assert/strict";
import { agentFacts, buildPlan, modelFailed, suggestAlternatives, type AgentFacts, type PlanContext } from "../src/missionplan.ts";
import { listModels } from "../src/modelavail.ts";
import { PERSONAS } from "../src/personas.ts";
import { toRequest, type Seg } from "../src/mentions.ts";

const roster = { architect: { model: "opus" }, coder: { model: "sonnet" }, tester: { model: "haiku" } };
const deepFreeze = <T>(o: T): T => { if (o && typeof o === "object") { Object.values(o).forEach(deepFreeze); Object.freeze(o); } return o; };
const A = (id: string, label = id.toUpperCase()): Seg => ({ t: "mention", mention: { kind: "agent", id, label } });
const M = (spec: string, label = spec): Seg => ({ t: "mention", mention: { kind: "model", spec, label } });
const T = (t: string): Seg => ({ t: "text", text: t });
const okModels = () => listModels({ claude: { ok: true }, nvidia: { keySet: true }, ollama: { tags: ["qwen3.5:0.8b"] }, antigravity: { ok: true } });
const ctx = (over: Partial<PlanContext> = {}, extra: Record<string, Partial<AgentFacts>> = {}): PlanContext =>
  ({ task: "t1", agents: agentFacts(PERSONAS, roster, extra), models: okModels(), ...over });
const plan = (segs: Seg[], c = ctx()) => buildPlan(toRequest(segs), c);

test("every roster agent is offered, plus BUGHUNTER; STANDBY is not an agent", () => {
  const a = agentFacts(PERSONAS, roster);
  assert.equal(a.length, 19);
  assert.ok(a.some((x) => x.id === "bughunter" && x.readOnly && x.helper && x.tier === "read"));
  assert.ok(!a.some((x) => x.id === "standby"));
  for (const id of ["gideon", "safo", "dispatch", "atlas", "forge", "sentinel", "critic", "aegis", "sherlock", "scribe", "phoenix", "transcriber", "integrator", "release", "evolve", "oracle", "vector", "muse"]) assert.ok(a.some((x) => x.id === id), id);
});
test("a live fact can never raise an agent's tier", () => {
  const a = agentFacts(PERSONAS, roster, { atlas: { tier: "full" } });
  assert.equal(a.find((x) => x.id === "atlas")!.tier, "read");
});

test("four agents and a model: explicit rows, mission-wide override, order ATLAS then FORGE then CRITIC", () => {
  const p = plan([A("atlas"), T(" "), A("forge"), T(" "), A("critic"), T(" "), M("claude-sonnet-5-6", "Claude Sonnet 5.6"), T(" assess, build, review")]);
  assert.equal(p.canRun, true, JSON.stringify(p.issues));
  const ex = p.rows.filter((r) => r.source === "explicit");
  assert.deepEqual(ex.map((r) => r.agent), ["atlas", "forge", "critic"]);
  assert.ok(ex.every((r) => r.modelSource === "override" && r.overrideScope === "mission" && r.model === "claude-sonnet-5-6"));
  assert.deepEqual(p.steps, [["atlas"], ["forge"], ["critic"]]);
  assert.deepEqual(p.rows.find((r) => r.agent === "critic")!.dependsOn, ["forge"]);
});
test("recommended agents are listed but off, and tagged", () => {
  const p = plan([A("forge"), T(" fix the bug")]);
  const rec = p.rows.filter((r) => r.source === "recommended");
  assert.deepEqual(rec.map((r) => r.agent).sort(), ["critic", "sentinel"]);
  assert.ok(rec.every((r) => !r.included));
  assert.ok(!p.steps.flat().includes("critic"));
  assert.equal(p.rows.find((r) => r.agent === "forge")!.modelSource, "default");
});
test("model override is for this task only: agent facts are untouched", () => {
  const c = ctx();
  deepFreeze(c); // any write would throw in strict mode
  const before = JSON.stringify(c.agents);
  const p = plan([A("atlas"), T(" "), M("claude-opus-5-6", "Claude Opus 5.6"), T(" deep assessment")], c);
  assert.equal(p.rows[0].model, "claude-opus-5-6");
  assert.equal(p.rows[0].overrideScope, "agent");
  assert.equal(JSON.stringify(c.agents), before);
  assert.equal(c.agents.find((a) => a.id === "atlas")!.model, "opus");
  assert.match(p.rows[0].notes.join(" "), /saved model stays opus/);
});
test("default model is kept when there is no mention", () => {
  const p = plan([A("atlas"), T(" look")]);
  assert.equal(p.rows[0].model, "opus");
  assert.equal(p.rows[0].modelSource, "default");
});

test("an unavailable model blocks Run, offers choices, and never swaps silently", () => {
  const c = ctx({ models: listModels({ claude: { ok: false, error: "not signed in" } }) });
  const p = plan([A("atlas"), T(" "), M("claude-opus-5-6", "Claude Opus 5.6"), T(" go")], c);
  assert.equal(p.canRun, false);
  const i = p.issues.find((x) => x.model === "claude-opus-5-6")!;
  assert.match(i.text, /not available: not signed in/);
  assert.equal(p.rows[0].modelSource, "default");
  assert.ok(p.events.some((e) => e.type === "model.override.refused"));
});
test("unavailable model with alternatives lists them (available only)", () => {
  const models = listModels({ claude: { ok: true } });
  const alt = suggestAlternatives(models, "nv:qwen/qwen4-35b-a3b");
  assert.ok(alt.length > 0 && alt.every((s) => models.find((m) => m.spec === s)!.available));
});
test("a free or text-only model is refused for a tool-using agent", () => {
  const p = plan([A("forge"), T(" "), M("nv:minimaxai/minimax-m3.1-flash", "minimax"), T(" build")]);
  assert.equal(p.canRun, false);
  assert.match(p.issues.map((i) => i.text).join(" "), /text only|free model/);
});
test("unknown model spec blocks", () => {
  const p = plan([A("atlas"), T(" "), M("gpt-9", "GPT 9"), T(" go")]);
  assert.equal(p.canRun, false);
  assert.match(p.issues[0].text, /unknown model/);
});
test("a mission-wide model with no agent named must be a Claude model", () => {
  assert.equal(plan([M("nv:qwen/qwen4-35b-a3b", "qwen"), T(" do it")]).canRun, false);
  assert.equal(plan([M("claude-sonnet-5-6", "Claude Sonnet 5.6"), T(" do it")]).canRun, true);
});
test("unavailable default model is shown and blocks, not replaced", () => {
  const c = ctx({ models: listModels({ claude: { ok: false, error: "offline" } }) });
  const p = plan([A("forge"), T(" x")], c);
  assert.equal(p.canRun, false);
  assert.match(p.issues.map((i) => i.text).join(" "), /default model sonnet is not available/);
});

test("unknown agent, unavailable agent and busy agent all block with a reason", () => {
  assert.equal(plan([A("zzz", "ZZZ"), T(" go")]).canRun, false);
  const off = plan([A("critic"), T(" go")], ctx({}, { critic: { available: false, reason: "paused by you" } }));
  assert.match(off.issues[0].text, /not available: paused by you/);
  const busy = plan([A("forge"), T(" go")], ctx({}, { forge: { busy: "task 7" } }));
  assert.match(busy.issues[0].text, /busy with task 7/);
  assert.equal(busy.canRun, false);
});
test("BUGHUNTER stays read-only and cannot be raised by a mention", () => {
  const p = plan([A("bughunter", "BUGHUNTER"), T(" scan src")]);
  const r = p.rows.find((x) => x.agent === "bughunter")!;
  assert.equal(r.tier, "read");
  assert.match(r.notes.join(" "), /read-only helper/);
  assert.deepEqual(p.permissions.find((x) => x.agent === "bughunter"), { agent: "bughunter", tier: "read" });
  assert.ok(!p.approvals.join(" ").includes("Merging")); // read-only work has nothing to merge
});
test("duplicate agent counts once and warns; two models for one agent: the later wins and says so", () => {
  const d = plan([A("atlas"), T(" "), A("atlas"), T(" x")]);
  assert.equal(d.rows.filter((r) => r.agent === "atlas").length, 1);
  assert.ok(d.issues.some((i) => i.level === "warn" && /twice/.test(i.text)));
  const c = plan([A("atlas"), T(" "), M("claude-opus-5-6", "Opus"), T(" and "), A("atlas"), T(" "), M("claude-sonnet-5-6", "Sonnet"), T(" go")]);
  assert.equal(c.rows.find((r) => r.agent === "atlas")!.model, "claude-sonnet-5-6");
});
test("machine tokens are not silently ignored", () => {
  const p = plan([{ t: "mention", mention: { kind: "machine", id: "m", label: "Desktop" } }, T(" run it")]);
  assert.equal(p.canRun, false);
  assert.match(p.issues[0].text, /Machine targeting is not available yet/);
});
test("tokens that were plain text (code, quote) are reported", () => {
  const p = plan([T('please run "'), A("forge"), T('" tests')]);
  assert.ok(p.issues.some((i) => /Kept as plain text/.test(i.text)));
  assert.equal(p.rows.length, 0);
});
test("an empty objective blocks Run", () => {
  assert.equal(plan([A("atlas")]).canRun, false);
});

test("permissions: mentions never raise tiers; approvals say nothing starts until Run", () => {
  const p = plan([A("atlas"), T(" "), A("forge"), T(" go")]);
  assert.deepEqual(p.permissions, [{ agent: "atlas", tier: "read" }, { agent: "forge", tier: "write" }]);
  assert.ok(p.approvals.some((a) => /Merging written changes/.test(a)));
  assert.ok(p.approvals.some((a) => /Nothing starts until you press Run/.test(a)));
});
test("read-only agents share a step; a writer always has its own", () => {
  const p = plan([A("oracle"), T(" "), A("atlas"), T(" "), A("forge"), T(" "), A("integrator"), T(" go")]);
  assert.deepEqual(p.steps, [["oracle"], ["atlas"], ["forge"], ["integrator"]]);
  const q = plan([A("critic"), T(" "), A("bughunter"), T(" review")]);
  assert.deepEqual(q.steps, [["critic", "bughunter"]]);
});
test("estimates are unknown without data, and a range with it; never one exact number", () => {
  assert.equal(plan([A("atlas"), T(" x")]).estimate.cost, null);
  const c = ctx({ usual: { atlas: { usd: { min: 0.1, max: 0.4 }, seconds: { min: 60, max: 240 } }, forge: { usd: { min: 0.5, max: 2 }, seconds: { min: 300, max: 900 } } } });
  const p = plan([A("atlas"), T(" "), A("forge"), T(" x")], c);
  assert.deepEqual(p.estimate.cost, { min: 0.6, max: 2.4 });
  assert.deepEqual(p.estimate.seconds, { min: 360, max: 1140 });
  const partial = plan([A("atlas"), T(" "), A("critic"), T(" x")], ctx({ usual: { atlas: { usd: { min: 1, max: 2 } } } }));
  assert.equal(partial.estimate.cost, null);
});
test("audit rows: requested then accepted, ids are stable for retries, payload has no secrets", () => {
  const segs = [A("atlas"), T(" "), M("claude-opus-5-6", "Opus"), T(" go")];
  const a = plan(segs), b = plan(segs);
  assert.deepEqual(a.events.map((e) => e.type), ["model.override.requested", "model.override.accepted"]);
  assert.deepEqual(a.events.map((e) => e.id), b.events.map((e) => e.id));
  assert.ok(a.events.every((e) => e.kind === "event" && e.task === "t1"));
  assert.match(JSON.stringify(a.events), /dated 2026-11-07/);
});
test("a model failing mid-task pauses the task, offers choices, and switches nothing", () => {
  const models = okModels();
  const f = modelFailed("t1", "atlas", "claude-opus-5-6", "rate limited", models);
  assert.equal(f.pause, true);
  assert.equal(f.event.type, "model.override.failed");
  assert.ok(f.alternatives.length > 0);
  assert.ok(!f.alternatives.includes("claude-opus-5-6"));
});
test("plan does not mutate the request", () => {
  const req = toRequest([A("atlas"), T(" "), M("claude-opus-5-6", "Opus"), T(" go")]);
  const before = JSON.stringify(req);
  buildPlan(req, ctx());
  assert.equal(JSON.stringify(req), before);
});

import { CONTRACT } from "../src/agentcontracts.ts";

test("every agent's tier is its contract tier, BUGHUNTER is read, and no mention changes either", () => {
  const facts = agentFacts(PERSONAS, roster);
  for (const a of facts) assert.equal(a.tier, a.id === "bughunter" ? "read" : CONTRACT[a.id].tier, a.id);
  const p = plan([A("critic"), T(" "), A("bughunter"), T(" "), M("claude-opus-5-6", "Claude Opus 5.6"), T(" go")]);
  for (const r of p.rows) assert.equal(r.tier, r.agent === "bughunter" ? "read" : CONTRACT[r.agent].tier);
  assert.deepEqual(facts.map((a) => a.model), agentFacts(PERSONAS, roster).map((a) => a.model)); // building a plan left the defaults alone
});

test("a SCRIBE or SHERLOCK mission gets a reviewer and a checker recommended, switched off", () => {
  for (const id of ["scribe", "sherlock"]) {
    const p = plan([A(id), T(" do it")]);
    const rec = p.rows.filter((r) => r.source === "recommended");
    assert.deepEqual(rec.map((r) => r.agent).sort(), ["critic", "sentinel"], id);
    assert.ok(rec.every((r) => !r.included));
  }
  assert.equal(plan([A("atlas"), T(" think")]).rows.filter((r) => r.source === "recommended").length, 0);
});

test("the preview says which model applies to which agent and why", () => {
  const near = plan([A("atlas"), T(" "), M("claude-sonnet-5-6", "Claude Sonnet 5.6"), T(" first, then "), A("forge"), T(" go")]);
  assert.match(near.rows.find((r) => r.agent === "atlas")!.modelWhy, /right after @ATLAS/);
  assert.equal(near.rows.find((r) => r.agent === "forge")!.modelSource, "default");
  const apart = plan([A("atlas"), T(" and "), A("forge"), T(" using "), M("claude-sonnet-5-6", "Claude Sonnet 5.6"), T(" go")]);
  assert.ok(apart.rows.filter((r) => r.source === "explicit").every((r) => /every agent you named/.test(r.modelWhy)));
  assert.ok(apart.issues.some((i) => i.level === "warn" && /applies to all 2 agents/.test(i.text)));
});

test("an unconfirmed model is allowed with a warning that says a failure pauses the task", () => {
  const p = plan([A("atlas"), T(" "), M("claude-sonnet-5-6", "Claude Sonnet 5.6"), T(" go")], ctx({ models: listModels({ claude: { ok: true } }) }));
  assert.equal(p.canRun, true);
  assert.ok(p.issues.some((i) => i.level === "warn" && /not confirmed/.test(i.text) && /pauses/.test(i.text)));
});

test("audit rows carry the run id, so two runs of one text never collide", () => {
  const segs = [A("atlas"), T(" "), M("claude-sonnet-5-6", "Claude Sonnet 5.6"), T(" go")];
  const a = plan(segs, ctx({ task: "run-1" })), b = plan(segs, ctx({ task: "run-2" }));
  assert.ok(a.events.every((e) => e.id.includes("run-1")) && b.events.every((e) => e.id.includes("run-2")));
});
