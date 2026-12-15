# security-audit-skill: assessment and integration

> Status: PARTIALLY VERIFIED. Date: 2026-12-15. Asked by the maintainer ("implement this repo to my security agent").
> Source: ChiefGyk3D/security-audit-skill @ `b76cf16` (2026-12-09), MIT, Copyright Cloudflare, Inc. Shallow clone in a scratch folder outside the tree.

## What it is

A defensive, source-first security review method for Claude: guidance mode, diff review of one change, unit review (one read-only reviewer per ~12 files, then merge, second check, cross-unit, lifecycle, entry-point and variant passes), and a six-phase audit. Node scripts plan the units, build packets, merge replies and validate the findings contract. 24 attack-class and companion documents.

## Verdict: ADOPT as a project skill for AEGIS, with conditions

Vendored to `.claude/skills/security-audit/` (51 files, about 1.2 MB). Owner AEGIS. Roster unchanged at 17.

Safety review (AEGIS, sonnet, static read and grep, nothing executed): SAFE WITH CONDITIONS.
- `child_process` only as `execFileSync`/`spawnSync` with argument arrays (git; tar/unzip in `deps/scan-deps.cjs`). No eval, no encoded payloads, no install hooks, no `package.json`.
- Network only in `deps/scan-deps.cjs`, only with `--advisories`, `--outdated`, `--fetch-sources` or `--sizes`, and it exits 4 without `--yes`. It sends public package names and versions only.
- No steering or prompt-injection text found. Attack words are defensive checklists.
- LOW: package names go into registry URLs unencoded (fixed hosts); downloaded archives may hold symlinks; `build-packet.cjs --write-host-instructions` rewrites a file in the skill folder.

Conditions, written as "Gideon local rules" at the top of `SKILL.md`:
- `delegate/` (external harness processes) and `DELEGATION.md` removed. Reviewers start only through the Agent tool, on sonnet (haiku for search), so GIDEON stays the only orchestrator.
- Guidance or diff review by default. A full audit needs the maintainer's approval of agent count, model and time (`advise.cjs` prints the estimate).
- `scan-deps` network flags need the maintainer's approval for each run.
- Audit output goes to the scratchpad, never into the repo. Never run `--write-host-instructions`.
- `description` narrowed so it does not load on every passing security question.

## Wiring

- `.claude/skills/security-audit/`: available to every Claude session in this repo, AEGIS included, and to the in-app `security` sub-agent when a mission runs in this repo (it has the Skill tool).
- `CLAUDE.md` AEGIS row and `AGENTS.md`: `security-audit` listed as a when-needed skill.
- Outside the repo: `~/.claude/agents/aegis.md` gets an on-demand trigger that reads `C:\Users\user\gideon\.claude\skills\security-audit\SKILL.md`, so AEGIS can use it from any project once this branch is merged into the main checkout.

## Verification

- `node --check` on all 13 vendored `.cjs`: pass.
- `node .claude/skills/security-audit/advise.cjs --repo .` on Gideon (Windows): exit 0. 29 units, 162 files; it proposes a full audit of about 82 agents and 1.6 h. That audit was NOT RUN.
- Upstream tests: NOT RUN (not vendored; third-party code was not executed beyond `advise.cjs`).
- `scan-deps` network path and archive extraction on Windows bsdtar: NOT RUN, UNVERIFIED.
- `npm run gate`: see the PR.

## Follow-ups (PROPOSED)

- A first diff review or unit review of Gideon with this skill, after the maintainer approves the cost.
- Copy to `~/.claude/skills/` for use in every project, only with the maintainer's approval (global skill).
