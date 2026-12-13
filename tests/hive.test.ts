// Tests for src/hive.ts. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { spiral, deriveHives, deriveFlow, toLangflow } from "../src/hive.ts";
import { deriveBoard, type Input } from "../src/agile.ts";
import { DEFAULT_MISSION_MODEL } from "../src/models.ts";
import { PERSONA, PERSONAS, personaFor, personaModel } from "../src/personas.ts";
import { sprite } from "../src/sprites.ts";

const NOW = 10_000_000;
const roster = { Explore: { model: "haiku" }, coder: { model: "sonnet" }, reviewer: { model: "sonnet" }, tester: { model: "haiku" } };
const cards = (o: Partial<Input>) => deriveBoard({ now: NOW, backlog: [], nodes: [], pipelines: [], outcomes: [], ...o }).flatMap((c) => c.cards);
const mission = (o: object = {}) => ({ id: "m", kind: "mission", title: "Ship it", project: "Gideon", status: "working", agent: "GIDEON", model: "claude-opus-5-5", at: NOW - 1000, startedAt: NOW - 5000,
  subs: [{ type: "coder", model: "sonnet", description: "Write hive.ts", status: "running", startedAt: NOW - 4000, tools: {} }, { type: "Explore", model: "haiku", description: "Find files", status: "done", startedAt: NOW - 4500, endedAt: NOW - 4200, tools: {} }], ...o }) as Input["nodes"][number];

test("spiral: centre, then six neighbours, unique coords", () => {
  const s = spiral(19);
  assert.deepEqual(s[0], [0, 0]);
  assert.equal(new Set(s.map((p) => p.join())).size, 19);
  for (const [q, r] of s.slice(1, 7)) assert.equal(Math.max(Math.abs(q), Math.abs(r), Math.abs(-q - r)), 1);
});

test("hive: roster seats are always there; live mission lights the hub and its sub-agents", () => {
  const [h, idle] = deriveHives(cards({ nodes: [mission()] }), ["Gideon", "Crossload"], roster, NOW);
  assert.equal(h.project, "Gideon"); assert.equal(idle.project, "Crossload");
  const by = (n: string) => h.cells.find((c) => c.name === n)!;
  assert.equal(h.cells[0].role, "hub"); assert.equal(by("GIDEON").state, "running");
  assert.equal(by("FORGE").state, "running"); assert.equal(by("FORGE").task, "Write hive.ts"); assert.equal(by("FORGE").model, "sonnet");
  assert.equal(by("ORACLE").state, "done"); assert.equal(by("SENTINEL").state, "idle"); assert.equal(by("SENTINEL").model, "haiku");
  assert.equal(h.active, 1);
  assert.ok(idle.cells.every((c) => c.state === "idle"));
  assert.deepEqual(h.cells.map((c) => c.name), PERSONAS.map((p) => p.name), "the eighteen personas are the seats, in order");
});

test("hive: waiting projects sort first; Claude threads and consoles become extra cells", () => {
  const work = [{ id: "w", title: "Fix Safari", project: "Crossload", status: "needs-you", agent: "Claude thread", model: "opus", at: NOW - 10 }];
  const hs = deriveHives(cards({ nodes: [mission()], work }), ["Gideon"], roster, NOW);
  assert.equal(hs[0].project, "Crossload"); assert.equal(hs[0].waiting, 1);
  const x = hs[0].cells.find((c) => c.name === "GIDEON")!;
  assert.equal(x.state, "waiting"); assert.equal(x.cardId, "w:w");
  assert.equal(hs[0].cells.find((c) => c.name === "DISPATCH")!.state, "idle", "a thread is not routing work");
  assert.equal(hs[0].active, 1, "work on the hub alone still counts the project as busy");
});

test("hive: old finished work does not light cells", () => {
  const hs = deriveHives(cards({ nodes: [mission({ status: "idle", at: NOW - 3 * 3600000, subs: [] })] }), ["Gideon"], roster, NOW);
  assert.ok(hs[0].cells.every((c) => c.state === "idle"));
});

test("flow: follows the v2.0 request-to-task order, live edges up to the furthest live node, reviewer goes to verify", () => {
  const m = mission(); (m.subs as any).push({ type: "reviewer", model: "sonnet", description: "Review", status: "running", startedAt: NOW - 100, tools: {} });
  const c = cards({ nodes: [m] }), [h] = deriveHives(c, ["Gideon"], roster, NOW), f = deriveFlow(h, c, NOW);
  const byLayer = (l: number) => f.nodes.filter((n) => n.layer === l).map((n) => n.label);
  assert.deepEqual([1, 2, 3, 4, 6, 7].map((l) => byLayer(l)[0]), ["GIDEON", "TRANSCRIBER", "SAFO", "DISPATCH", "Verify", "SCRIBE"]);
  assert.equal(f.nodes.at(-1)!.layer, 8); assert.equal(f.nodes.at(-1)!.kind, "outcome");
  assert.ok(byLayer(5).length && !byLayer(5).some((n) => ["TRANSCRIBER", "SAFO", "DISPATCH", "SCRIBE"].includes(n)), "the steps have their own columns, not the specialists column");
  const out = (id: string) => f.edges.filter((e) => e.from === id).map((e) => e.to);
  assert.deepEqual(out("router"), ["transcriber"]); assert.deepEqual(out("transcriber"), ["safo"]); assert.deepEqual(out("safo"), ["dispatch"]);
  assert.ok(out("dispatch").length === byLayer(5).length); assert.deepEqual(out("a:forge"), ["verify"]); assert.deepEqual(out("verify"), ["scribe"]); assert.deepEqual(out("scribe"), ["out"]);
  assert.ok(f.edges.find((e) => e.from === "safo")!.live, "the path to a live agent lights through idle steps");
  assert.ok(!f.edges.find((e) => e.from === "scribe")!.live, "nothing past the furthest live node lights");
  assert.equal(f.nodes.find((n) => n.id === "transcriber")!.state, "idle", "a step that did not run stays idle");
  assert.ok(f.nodes.some((n) => n.kind === "agent" && n.label === "FORGE" && n.who === "forge"));
  assert.ok(!f.nodes.some((n) => n.kind === "agent" && n.label === "CRITIC"));
  assert.equal(f.nodes.find((n) => n.id === "verify")!.state, "running");
  assert.ok(f.edges.some((e) => e.from === "router" && e.live));
  const lf = toLangflow("Gideon", f, NOW);
  assert.equal(lf.data.nodes.length, f.nodes.length); assert.ok(lf.data.nodes.every((n) => n.type === "noteNode"));
});

test("flow: idle project shows standby roster and a placeholder task", () => {
  const [h] = deriveHives([], ["Gideon"], roster, NOW), f = deriveFlow(h, [], NOW);
  assert.equal(f.nodes.find((n) => n.kind === "task")!.label, "No active task");
  assert.ok(f.nodes.filter((n) => n.kind === "agent").length >= 1);
  assert.ok(f.edges.every((e) => !e.live));
});

test("personas: every crew member shows a model, from its sub-agent type or its agent file; STANDBY has none", () => {
  const all = { ...roster, architect: { model: "opus" } };
  for (const p of PERSONAS) assert.equal(!!personaModel(p, all), p.id !== "standby", p.id);
  assert.equal(personaModel(PERSONA.gideon, all), DEFAULT_MISSION_MODEL);
  assert.equal(personaModel(PERSONA.forge, all), "sonnet"); assert.equal(personaModel(PERSONA.safo, all), "haiku"); assert.equal(personaModel(PERSONA.critic, all), "opus");
  assert.equal(PERSONAS.filter((p) => !p.ghost).length, 17);
});

test("personas: roster types, pipeline stages and threads map to the right crew member", () => {
  const m = (n: string) => personaFor(n).name;
  assert.equal(m("Explore"), "ORACLE"); assert.equal(m("coder"), "FORGE"); assert.equal(m("quick-edit"), "FORGE"); assert.equal(m("general-purpose"), "FORGE");
  assert.equal(m("tester"), "SENTINEL"); assert.equal(m("reviewer"), "SENTINEL"); assert.equal(m("KEEPER"), "RELEASE"); assert.equal(m("scout"), "ORACLE"); assert.equal(m("MNEMOSYNE"), "SCRIBE"); assert.equal(m("architect"), "ATLAS"); assert.equal(m("researcher"), "ORACLE");
  assert.equal(m("Code review"), "CRITIC"); assert.equal(m("Approver"), "CRITIC"); assert.equal(m("Security"), "AEGIS"); assert.equal(m("Spec"), "TRANSCRIBER");
  assert.equal(m("UX"), "ATLAS"); assert.equal(m("Builder"), "FORGE"); assert.equal(m("debugger"), "SHERLOCK"); assert.equal(m("perf-profiler"), "VECTOR");
  assert.equal(m("rollback"), "PHOENIX"); assert.equal(m("Claude thread"), "GIDEON"); assert.equal(m("end-to-end testing"), "INTEGRATOR");
  assert.equal(m("deploy"), "RELEASE"); assert.equal(m("workflow steward"), "SAFO"); assert.equal(m("prompt tuning"), "EVOLVE"); assert.equal(m("handoff writer"), "SCRIBE");
  assert.equal(m("mystery-bot"), "STANDBY"); assert.equal(m(""), "STANDBY");
  assert.equal(new Set(PERSONAS.map((p) => p.id)).size, 18);
});

test("sprites: every persona renders in every state, typing frames only while running", () => {
  for (const p of PERSONAS) for (const st of ["idle", "running", "waiting", "done", "failed", "queued"] as const) {
    const s = sprite(p, st);
    assert.match(s, /^<svg class="sp st-/); assert.ok(s.includes("spBody") && s.includes("spEyes"));
    assert.equal(s.includes("spF1"), st === "running");
    assert.ok(!/undefined|NaN/.test(s), `${p.id}/${st}`);
  }
});

test("rooms: every persona/pose grid uses only palette colours", async () => {
  const { bodyGrid, palette } = await import("../src/rooms.ts");
  for (const p of PERSONAS) {
    const pal = palette(p);
    for (const pose of ["stand", "walk", "sit", "type"] as const) for (const look of [-1, 0, 1] as const)
      for (const row of bodyGrid(p, pose, look)) for (const c of row) if (c !== ".") assert.ok(pal[c], `${p.id} ${pose} '${c}'`);
  }
});

test("crewView: one member per persona, busiest state wins, project filter", async () => {
  const { crewView } = await import("../src/hive.ts");
  const hives = deriveHives(cards({ nodes: [mission()] }), ["Gideon", "Other"], roster, NOW);
  const all = crewView(hives);
  assert.equal(Object.keys(all).length, PERSONAS.length);
  assert.equal(all.forge.state, "running");
  assert.equal(all.forge.model, "sonnet");
  const other = crewView(hives, "Other");
  assert.notEqual(other.forge.state, "running");
});
