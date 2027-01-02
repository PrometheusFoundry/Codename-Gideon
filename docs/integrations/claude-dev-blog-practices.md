# claude.dev blog practices in Gideon (2026-12-11)

the maintainer asked (2026-12-10) to implement four posts: "Our PRs doubled every 45 days", "Unhobbling agent harnesses", "The work after you open a PR", "Chaos loop: the Claude Docs launch". Extracted practices: `/mnt/project-files/blog-practices/source-practices.md` (project files).

## Adopted

| Practice (post) | Where in Gideon |
|---|---|
| Paths that always need a human: auth, credentials, security, installer (1, 3) | `src/approval.ts` `HUMAN_PATHS` / `humanPathHits`; the review pipeline no longer auto-merges a change that touches them (`src/pipeline.ts` passes `git diff --name-only`). Tests in `tests/pipeline.test.ts`. |
| Reversibility gate: reversible steps proceed, hard-to-undo steps stop with a recommendation (4) | GIDEON contract, `src/mission.ts` |
| Written invariants, re-checked each round and after compaction (4) | `docs/invariants.md` + contract line |
| Give unattended agents a way to report problems (2) | Contract: end with `@@BLOCKED <problem>`; `checkReport` turns it into "needs you" + a notification |
| Show real time and token limits and elapsed time (2) | `limitsLine()` in `src/sessionclock.ts`, appended to each new task GIDEON receives (session clock of 3h45, task cap, daily budget left) |
| Promote a review comment to a rule only after 2 occurrences; delete stale rules (3) | EVOLVE line in the contract; "Promoting a comment to a rule" in `REVIEW.md` |
| `REVIEW.md` with severity, nit cap, skipped files, file:line evidence (3) | `REVIEW.md` |
| `verify` project skill (3) | `.claude/skills/verify/SKILL.md` |
| `steward` rules file, 3-push cap (3) | `.claude/skills/steward/SKILL.md` (not user- or model-invocable; read by PR Steward from the default branch) |
| Approvals policy in observe mode with human-only paths (1, 3) | `.claude/approvals.yml`, inert until Code Review/Approvals are enabled |
| `/code-review` before pushing (3) | `CLAUDE.md` Rules |

Note: `.claude/` can't be written by remote tools, so the verify skill, the steward rules and `approvals.yml` are staged in `docs/proposed-claude-files/` until the maintainer copies them (commands in its README).

## Already in Gideon (no change needed)
- Completion check on finished work against criteria, specific failures sent back, retry cap: AC-n / EVIDENCE lines, `src/evidence.ts`, 3-round cap.
- Separate-session review: reviewer and security sub-agents are fresh contexts; Opus adversarial review for risky diffs.
- Reviewer behaviour (pattern once, re-review only new changes, pre-existing never fails): reviewer prompt in `src/mission.ts`.
- No booster words in the GIDEON contract (checked: no IMPORTANT/MUST/CRITICAL).
- Hard limits only as backstops: per-task and daily caps are user settings, off by default.

## Skipped, and why
- **Chaos load-testing, staging fleet, runtime feature flags, per-query telemetry** (4): Gideon is a single-user desktop app with no server fleet or database to load-test.
- **Revert-rate and availability dashboards, daily outer loop** (1): needs a merge volume Gideon doesn't have; revisit if PR volume grows.
- **LLM "needs a human?" classifier tuned on held-out history** (1): the pipeline's approver already asks this; there is no labelled incident history to tune on. The deterministic path list was added instead.
- **Enforcing Approvals, enabling Code Review / PR Steward, branch protection** (3): paid Team/Enterprise settings in GitHub and the Claude admin UI that only the maintainer can turn on.
- **`/doctor prompt-audit` and `/claude-api harness-audit`** (2): interactive Claude Code commands; the maintainer runs them in a terminal on the local machine (`claude update`, `claude`, then `/doctor prompt-audit` in this repo).
- **Removing mandatory delegation from GIDEON** (2): the post measured delegation within one model. In Gideon delegation moves work from Opus to Haiku/Sonnet, which is the cost saving, so it stays. The separate "all 17 agents in every wave" rule is the maintainer's call (asked 2026-12-11).
- **Minimal startup path** (1): worth a dedicated boot-robustness pass; not done here.
