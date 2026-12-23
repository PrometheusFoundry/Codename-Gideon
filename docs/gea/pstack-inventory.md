# pstack inventory

What the real `pstack` plugin contains, what it does not contain, and what Gideon takes from it. Read on 2026-12-23 from `cursor/plugins` at commit `48669ee`, through the GitHub API. Nothing was installed or run. Licence and attribution: `docs/third-party/NOTICE-pstack.md`.

## Facts checked in the source
- Licence: MIT, Copyright (c) 2026 Lauren Tan, in `pstack/LICENSE`. The repository README says MIT.
- pstack is a **plugin of skills**, 60 skill folders (`pstack/skills/`). It has no application code and no CLI binary.
- The talk's "Control Glass" CLI is **not** in this repository. pstack ships `create-verification-skill`, which tells an agent how to write a project-local verification skill, and `maintain-verification-skill`, which keeps its feature map true. The CLI is written per project by the agent that follows `create-verification-skill`.
- The skills are written for Cursor and carry `disable-model-invocation: true`. Several steps need Cursor features (bugbot, automations, `Task` subagents with named types).

## The two verification skills
| Skill | What it asks for | Gideon use |
|---|---|---|
| `create-verification-skill` | Interview the repo, then generate a skill with six sections: Launch (ready means usable, includes teardown), Doctor (one read-only "is this instance worth driving" check), Drive (real selectors, stable handles), Evidence (real user path, action plus resulting state, side effects, no test-only endpoints), Cleanup (kill only what you started; keep the evidence), Helpers (executable, invocation shown). Then seed a feature map, and run the skill once before handing it over. | Same six sections in `gideon-verify`. Doctor becomes `gideon-verify doctor`. "A skill never executed is a draft" becomes a gate: the skill is not accepted until a run record exists. |
| `maintain-verification-skill` | Outcomes clean, changed or blocked. Index hygiene, one read-only source reader per feature file, a live pass that exercises every feature, triage into doc drift, harness gap and product gap. Edit only the skill's own folder. | `gideon-verify map check` does index hygiene and file-reference checks without a model. The live pass is the runtime check. Product gaps go to GIDEON as findings, never silently into docs. |
| feature map example (`references/feature-map-example/`) | README index plus one file per feature. Four headings: Sub-features, How to get to it (user POV), Driving it with the harness, Gotchas. Baseline preconditions, driving conventions and proof rules sit in the README. | Same shape in `skills/engineering/verification/features/`. Gideon adds a machine header (entry files, tests, verify command) so a validator can check references. |

## Other skills worth taking as ideas
| Skill | Idea | Gideon form |
|---|---|---|
| `principle-prove-it-works` | Check the real artifact; when a check fails, suspect the observation method first; script the check | Rule in the engineering playbooks; matches the existing "no agent marks its own work verified" rule |
| `show-me-your-work` | One TSV row per decision: what, why, evidence pointer, result | Overlaps the evidence record and the vault task note; no new log. Reuse `.gea/` records as the evidence pointer |
| `no-comments` | Comments that justify a workaround spread the workaround | Candidate lint rule in Phase C; needs the maintainer's decision, because Gideon source has many explanatory comments |
| `tdd`, `principle-test-behavior-not-implementation`, `principle-sequence-verifiable-units` | Playbook content | Engineering playbooks (Phase B) |
| `principle-encode-lessons-in-structure`, `principle-boundary-discipline`, `principle-subtract-before-you-add` | Push a recurring mistake into structure; delete before adding | Enforcement continuum and gardener (Phases C and E) |
| `blast-radius`, `swarm`, `arena`, `statechart` | Impact analysis, parallel agents, model comparison, state modelling | Not adopted now. GIDEON already routes work; `taskstate.ts` is the state model |

## Not adopted
- Installing pstack itself, or `poteto-mode`: a second orchestrator would break invariant 3 (one orchestrator).
- Model panels (fable, gemini) and bugbot and automations: Cursor features; Gideon routes models in `src/router.ts`.
- Any `third_party/` integration folder in the repository: unrelated to verification.

## What this changes in the plan
1. The verification CLI the maintainer described is a Gideon build, not a port. The existing `scripts/gea.mjs` (PR 69) is its core. `gideon-verify` is the agent-facing skill and command layer on top of it, with doctor, runtime drive, evidence and map check.
2. Runtime, performance and heap evidence come through the Chrome DevTools Protocol. Gideon is a Tauri app on WebView2, which accepts a remote debugging port. This needs a launch model decision (see the open question in the thread), and it is the part that cannot run in this Claude Desktop sandbox without care.
3. The feature map moves into the skill folder, with the pstack file shape plus a validator.
