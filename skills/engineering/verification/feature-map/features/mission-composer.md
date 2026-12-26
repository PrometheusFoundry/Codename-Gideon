---
id: mission-composer
name: Mission composer and execution preview
files: src/mentions.ts, src/modelavail.ts, src/missionplan.ts, src/composerlogic.ts, src/composer.ts, src/composerdemo.ts, src/planview.ts
tests: tests/mentions.test.ts, tests/modelavail.test.ts, tests/missionplan.test.ts, tests/composerlogic.test.ts
verify: node --test --experimental-strip-types tests/mentions.test.ts tests/modelavail.test.ts tests/missionplan.test.ts tests/composerlogic.test.ts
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
- `src/composerdemo.ts` and `composer-demo.html` (dev-only demo page)

## How it works

The editor yields text and token segments. `toRequest` marks mentions inside code or quotes as plain text. `buildPlan` checks each model override against availability, provider, tier and agent contract, then lists agents, models, order, approvals and limits. A refused override blocks Run and offers alternatives.

## How to access

Not wired into the app yet (phase 1 adds new files only). Dev demo: `npx vite`, then open `/composer-demo.html`.

## Dependencies

`src/personas.ts` and `src/models.ts` (facts), `src/mission.ts` (ROSTER, read by the caller, not imported here).

## How to reproduce

Open the demo page, type `@atl`, press Enter, then Plan.

## How to verify

Run the `verify` command in the header.

## Gotchas

- A mention is a request, never a permission. Tier comes from the agent table and cannot be raised.
- An override covers one task. It never changes a saved model.
- Roster agents need tools, so only Claude models can override them.
