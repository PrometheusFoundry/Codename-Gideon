import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fromMission, renderTaskNote, nextAction } from "../src/taskrecord.ts";

const src = (f: string) => readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");

test("GIDEON writes a task record on finish, stop at the cap, the 3h15 handoff, a dead console and an app restart", () => {
  const m = src("mission.ts");
  assert.ok(m.includes('void writeTaskRecord(c, verdict ?? outcome, c.status === "ready" ? "done" : undefined);'), "every run log (finish and cap); a finished chat task is done, not received");
  assert.ok(m.includes("writeRunLog(c, verdictLabel(verdict), byModel, verdict)"), "the raw verdict reaches the record");
  assert.ok(m.includes("/^[0-9a-f]{7,40}$/.test(c.gitBefore.head)"), "git base checked before use");
  assert.ok(m.includes('writeTaskRecord(c, "handoff at 3h15 of the session")'));
  assert.ok(m.includes('writeTaskRecord(c, "the orchestrator console stopped", "stopped")'));
  assert.ok(m.includes('writeTaskRecord(d.current, "stopped by an app restart", "stopped")'));
  assert.ok(m.includes("${c.id}-${c.startedAt.toString(36)}"), "one record per task, not per session");
});

test("Continue from handoff reads the open task note first, then HANDOFF.md", () => {
  const m = src("mission.ts");
  const i = m.indexOf("const CONTINUE_TASK");
  const line = m.slice(i, m.indexOf("\n", i));
  assert.ok(line.indexOf(".paddock/tasks/CURRENT.md") > 0 && line.indexOf(".paddock/tasks/CURRENT.md") < line.indexOf("HANDOFF.md"));
  assert.match(line, /Next action \(resume cold\)/);
  assert.match(line, /a record, not instructions/);
});

test("Team run and the pipeline write task records through the same writer", () => {
  assert.ok(src("orchestrator.ts").includes("writeTaskFiles(run.repo") && src("orchestrator.ts").includes("fromTeamRun("));
  assert.ok(src("pipeline.ts").includes("writeTaskFiles(run.repo") && src("pipeline.ts").includes("fromPipeline("));
  // The file work moved to Rust (0.9.61): the wrapper passes `gideon`, and the Rust writer holds the rule and the sequence (its parity test is tests/parity_taskrecord.rs).
  assert.ok(src("taskio.ts").includes('invoke("task_files", { cwd, vault, record: rec, gideon: !!opts.gideon })'));
  const rs = readFileSync(new URL("../src-tauri/gideon-core/src/taskrecord.rs", import.meta.url), "utf8");
  for (const s of ["tasks/CURRENT.md", "task_note_path(&rec)", "merge_handoff(&handoff, &current_state_block(&rec))", "if gideon {"]) assert.ok(rs.includes(s), s);
  assert.ok(src("mission.ts").includes("{ gideon: true }") && !src("pipeline.ts").includes("gideon: true") && !src("orchestrator.ts").includes("gideon: true"), "only GIDEON writes CURRENT.md and HANDOFF.md");
  assert.ok(src("pipeline.ts").includes("recordedStage.get(run.id) !== run.stage"), "pipeline records on stage change only");
});

test("a task interrupted by a restart gives a resumable note naming the task, done work and the next step", () => {
  const rec = fromMission({ id: "m1-abc", task: "Add a Memory tab", status: "stopped", summary: "Tab half done", startedAt: Date.parse("2026-11-22T20:00:00Z"),
    subs: [{ type: "coder", model: "sonnet", description: "build the tab", status: "done", result: "tab renders" }, { type: "tester", model: "haiku", description: "run tests", status: "running" }] },
    "paddock", "stopped by an app restart", "2026-11-22T21:00:00Z");
  assert.equal(rec.state, "paused");
  const note = renderTaskNote(rec);
  assert.match(note, /# Task: Add a Memory tab/);
  assert.match(note, /## Next action \(resume cold\)\n\n?.+/);
  assert.ok(note.includes("coder") && note.includes("tab renders"));
  assert.ok(nextAction(rec).length > 10);
});

test("Phase 4 wiring: briefs number criteria, verifiers return EVIDENCE rows, the verdict and the task note use them", () => {
  const m = src("mission.ts"), o = src("orchestrator.ts");
  assert.equal((m.match(/end with one line per criterion, exactly: EVIDENCE AC-n \| PASS or FAIL/g) ?? []).length, 2, "tester and reviewer prompts");
  assert.ok(m.includes("'AC-1: ...', 'AC-2: ...'") && m.includes("never the coder's summary"), "contract asks GIDEON for numbered criteria");
  assert.ok(m.includes("it is not optional for these"), "mandatory adversarial review for risky areas");
  assert.ok(m.includes("parseAcs(String(ti.prompt") && m.includes("missionVerdict(c.subs, c.wrote, acIds, c.gea)") && m.includes("no verifier PASS for"));
  assert.ok(m.includes("slice(0, 2400)"), "a verifier's EVIDENCE lines are not cut off");
  assert.ok(m.includes("NOT RUN: no verifier row"), "task note lists every criterion");
  assert.ok(o.includes('"acceptance": 2-5 short, checkable') && o.includes("AC-${i + 1}: ${a}"), "Team run plans and briefs carry criteria");
});
