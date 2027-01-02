---
id: model-eval
name: Model evaluation lab
files: src/modeleval.ts
tests: tests/modeleval.test.ts
verify: node scripts/gea.mjs verify --profile quick --task model-eval
nav:
---

# Model evaluation lab

## Purpose
Fixed synthetic tests for models, deterministic grading, run planning and advice for DISPATCH, kept apart from real task results.

## Where it lives
- `src/modeleval.ts`
- Not wired into the mission flow yet; see `docs/research/chiefgyk3d/MODEL_EVALUATION_LAB.md`.

## How it works
CASES holds ten built-in prompts in seven categories with graders. planRun skips unavailable, escalation and (without permission) outside-provider models. summarize, dispatchHint and compareToReal turn results into advice; nothing changes a model assignment.

## How to access
Not reachable from the UI yet. Never run against a real model.

## Dependencies
src/models.ts (isEscalationModel), src/gicmodels.ts (type only).

## How to reproduce
`node --test --experimental-strip-types tests/modeleval.test.ts`

## How to verify
`node scripts/gea.mjs verify --profile quick --task model-eval`. Covered by: tests/modeleval.test.ts.

## Gotchas
- Idea from a studied Apache-2.0 reference (see `docs/research/ylove/LICENSING_REVIEW.md`); no code or text copied.
- Pure module: it decides and reports, it starts nothing. GIDEON stays the only orchestrator.
