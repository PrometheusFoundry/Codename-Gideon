# Upstream compatibility with Gideon

Status: assessment, 2026-12-11. Author: SCRIBE (Sonnet). Evidence: `docs/integrations/upstream-notes/*.md`. Provenance and findings: `UPSTREAM_AUDIT.md`. Licences: `LICENCE_AND_ATTRIBUTION.md`. No upstream code was run, so every "Windows" statement is from upstream docs or source reading, not from a test.

Cell words: `code` = implemented and runnable code. `instructions` = prompt text only. `partial` = some code, some prose, or a narrow scope. `absent` = not found. Source: the "Overlap tags" section of each note. Gideon column: `gideon-baseline.md` "Existing equivalents".

## Matrix

| Capability | MStack | PStack | GStack | AStack | Gideon status |
|---|---|---|---|---|---|
| Planning | instructions; validator is code (`plugins/mstack-plan/skills/mstack-plan/`, `scripts/check-plan.mjs`) | instructions (`skills/figure-it-out`, `skills/architect`, `poteto-mode/playbooks/multi-phase-plan.md`) | instructions (`plan-eng-review/`, `autoplan/`, `office-hours/`) | instructions plus hook code (`marketplace/plugins/astack/skills/plan/`, `src/astack/hook/handlers/plan-file.ts`) | partial: `architect` role (`src/mission.ts:56`), team-run planner JSON (`src/orchestrator.ts`); Plannotator docs are design only |
| TDD | instructions (`mstack-plan/SKILL.md:65` red-green rule) | instructions (`skills/tdd/SKILL.md`) | absent (only a mention in `captain/SKILL.md.tmpl`) | instructions (`skills/tdd/SKILL.md`) | partial: `tester` and `coder` roles; no enforced red-green; evidence needs a test pass (`src/evidence.ts:39`) |
| Code review | instructions; vendor probe is code (`mstack-code-review/`, `mstack-vendors/scripts/check-vendors.mjs`) | instructions (`skills/interrogate/`, `agents/comment-sicko.md`) | instructions (`review/SKILL.md`, `review/specialists/*.md`) | instructions (`skills/code-review/`, `agents/*-reviewer.md`) | code: `reviewer` role SPEC/QUALITY verdicts (`src/mission.ts:48`), 4 reviews plus approver (`src/approval.ts:20`) |
| Security | absent | instructions, thin (`skills/blast-radius/`) | instructions (`review/specialists/security.md`; `/cso` removed) | partial: git, merge and outbound guards are code (`src/astack/hook/handlers/merge-guard.ts`, `destructive.ts`, `outbound.ts`); no general review skill found | partial: `security` role (`src/mission.ts:63`), `SECURITY.md`; no automated scanner |
| UI/UX review | instructions (`mstack-web-ui/.../references/review.md`) | absent | instructions (`design-review/`, `plan-design-review/`) | instructions (`skills/control-ui/`, `skills/mode/playbooks/visual-parity.md`) | absent: only design docs (`docs/ui-redesign-plan.md`) |
| Browser QA | instructions (`mstack-verify/SKILL.md`; says BLOCKED with no browser tool) | instructions (`skills/create-verification-skill/`) | code (`browse/src/*.ts` daemon) plus instructions (`qa/`, `qa-only/`) | instructions (`skills/control-ui/references/playwright.md`) | absent: a `web` node and `gideon browse` exist (`src/main.ts:2845`) but no QA flow |
| Handoffs | code (`mstack-handoff/.../scripts/check-handoff.mjs`) plus skill | instructions (`skills/ketchup/`, `poteto-mode/playbooks/session-pickup.md`) | instructions (`context-save/`, `context-restore/`; helper `bin/gstack-context-checkpoint`) | instructions (`skills/mode/playbooks/session-pickup.md`, `skills/takeover/`) | code: `.paddock/tasks/CURRENT.md`, session clock, "Continue from handoff" (`src/mission.ts:216,267`, `src/sessionclock.ts`) |
| Workflow hooks | absent | absent | code (`hosts/claude/hooks/*`, `setup`) | code (`dist/claude-code/astack/hooks/hooks.json`, `src/astack/hook/handlers/`) | partial: runtime state-reporting hooks only (`src-tauri/src/extras.rs:571-594`); no pre/post-task workflow hooks |
| Verification | instructions (`mstack-verify/SKILL.md`) | partial: `show-me-your-work/scripts/log.sh` and statechart are code; rest instructions | partial: skill-contract stop hook is code, off by default (`hosts/claude/hooks/skill-contract-stop-hook.ts`); rest instructions | code (`src/astack/change-proof/`, `formal/*.tla`) plus instructions | code: `src/evidence.ts` verdicts, `npm run check`, pipeline reviews |
| Git safety | partial: one read-only helper is code (`conflict-context.mjs`); `dev-copy.mjs` is also code but writes and deletes files; rules are instructions (`mstack-build/agents/review-lane/agent.md`) | partial: read-only scripts (`worktree-audit.sh`, `watch-pr/*.ts`); playbooks are less safe than Gideon's rules | code (`careful/bin/check-careful.sh`, `freeze/bin/check-freeze.sh`, `hosts/claude/hooks/destructive-guard-hook.ts`) | code (`src/astack/hook/handlers/destructive.ts`, `merge-guard.ts`, `.githooks/pre-push`) | partial: worktree isolation per worker, discard confirm, `/ship` never merges; `autoMerge` default on is a gap (`SECURITY.md:46,52`) |

## Which upstream wins where they overlap

These are recommendations from reading, not test results.

| Capability | Best source | Why |
|---|---|---|
| Planning | MStack, as a validator idea | `check-plan.mjs` is dependency-free Node, tested, zero tokens. AStack and GStack plan skills are large prose. |
| TDD | AStack text or Gideon's own wording | Short, explicit, no runtime. GStack has none. Note the AStack `tdd` is adapted from mattpocock/skills (MIT), so its notice applies. |
| Code review | GStack specialist checklists | Concrete per-domain lists that fit CRITIC and SENTINEL briefs. Gideon already has the pipeline. |
| Security | none | No upstream has a general security review. Keep AEGIS and the `security` role. |
| UI/UX review | GStack `design-review` text | Only one with a developed procedure, but its browser path needs Bun and Playwright. Gideon has no baseline, so this is new work. |
| Browser QA | none for now | GStack is the only code, and it brings Bun, Playwright and Chromium. Windows is UNVERIFIED. Reuse the QA issue taxonomy as text only. |
| Handoffs | MStack `check-handoff.mjs` | Deterministic check that fits `.paddock/tasks/CURRENT.md`. Gideon's own flow stays the base. |
| Workflow hooks | AStack handler design | Fail-open versus fail-closed table and Stop follow-up idea. Reimplement in Gideon's hook generator, do not take `hooks.json`. |
| Verification | Gideon's `evidence.ts` | Already stronger on status words. AStack change-proof rungs are a concept only (needs Java). |
| Git safety | AStack merge guard design, GStack guard tiers | Both are concepts to reimplement in TypeScript or Rust. Gideon needs it: `autoMerge` defaults on. |

## Windows and Tauri compatibility

- Gideon is Tauri 2 (Rust core) plus vanilla TypeScript, tested with Node's built-in runner (`gideon-baseline.md` item 15). Node-only scripts (MStack `.mjs`) fit. Bun-based tooling (pstack `watch-pr`, all of GStack, AStack build) does not, and none of those hook layers can be registered inside Gideon's per-console hook file without Rust changes (`extras.rs:571`).
- Hooks in GStack and AStack launch through `bash -c` or `sh -c`. Git Bash exists on this machine, but per-tool-call process spawn cost on Windows is UNVERIFIED for both.
- AStack `control-cli/scripts/pty_session.py` imports `fcntl`, `pty`, `termios`: POSIX only. Gideon already has ConPTY via portable-pty.
- GStack browser daemon: Windows build is claimed in its docs; not run here. Cookie import is limited on Windows.
- Claude Desktop MSIX redirect (project `CLAUDE.md`, install safety): anything an upstream installer writes under AppData from a Desktop session lands in the Packages folder. This is a second reason not to run any upstream `setup`.

## Conflicts with Gideon rules

| Gideon rule (project `CLAUDE.md`) | Conflict |
|---|---|
| Never spawn Opus, Fable or `inherit` sub-agents | AStack agents pin `opus` or `inherit` (`dist/claude-code/astack/agents/*.md`). PStack `poteto-agent` pins Opus xhigh. GStack defaults to `claude-opus-5-5`. All need rewriting to sonnet/haiku. |
| Never merge; never push except through `/ship` | PStack `playbooks/shipping.md` uses `gh pr merge --squash`, `--auto`, `push --force-with-lease`. AStack ships `file-pr`, `babysit-pr`, `full-send`. GStack `ship` and `land-and-deploy` merge and deploy. |
| Only the user approves skills; unapproved skills stay out of loaded paths | Any upstream skill pack installed into `~/.claude/skills` is unapproved by default. GStack `setup` and MStack `mstack-setup` install and edit config. |
| Installs only via the scheduled-task path, REAL AppData | Upstream installers (`./setup`, `npm i -g`, `bun install`, `codegraph install --yes`) run inside the session and may land in the MSIX Packages path. |
| Global hooks | GStack `setup` registers hooks in global `~/.claude/settings.json`. AStack `hooks.json` runs on every Edit/Write/Bash/MCP call. Either would affect every project, not only Gideon. |
| GIDEON is the sole orchestrator | PStack `poteto-mode` is an always-on orchestrator persona. |
| Secrets and egress | GStack telemetry sync to Supabase and update checks. Not compatible without an explicit opt-in decision. |

## Corrections to the master prompt's assumptions

Source: `gideon-baseline.md` "Discrepancies".

1. Roster: runtime `ROSTER` has 10 roles (Explore, quick-edit, coder, tester, reviewer, researcher, architect, debugger, security, docs; `src/mission.ts:26-77`). The 17-agent registry is documentation (`AGENTS.md`). `~/.claude/agents/` has 16 named files plus bughunter and no GIDEON file.
2. Token caps: the per-task cap (`taskTokens`) only warns; "GIDEON keeps running" (`src/mission.ts:728-736`). Only the daily budget stops work (`src/mission.ts:337-343`).
3. `autoMerge` defaults on (`SECURITY.md:46,52`, gap 6). The merge gate exists (`src/approval.ts:20`) but is not a block by default. The pipeline has no test-gate exit code (`SECURITY.md:45`).
4. Router tiers are 4: `light`, `general`, `strong`, `brain` (`src/router.ts:10`), plus a separate `routeFallback` that must be free. The fallback is not a tier.
5. UI/UX review and Browser QA are absent in Gideon, not "existing".
6. Skill guard hook and SkillSpector are referenced in `HANDOFF.md:289` but have no wiring in this repo (UNVERIFIED).
7. `TESTING.md` shows 258 tests at 0.9.49; the repo is 0.9.61 with 42 test files. The count is stale and was not re-run.
