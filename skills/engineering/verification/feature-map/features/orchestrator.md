---
id: orchestrator
name: Orchestrator and Mission
files: src/agents.ts, src/skillcontract.ts, src/agentstats.ts, src/workflow.ts, src/workflowstore.ts, src/workflowexec.ts, src/workflowio.ts, src/orchestrator.ts, src/mission.ts, src/router.ts, src/localtiers.ts, src/localfirst.ts, src/classify.ts, src/sessionclock.ts, src/stall.ts, src/liveness.ts, src/hive.ts, src/nodes.ts, src/provider.ts, src/providers.ts, src/contextpack.ts
tests: tests/orchestrator-graph.test.ts, tests/mission-contract.test.ts, tests/router.test.ts, tests/classify.test.ts, tests/sessionclock.test.ts, tests/stall.test.ts, tests/liveness.test.ts, tests/hive.test.ts, tests/pipeline.test.ts, tests/provider.test.ts, tests/providers.test.ts, tests/contextpack.test.ts
verify: node scripts/gea.mjs verify --profile quick --task orchestrator
nav: overview, workflows, agents
---

# Orchestrator and Mission

## Purpose

GIDEON's planning, delegation and routing: Mission cards, the worker graph, the model router, the task classifier, and the session clock and stall checks that guard long runs.

## Where it lives
- `src/contextpack.ts` and `scripts/contextpack.ts` (`npm run context -- "<task>"`: the feature-map entries, invariants, earlier notes and known bugs that match a task, with a source on every line and a size cap; no model call, no new store; paste it into a brief)

- `src/agents.ts`
- `src/skillcontract.ts`
- `src/agentstats.ts`
- `src/workflow.ts`
- `src/workflowstore.ts`
- `src/workflowexec.ts`
- `src/workflowio.ts`
- `src/orchestrator.ts`
- `src/mission.ts`
- `src/router.ts`
- `src/localtiers.ts`
- `src/localfirst.ts`
- `src/provider.ts`
- `src/classify.ts`
- `src/sessionclock.ts`
- `src/stall.ts`
- `src/liveness.ts`
- `src/hive.ts`
- `src/nodes.ts`
- `src/providers.ts`

## How it works

src/mission.ts holds ROSTER and the sub-agent contract; src/orchestrator.ts builds and runs the worker graph (fixGraph in src/taskstate.ts removes dependency cycles); src/router.ts picks the model tier (src/localtiers.ts holds the local llama-server tiers for read-only jobs); src/classify.ts gives a deterministic routing hint without a model call.

## How to access

Open Overview (key 1) for the GIDEON chat and running work; Workflows (key 5) for the agent hive and flow; Agents (key 6) for the roster.

## Dependencies

Pure TypeScript modules under src/ (no DOM, no Tauri) unless noted; the app entry src/main.ts wires them to the UI. Rust twins live in src-tauri/gideon-core where a module says so.

## How to reproduce

Run `node --test --experimental-strip-types tests/orchestrator-graph.test.ts tests/router.test.ts tests/provider.test.ts tests/providers.test.ts`. A live mission needs the installed app and is not driven by gideon-verify.

## How to verify

`node scripts/gea.mjs verify --profile quick --task orchestrator` runs type-check, lint and the tests this change impacts. Add `--profile standard` before a push. Covered by: `tests/orchestrator-graph.test.ts`, `tests/mission-contract.test.ts`, `tests/router.test.ts`, `tests/classify.test.ts`, `tests/sessionclock.test.ts`, `tests/stall.test.ts`, `tests/liveness.test.ts`, `tests/hive.test.ts`, `tests/pipeline.test.ts`, `tests/provider.test.ts`, `tests/providers.test.ts`.

## Gotchas

- A passing unit test does not prove the screen works; the runtime check is separate.
- Do not mark this feature verified from an agent's own report; read the evidence record in `.gea/evidence/`.
