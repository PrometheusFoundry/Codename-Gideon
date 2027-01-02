# Integration roadmap and risks

Status: APPROVED by the user on 2026-12-11. Design: [INTEGRATION_ARCHITECTURE](INTEGRATION_ARCHITECTURE.md).

Each phase is sized for one session, lands as its own commits with tests, and can be reverted alone. Each ends with a handoff update in the implementation report and the vault.

| Phase | Work | Done when | Model use |
|---|---|---|---|
| A. Discovery | Audit, matrix, licences, this plan | User approves the architecture | Sonnet |
| B. Baseline | Install dev dependencies in the worktree, run the full tests, record benchmark "before" numbers | Test results recorded; eight benchmark tasks scripted on a fixture repo with a token cap | Scripts, Sonnet for tasks |
| C. Foundation | `registry.ts`, `select.ts`, `gates.ts`, four manifests with metadata, all behind a setting that is off | Unit tests pass; with the setting off, the orchestrator prompt is byte-identical | Sonnet |
| D1. astack | Guard in the hook server, gates wired to evidence and merge | A denied command is blocked in a real console; `SECURITY_AUDIT.md` written | Sonnet, one R3 review |
| D2. mstack | Spec, plan and handoff checks; task record fields | Kill a session, resume from the handoff alone | Sonnet |
| D3. pstack | Test-first and simplicity briefs, red-green evidence | A change without a failing-first test reads as unverified at R1 and above | Haiku, Sonnet |
| D4. gstack | Review, security, UI/UX, browser QA and release checklists | Each finds seeded defects in a fixture; false positives recorded | Sonnet |
| E. UI and knowledge | Engineering panel, vault notes, manifest check in `npm run check` | Panel checked in the running app | Sonnet |
| F. Validation | Regression, security and "after" benchmark; `MODEL_ROUTING_IMPACT.md`, `BENCHMARK_RESULTS.md` | Success rules below met, or reported as not met | Scripts, Sonnet |
| G. Review | Independent review, `IMPLEMENTATION_REPORT.md`, pull request | User decides on the merge | CRITIC, AEGIS |

astack goes first because the guard and gates protect the later phases.

## Success rules for the benchmark

Set before the work, so the result cannot be argued into a pass:
- Documentation and small-fix tasks use no more than 5% extra tokens.
- Feature and review tasks find more seeded defects than before, with no more than 25% extra tokens.
- Any capability that adds cost and finds nothing is switched off by default.

The numbers are proposals. Eight tasks run once each way are a small sample, so the result is indicative.

## Main risks

| Risk | Level | Mitigation |
|---|---|---|
| Token use grows, on an account that already hit its weekly limit during this audit | High | Deterministic selection and gates, brief size tests, off switch, benchmark limits |
| Gates slow down small work | High | Risk levels; approvals only at R2 and above |
| A gate passes on an agent's word, not on fact | High | Prefer recorded exit codes and git state; tester text alone is today's weakness |
| The guard blocks valid work or is trusted too much | Medium | Ask before deny outside a short list; test vectors; documented limits |
| Upstream text carries hostile or unsafe instructions | Medium | Text is rewritten, not imported; pinned commits; diff review before any update |
| TypeScript and Rust task records drift | Medium | Same-commit change with the parity fixtures |
| Conflict with other open branches editing `mission.ts`, `main.ts`, `AGENTS.md` | Medium | New code in new files, small wiring commits, merge `origin/main` at each phase start |
| Licence slip | Low | Concept reuse by default; a provenance row for anything copied |
| Older pstack skills already installed globally affect consoles | Medium | Report only; the user decides whether to remove them |

## Rollback

Phases C to E sit behind one setting. Off restores current behaviour, apart from the `autoMerge` default if approved. Each phase can be reverted by its commits. No data migration: new task record fields are optional.

## Out of scope until asked

Pushing, merging, installing a new Gideon build, adding agents, adding Bun, Java or Chromium, and removing installed skills.
