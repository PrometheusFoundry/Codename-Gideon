import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { personaFor } from "../src/personas.ts";

// mission.ts imports Tauri and the DOM, so it is checked as text.
const mission = readFileSync(new URL("../src/mission.ts", import.meta.url), "utf8");
const floorplan = readFileSync(new URL("../src/floorplan.ts", import.meta.url), "utf8");

test("contract carries the floorplan, apply and paid-action rules", () => {
  for (const s of ["Never run scripts/apply-baseline.sh with --apply", "floorplan/graph.json", "never run scripts from a project's floorplan/", "Paid actions:", "aegis-threat-model"]) assert.ok(mission.includes(s), s);
});
test("private diffs stay off free models unless the user allows it", () => {
  assert.ok(mission.includes("send a private diff to gideon llm only if the user has said"));
  assert.ok(!mission.includes("gideon llm strong with the diff"));
});
test("researcher is read-only and apply-baseline --apply is disallowed", () => {
  const researcher = mission.match(/^\s+researcher: \{[\s\S]*?tools: \[(.*?)\]/m);
  assert.ok(researcher, "researcher on the roster");
  assert.equal(researcher[1], '"Read", "Grep", "Glob", "WebSearch", "WebFetch", "Skill"');
  assert.ok(mission.includes('--disallowedTools ${arg("Bash(*apply-baseline*--apply*)")}'));
});
test("floorplan can be added from the rail", () => {
  assert.ok(readFileSync(new URL("../index.html", import.meta.url), "utf8").includes('data-add="floorplan"'));
});
test("floorplan view executes nothing from the repo", () => {
  assert.ok(!floorplan.includes("run_cmd") && !floorplan.includes("query.mjs"));
});
test("debugger, security and docs are on the roster, delegable and mapped to their personas", () => {
  for (const [k, p, writes] of [["debugger", "sherlock", false], ["security", "aegis", false], ["docs", "scribe", true]] as const) {
    const m = mission.match(new RegExp(String.raw`^  ${k}: \{([\s\S]*?)\n  \},`, "m"));
    assert.ok(m, k);
    for (const f of ["description:", "prompt:", "tools: [", "model:"]) assert.ok(m[1].includes(f), `${k} ${f}`);
    const tools = m[1].match(/tools: \[(.*?)\]/)![1];
    assert.equal(/"Edit"|"Write"/.test(tools), writes, `${k} tools`);
    assert.ok(mission.includes(`${k} (`), `${k} in contract team line`);
    assert.equal(personaFor(k).id, p, k);
  }
});

test("Fable 5.2 is a selectable orchestrator label; the default stays Opus 5.5", () => {
  assert.ok(mission.includes('"claude-fable-5-2": "Fable 5.2"'));
  assert.ok(mission.includes('model: "claude-opus-5-5", opusSet: true'));
});
test("mission wiring: raw report kept apart, fail-closed verdict, guarded relaunch/failover, send result checked", () => {
  assert.ok(mission.includes("c.lastRaw"));
  assert.ok(mission.includes("missionVerdict(c.subs, c.wrote, acIds)") && mission.includes("!b.agent_id && WRITE_TOOLS.has(b.tool_name)"));
  assert.ok(mission.includes("failingOver"));
  assert.ok(/try \{[\s\S]*\} finally \{\s*relaunching = false;/.test(mission));
  assert.ok(mission.includes("writeRunLog(c, verdictLabel(verdict)") && mission.includes('model: c.model, verdict,'));
});
test("review and escalation follow the code-review and model-choice articles", () => {
  for (const s of ["also on the base commit in code the diff does not touch", "keeps its severity", "Name the bug class once", "check only what changed since the last round", "fail SPEC for any not fixed", "add a self-check it must pass", "then raise its effort one level, then move it up one model", "After three failed fix rounds on one change, stop and ask the user", "re-read the original task and its AC lines"]) assert.ok(mission.includes(s), s);
});
test("contract carries the ChiefGyk3D-suite rules (done means verified, shared tree, targeted tests)", () => {
  for (const s of ["Done means verified:", "Several sessions share this working tree", "npm run impacted --"]) assert.ok(mission.includes(s), s);
  assert.ok(mission.includes('import { checkCommand } from "./cmdguard"'));
});
