---
name: gideon-verify
description: Verify a change to Gideon with evidence. Use before reporting any coding task done, when an agent must prove a change works, when a bug report is vague (read the feature map first), or when a verification result must be recorded for GIDEON. Not for deciding acceptance: GIDEON decides.
---

# gideon-verify

Prove the change works. Do not say it works. GIDEON reads the evidence and decides to accept, reject or send back. You never mark your own work verified.

Run everything from the repository root. One command is the standard path; do not write your own scripts:

```powershell
node skills/engineering/verification/gideon-verify.mjs <command> --task <task-id>
```

Engine and record format: `scripts/gea.mjs`, `docs/gea/README.md`.

## Before you change code
1. `inspect`: what is running, which tools exist, last evidence, map health. Stop if `node_modules` is missing (`npm ci`).
2. Read `feature-map/README.md`, then the feature file for the area. A vague report ("the third tab flickers") maps to a feature through "How to access".
3. `snapshot --task <id>`: record the tree as a baseline.

## While you work
Fix the cause, not the symptom. Reproduce first. A test you delete or skip to get green is a failure, and `regression` catches a falling test count.

## Before you hand back
| Command | Does | Needs |
|---|---|---|
| `lint`, `build`, `test` | one check each, writes an evidence record | node_modules |
| `regression` | all tests, and fails if the test count fell | node_modules |
| `runtime` | serves `dist/`, drives it over CDP in a throwaway headless Chrome or Edge (Tauri layer stubbed), walks every nav item, checks console and page errors, failed requests, DOM, load time, heap, long tasks against `runtime-budget.json`; `--baseline` stores a baseline, later growth over 25% warns; screenshots go to `.gea/runtime/` | `dist/` (`npx vite build`) and a Chrome, Edge or Chromium (`GIDEON_CHROME` to override) |
| `performance` | LLM latency regression (`scripts/perf.mjs`) | the app's `llm-usage.jsonl` |
| `arch` | architecture rules: no cycles, tested core free of DOM and Tauri, forbidden patterns | none |
| `garden` | gardener report (never edits): stale doc references, unused dependencies, duplicate blocks, dead exports, large modules, and rules it proposes; `--fail-on medium` for a cleanup branch | none |
| `handoff check <file>` | validates your handoff against `skills/engineering/playbooks/README.md` | none |
| `dashboard` | writes `.gea/dashboard.html` from the real records for a person to read | none |
| `map check` | feature map valid and covers every `src/` module | none |
| `report --last` | shows the newest record; re-checks its hash | a prior run |

For a whole change use `node scripts/gea.mjs verify --profile quick|standard|deep|release --task <id>`. Quick for fixes, standard before a push.

## Reading results
- `PASS` is the only pass. `NOT_RUN`, `BLOCKED` and `NOT_APPLICABLE` are never reported as passed.
- Exit 0 verified, 1 failed, 2 usage, 3 incomplete, 4 awaiting approval.
- A failure record names the failing tests, tsc errors with file and line, or map findings. Fix those and run again. After two failed rounds, stop and report to GIDEON.

## Playbooks
How to work, by task type: `skills/engineering/playbooks/` (debug, feature, prototype, refactor, review).

## Handoff (always)
Report to GIDEON: objective, files changed, decisions, commands run with the evidence record id, what was NOT run and why, open issues, next action. Start with one status word from `AGENTS.md`.

## Proof standards
- Use the real path a user or caller takes, not a test-only entry.
- Capture the action and the resulting state.
- Never write to `%APPDATA%\com.paddock.app` or touch an installed Gideon. Kill only processes you started.
- Evidence files stay local (`.gea/`, ignored). Do not paste secrets into evidence or reports.

## Keeping the map true
`map check` fails on a missing file, an unmapped module or a nav item with no feature, and warns when a mapped file changed since the last review. After you read the map against the source and fix the text, run `map update` to record the review.
