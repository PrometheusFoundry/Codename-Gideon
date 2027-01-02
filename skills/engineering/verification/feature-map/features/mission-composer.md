---
id: mission-composer
name: Mission composer and execution preview
files: src/mentions.ts, src/modelavail.ts, src/missionplan.ts, src/composerlogic.ts, src/composer.ts, src/composerdemo.ts, src/planview.ts, src/composerprobes.ts, src/composerrun.ts, src/composerwire.ts, src/msgqueue.ts
tests: tests/mentions.test.ts, tests/modelavail.test.ts, tests/missionplan.test.ts, tests/composerlogic.test.ts, tests/composerrun.test.ts, tests/composer-dom.test.ts, tests/msgqueue.test.ts
verify: node --test --experimental-strip-types tests/msgqueue.test.ts tests/mentions.test.ts tests/modelavail.test.ts tests/missionplan.test.ts tests/composerlogic.test.ts tests/composerrun.test.ts tests/composer-dom.test.ts
nav:
---

# Mission composer and execution preview

## Purpose

A typed-token editor where the user writes a mission and adds `@agent` and `@model` mentions. It produces a structured `MissionRequest`, then a plan preview. Nothing runs until the user presses Run.

## Where it lives

- `src/mentions.ts` (token types, `toRequest`, binding, code and quote protection)
- `src/modelavail.ts` (live model availability from probes, no fixed list)
- `src/missionplan.ts` (`buildPlan`, override checks, audit events)
- `src/composerlogic.ts` (menu ranking and keys, pure)
- `src/composer.ts` and `src/composer.css` (the editor and menu)
- `src/planview.ts` (the preview)
- `src/composerprobes.ts` (real checks: `claude auth status`, NVIDIA catalog, local model server tags, `agy models`)
- `src/composerrun.ts` (the Run gate: audit rows written once, the assignment brief for GIDEON)
- `src/msgqueue.ts` (the waiting list for typed messages GIDEON cannot take yet; mission.ts holds it, drains it one at a time and shows it)
- `src/composerwire.ts` (glue used by `src/command.ts`; `src/mission.ts` receives the brief)
- `src/composerdemo.ts` and `composer-demo.html` (dev-only demo page)

## How it works

The editor yields text and token segments. `toRequest` marks mentions inside code or quotes as plain text. `buildPlan` checks each model override against availability, provider, tier and agent contract, then lists agents, models, order, approvals and limits. A refused override blocks Run and offers alternatives.

## How to access

In the Chat box and the GIDEON dock (`src/command.ts`). Plain text and `@console` lines take the old path. Dev demo: `npx vite`, then open `/composer-demo.html`.

## Dependencies

`src/personas.ts` and `src/models.ts` (facts), `src/agentcontracts.ts` (tier ceilings), `src/mission.ts` (ROSTER; `give()` takes the brief), the run log (`runlog_append`).

## How to reproduce

Open the demo page, type `@atl`, press Enter, then Plan.

## How to verify

Run the `verify` command in the header.

## Gotchas

- A mention is a request, never a permission. Tier comes from the agent table and cannot be raised.
- An override covers one task. It never changes a saved model.
- Roster agents need tools, so only Claude models can override them.
