# Claude Ship (`/ship`) in Gideon

Decided 2026-12-01 by the maintainer: "use /ship when needed by yourself". Owner: RELEASE.
Source: Anthropic announcement "Introducing Claude Ship" (2026-11-23), https://claude.com/resources/articles/introducing-claude-ship ; docs: https://code.claude.com/docs/en/claude-ship

## What it is
Claude Ship is first-party (Anthropic), not a third-party orchestrator, so the §"Third-party tools" assessment does not apply. Three parts:
- **`/ship`** (Claude Code CLI + desktop app): pushes the branch, opens the PR, runs Code Review on it, then works on review feedback and failing checks until the PR is ready.
- **Code Review** (GA): reviews PRs, posts verified findings. Level per repo: Quick / Standard / Deep.
- **PR Steward** (beta): keeps a PR green (CI failures, conflicts, review feedback). Never approves or merges. Comments after each push with what it changed and how to undo it. Steer with `@claude <instruction>` on the PR; `@claude stop` makes it back off.
- **Claude Approvals** (beta): policy file on the default branch, "a smarter CODEOWNERS". Start in observe-only mode.

Limits: GitHub repos only; Claude Team / Enterprise plans only; not for ZDR / HIPAA / CMEK orgs. Billed as normal Claude Code usage (`/ship`) plus tokens for Code Review / PR Steward.

## How Gideon uses it
- **When:** a change in a GitHub repo (`ahmedibnmubeen-ops/Codename-Gideon`, CablePath-AV, ...) is finished, `npm run check` / tests pass locally, and the diff holds only this task's files. Run `/ship` without asking (standing rule).
- **Who:** RELEASE runs it at the end of a mission, after SENTINEL's review. Claude project threads run it themselves for their own branches.
- **Not for:** installs (`/ship` does not build or install the Tauri app; Install safety in CLAUDE.md still applies), work mixed with another thread's uncommitted files, or `main` directly (always a branch).
- **Merge stays human:** `/ship` and PR Steward do not merge. GIDEON never merges or force-pushes; the maintainer does, or auto-merge per branch rules.
- **Orchestration:** `/ship` is a tool RELEASE calls, not a planner. GIDEON stays the only orchestrator; roster stays 17; no plugin, hook or skill was added.

## Fallback
If `/ship` is missing (old Claude Code, plan without Claude Ship, CLI not updated): push the branch, open a draft PR via `gh api`, and say so in the report. Update with `claude update`.

## Repo-side setup (optional, the maintainer in the Claude admin UI)
Enable Code Review + PR Steward on `Codename-Gideon` (setup guide: https://code.claude.com/docs/en/code-review-setup), pick Standard level and a monthly spend limit. Claude Approvals: observe mode first.
