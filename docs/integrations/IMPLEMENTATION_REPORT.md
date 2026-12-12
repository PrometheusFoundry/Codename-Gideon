# Implementation report: engineering layer

Date: 2026-12-12. Branch: `claude/project-thread-j3k6gv`. Draft pull request. Not merged or installed.
Overall status: PARTIALLY VERIFIED. The code is built, tested and reviewed. The Gideon app itself has not been run with it.

## Outcome

Ideas from mstack, pstack, gstack and astack are rebuilt inside Gideon behind one setting, `engineeringLayer`, which is off by default. No upstream code, installer or runtime was added, and there are no new agents, services or packages. GIDEON stays the only orchestrator.

The benchmark did not show a benefit from the agent briefs. They are off until the user switches them on.

## What was built

| Part | Where | State |
|---|---|---|
| Registry and four manifests with pinned commits and licences | `src/capabilities/` | Tested |
| Selection by task type and risk level, without a model call | `src/capabilities/select.ts` | Tested. The app's classifier sends some review and UI tasks to the wrong brief |
| 13 agent briefs | manifests | Opt-in. No measured benefit |
| Ten completion gates in pipelines and missions | `gates.ts`, `facts.ts` | Tested. Several facts are not recorded, so those gates read BLOCKED |
| Command guard for Claude consoles | `gideon-core/src/cmdguard.rs`, `extras.rs` | Tested against live Claude Code through a temporary server. Route inside the app not tested |
| Plan check and handoff check | `checks.ts` | Tested. They only log |
| Settings section, gate line in task records | `src/engineering.ts`, `taskrecord.ts` and `.rs` | Tested. Layout checked in a static page |
| Upstream commit and licence check | `npm run check` | Tested |
| Benchmark | `scripts/bench/` | Run once before and twice after |

## Changes that apply with the setting off

1. New pipelines do not merge by themselves. Pipelines saved earlier keep their old setting.
2. An approval that ends after "Start again" can no longer merge the newer run. There is no automated test for this fix.
3. The existing warn-only command check recognises more forms, because it shares its rules with the guard.
4. Settings has a new section, "Engineering capabilities".

## Not done

- **Automatic upstream updates.** Versions are pinned and checked against the licence file. A new upstream version needs a manual review.
- **GitHub integration.** Nothing new was added. Gideon's existing pull request flow is unchanged.
- **Obsidian.** The gate line reaches the existing task note. No new note types were added.
- **Seeded-defect tests for the review briefs**, and the test that resumes a killed session from its handoff alone: NOT RUN.
- **Six ideas were left out because another part covers them or the cost was not justified.** Settings lists them.

## Checks

- `npm run gate`: type-check, TypeScript tests, vite build and the gideon-core Rust tests. The result for the final tree is in [STACKS_HANDOFF](STACKS_HANDOFF.md).
- `npm run check`: three failures that existed before this work (two secret-like test strings, one vault link).
- Benchmark: [BENCHMARK_RESULTS](BENCHMARK_RESULTS.md). Security: [SECURITY_AUDIT](SECURITY_AUDIT.md). Models: [MODEL_ROUTING_IMPACT](MODEL_ROUTING_IMPACT.md).
- Reviews: five passes by agents that did not write the code (CRITIC three times, AEGIS twice, one of them on Opus), then a code review of the whole branch. Findings were fixed or listed as limits.

## Rollback

Switch the setting off to stop the guard, gates, checks and briefs. The four changes above stay; they need a revert of the branch. New saved fields are optional, so older data still loads.
