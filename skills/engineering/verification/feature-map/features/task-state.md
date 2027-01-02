---
id: task-state
name: Task state, evidence and records
files: src/taskstate.ts, src/evidence.ts, src/geaevidence.ts, src/taskrecord.ts, src/taskio.ts, src/outcomes.ts, src/outlog.ts, src/taskexec.ts, src/gicagents.ts, src/gicmodels.ts, src/checkpoint.ts, src/checkpointio.ts, src/modelout.ts, src/wscheckpoint.ts, src/runlogio.ts, src/phoenix.ts, src/runfeed.ts, src/floorcheckpoint.ts, src/floorcheckpointui.ts, src/agentcontracts.ts, src/handoffcheck.ts, src/complexity.ts, src/runrows.ts, src/scoreboard.ts, src/independence.ts
tests: tests/taskstate.test.ts, tests/evidence.test.ts, tests/geaevidence.test.ts, tests/taskrecord.test.ts, tests/taskcontinuity.test.ts, tests/outcomes.test.ts, tests/modelout.test.ts, tests/wscheckpoint.test.ts, tests/floorcheckpoint.test.ts, tests/agentcontracts.test.ts, tests/handoffcheck.test.ts, tests/geagap.test.ts, tests/complexity.test.ts, tests/runrows.test.ts, tests/qualitystats.test.ts, tests/scoreboard.test.ts, tests/independence.test.ts, tests/taskexec.test.ts, tests/gicagents.test.ts, tests/gicmodels.test.ts
verify: node scripts/gea.mjs verify --profile quick --task task-state
nav: tasks
---

# Task state, evidence and records

## Purpose

One state vocabulary for workers, Missions and the pipeline; the rule that done needs test evidence; the task record and the outcomes log.

## Where it lives

- `src/taskstate.ts`
- `src/evidence.ts`
- `src/geaevidence.ts`
- `src/taskrecord.ts`
- `src/taskio.ts`
- `src/outcomes.ts`
- `src/outlog.ts`
- `src/checkpoint.ts`
- `src/wscheckpoint.ts`
- `src/checkpointio.ts`
- `src/modelout.ts`
- `src/runlogio.ts`
- `src/phoenix.ts`
- `src/runfeed.ts` (the Run log tab in the Activity panel: plain sentences for run log rows, read-only)
- `src/floorcheckpoint.ts`
- `src/floorcheckpointui.ts`
- `src/agentcontracts.ts` (the written contract of each agent; the drift test checks it against ROSTER, scope.ts, personas.ts and AGENTS.md)
- `src/complexity.ts` (DISPATCH advice: a 0 to 10 score and the step-up from a roster model; logged, never acted on)
- `src/taskexec.ts` (GIC phase 1: one TaskExecution per task joined from outcomes rows; pure, shadow only, unknown fields stay undefined; see `docs/architecture/gic-assessment.md`)
- `src/gicagents.ts` (GIC phase 2: agent performance by task type from TaskExecution records, ranked by verified rate only, "not enough data" under MIN_TASKS; advice only)
- `src/gicmodels.ts` (GIC phase 3: model performance by task type from TaskExecution records; escalation models are shown, never recommended; advice only)
- `src/scoreboard.ts` (the Agent scoreboard card on the Command Matrix page: verified rate, cost per verified task, rework, sample size, difficulty, trend; the numbers come from `qualityStats` and `qualityTrend` in src/agentstats.ts)
- `src/independence.ts` (a risky code change needs a reviewer from a different model family than the coder; mission.ts warns, or blocks "verified" when the setting requireIndependent is on)
- `src/runrows.ts` (one outcomes row per finished sub-agent run: own verdict, seconds, estimated cost)
- `src/handoffcheck.ts` (flags a VERIFIED report with no GEA record id; `geaGap` in evidence.ts is the same rule for a whole task, enforced when the `requireGea` setting is on)

## How it works

src/taskstate.ts defines 17 states, legal transitions and mappings from the older enums; src/evidence.ts turns tester and reviewer replies into a verdict (verified, unverified, failed); src/geaevidence.ts summarizes the newest GEA evidence record (loaded in the background by src/mission.ts) so a trusted record can stand in for a tester report or fail a task, and an untrusted chain caps it at unverified; src/taskrecord.ts renders the record; src/checkpoint.ts holds resumable task checkpoints. Pure modules: no DOM, no Tauri.

## How to access

Tasks page (key 4) lists everything running or finished. Task records are written under the project's task folder by taskio.ts.

## Dependencies

Pure TypeScript modules under src/ (no DOM, no Tauri) unless noted; the app entry src/main.ts wires them to the UI. Rust twins live in src-tauri/gideon-core where a module says so.

## How to reproduce

Run `node --test --experimental-strip-types tests/taskstate.test.ts tests/evidence.test.ts tests/taskrecord.test.ts tests/wscheckpoint.test.ts tests/floorcheckpoint.test.ts`. Rust parity: `npm run test:rust`.

## How to verify

`node scripts/gea.mjs verify --profile quick --task task-state` runs type-check, lint and the tests this change impacts. Add `--profile standard` before a push. Covered by: `tests/taskstate.test.ts`, `tests/evidence.test.ts`, `tests/taskrecord.test.ts`, `tests/taskcontinuity.test.ts`, `tests/outcomes.test.ts`, `tests/modelout.test.ts`, `tests/wscheckpoint.test.ts`, `tests/floorcheckpoint.test.ts`.

## Gotchas

- A passing unit test does not prove the screen works; the runtime check is separate.
- Do not mark this feature verified from an agent's own report; read the evidence record in `.gea/evidence/`.
