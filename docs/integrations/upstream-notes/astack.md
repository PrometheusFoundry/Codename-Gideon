# astack upstream notes (ORACLE, Stage A, read-only)

## Provenance
- URL: https://github.com/vahaah/astack
- Commit: e4c4553701ac6d4499b11221c360086b7e0bfbb6 (2026-12-02T08:02:41Z), shallow clone, 2049 tracked files
- Clone (untrusted): C:/Users/m.ahmed/AppData/Local/Temp/claude/s/476596437816/scratchpad/upstream/astack
- Version 0.4.0 (package.json). Nothing from the repo was executed; all findings are static reads. Paths below are relative to the clone.

## 1 Architecture summary
astack is a plugin plus a TypeScript CLI (`astack`) for Claude Code, Codex, Cursor and Grok Build (README.md). Three layers (README.md "What is checked, and where"):
- Skills/rules: 43 markdown skills under `marketplace/plugins/astack/skills/*/SKILL.md`, rules in `rules/*.md`, 5 agents. These are instructions only; the README itself says they guarantee nothing.
- Hooks: one dispatcher per event (SessionStart, UserPromptSubmit, PreToolUse, Stop) in `dist/claude-code/astack/hooks/hooks.json`, each running `sh -c '"${CLAUDE_PLUGIN_ROOT}/bin/astack" hook claude-code <Event>'`. Real code: `src/astack/hook/handlers/*.ts` (13 handlers: comments, destructive, duplicate-pr, merge-guard, outbound, plan-file, plan-pointer, pr-body, ste-artifact, ste-reply, ticket, turn). A custom shell parser (`src/astack/shell.ts`) decides whether a Bash command is a merge, a work-discarding git command, or a hook skip.
- CLI checks: `astack check ...` (adr, ci-pins, comments, effects, hardening-profile, plan, pr, pr-head, proof, review-growth, spec-drift, ste, ticket, types ...; `src/astack/cli/commands/check/`).
- Distribution: `dist/` is committed generated output (esbuild-style bundle `dist/claude-code/astack/bin/astack.js`, 1.1 MB). Build by Bun (`scripts/build.ts`, `bundle.ts`, `dist.ts`).
- Heavy process: ADR-driven (37 ADRs in docs/adr), every change must carry a "change proof" (domain record + ADRs + TLA+ model check).

## 2 Capability inventory
| Capability | Mechanism | File path | Maturity | Windows OK? |
|---|---|---|---|---|
| Structured planning (grill rounds, spec, tickets) | skill-md + CLI `check plan` | marketplace/plugins/astack/skills/plan/SKILL.md, src/astack/plan/ | high, detailed | skill text yes; CLI needs sh+bun/node |
| Plan-file guard | hook (PreToolUse code) | src/astack/hook/handlers/plan-file.ts | tested | needs `sh` |
| TDD (red/green, seams) | skill-md | marketplace/plugins/astack/skills/tdd/SKILL.md | good prose | yes |
| Code review (TS, Postgres) | skill-md + 2 agents | skills/code-review, dist/claude-code/astack/agents/{typescript,postgres}-reviewer.md | good | yes |
| PR review hardening / gates | skill-md + CLI gates + CI profile | skills/pr-review-hardening/, src/astack/cli/commands/check/hardening-profile.ts | high, complex | partial (gh, sh) |
| Merge guard (needs user grant) | hook code | src/astack/hook/handlers/merge-guard.ts, docs/reference/session-guards.md | very detailed, model-checked | needs sh+gh |
| Destructive git guard / work-loss | hook code | src/astack/hook/handlers/destructive.ts, src/astack/shell.ts | very detailed | POSIX-shell oriented; Windows UNVERIFIED |
| Outbound/public-text deny list | hook code | src/astack/hook/handlers/outbound.ts | ok | needs gh |
| Duplicate-PR guard | hook code | src/astack/hook/handlers/duplicate-pr.ts | ok | needs gh |
| Comment / type / STE rewrites at Stop | hook code (Stop returns decision:block) | handlers/comments.ts, ste-reply.ts, turn.ts | ok | needs sh |
| Change proof (domain record + TLA+ model check) | code + external JAR | src/astack/change-proof/*.ts, formal/*.tla, formal/models.json | real, 15 specs (1442 lines) | needs Java 17+, UNVERIFIED on Windows |
| Browser/UI/mobile QA | skill-md + refs | skills/control-ui/ (playwright.md, raw-cdp.md, claude-in-chrome.md, argent.md) | instructions only | yes (tools external) |
| Terminal driving | skill-md + python script | skills/control-cli/scripts/pty_session.py | works only POSIX | NO (imports fcntl, pty, termios) |
| Handoffs / session pickup | skill-md playbooks | skills/mode/playbooks/{session-pickup,pause-safely}.md, skills/takeover, skills/show-me-your-work/scripts/log.sh | instructions | yes (log.sh needs sh) |
| Model orchestration (arena, council, swarm) | skill-md | skills/arena, council, swarm | instructions | yes |
| Git worktree audit | script (sh) | skills/mode/scripts/worktree-audit.sh | script | needs sh |

## 3 Dependency inventory
- Runtime: Bun 1.4.3 for build/test (package.json, .github/workflows/check.yml); Node >=22 (engines); launcher `bin/astack` picks bun before node (docs/reference/session-guards.md SG-runtime). `sh` required to launch hooks (hooks.json). Plugin runtime state under `$HOME/.local/state/astack` (bin/astack).
- Packages: runtime `yaml@2.9.1`; dev `@anthropic-ai/claude-code@2.1.311`, biome, typescript 7.0.2, fast-check, @types/bun (package.json).
- External CLIs: `gh` (merge/PR guards, watch-pr), git, Java >=17 plus TLC `tla2tools.jar` v1.7.4 (docs/runbooks/formal-models.md).
- Network: change-proof downloads `https://github.com/tlaplus/tlaplus/releases/download/v1.7.4/tla2tools.jar` into cache, SHA-256 verified (src/astack/change-proof/runner.ts:25,48). `ASTACK_TLC_JAR` overrides.
- Hardcoded models: agents/comment-judge.md `model: opus`, explorer.md `sonnet`, delegate/postgres/typescript reviewers `inherit` (dist/claude-code/astack/agents/*.md:4). No API keys needed.

## 4 Licence & attribution
- MIT, "Copyright (c) 2026 Alex Vakhitov" (LICENSE; package.json license MIT). ADR 0003 records the choice.
- NOTICE lists material adapted from pstack (https://github.com/cursor/plugins path pstack, MIT, Copyright (c) 2026 Lauren Tan): agents comment-judge, delegate; rules coding/comments; skills architect, arena, benchmark-checklist, coding-rules, figure-it-out, how, in-your-own-words, interrogate, mode, no-comments, plan, pr-review-hardening, principles, recall, reflect, setup-models, sharpen, show-me-your-work, swarm, types, why (NOTICE; further tstack lines UNVERIFIED, NOTICE was only partly read).
- Requirement: preserve both MIT notices when copying; copying pstack-derived skills means carrying the Lauren Tan notice. Per-skill `LICENSE.txt` in dist/agentskills. Third-party assets other than the TLC jar (downloaded, not bundled; its licence not checked, UNVERIFIED).

## 5 Security assessment
- Executing hooks: all 4 events run `sh -c '.../bin/astack hook claude-code <Event>'`, timeout 10 s, matcher `Edit|Write|MultiEdit|NotebookEdit|Bash|apply_patch|mcp__.*` on PreToolUse (hooks.json). Executes a 1.1 MB committed bundle (`bin/astack.js`) which cannot be reviewed line by line; build reproducibility is enforced by `check:drift` in CI (check.yml), but trust is on the maintainer.
- Fail behaviour: handlers fail open except merge guard (denies on error) and outbound guard (refuses GitHub text) (README table; session-guards.md SG-guard-error).
- Network: no telemetry found in src grep (fetch/URL matches only runner.ts TLC download and watch-pr/github.ts). `gh` calls from watch-pr/pr-head.
- Permission changes: hooks can deny (exit 2) tool calls; no settings.json writes seen in hooks. `astack apply`/`setup` scripts modify repos (scripts/apply.ts, docs/runbooks/apply.md) - not read in depth, UNVERIFIED.
- Prompt-injection: skill markdown is large and instructs agents to run `gh`, `git`, spawn subagents, and "full send" merges; the merge guard itself treats bracket/tag-framed prompts as non-grants (SG-framed-prompt), a good pattern. Guard is explicitly "stops a mistake, not a hostile agent".
- Shell exec in code: change-proof/runner.ts, tlc.ts spawn Java; process.ts, codex-hooks.ts, domain/witness-run.ts spawn processes.
- SkillSpector: see below.

SkillSpector (deterministic, `--no-llm`, ran to completion, JSON at scratchpad/upstream/astack.skillspector.json): 172 issues = 100 HIGH, 71 MEDIUM, 1 LOW, 0 CRITICAL. Overall risk score 100, "CRITICAL"/DO_NOT_INSTALL (max issue severity HIGH). Coverage PARTIAL: 0% of 2078 components fully scanned (1169 partial, 909 uninspected, runtime limit); CLI first reported "recursive discovery incomplete". Top rules: SC9 x28, OH3 x24, RA2 x21, P6 x19, TM1 x13, AS1 x12, AS3 x12. Many HIGH hits sit in the bundled `dist/claude-code/astack/bin/astack.js` (12), README/CHANGELOG prose and `.git` pack objects, so they are largely pattern matches on a docs-heavy repo and the minified bundle, not confirmed malicious behaviour (triage not done, UNVERIFIED).

## 6 Performance/token implications
- Skills total ~255 KB of SKILL.md (43 skills, `marketplace/plugins/astack/skills/*/SKILL.md`), plus references/playbooks; only descriptions load until a skill triggers. Rule card `skills/mode/references/card.md` is 4.7 KB and is asked to be read each session (rules/astack.md). Large single skills: pr-review-hardening 22 KB, plan 11.9 KB, mode 11.5 KB.
- Upstream has its own word-budget gate (docs/reference/word-budget.md) and skill-load measurement runbook (docs/runbooks/skill-load-measurement.md), so it is token-conscious.
- Hooks: PreToolUse runs a Bun/Node process (cold start of a 1.1 MB bundle) on every Edit/Write/Bash/MCP call, 10 s timeout. Latency per tool call UNVERIFIED (not measured; nothing run). On Windows via `sh` the spawn cost is likely higher.
- TLC runs capped at 60 s (`ASTACK_PROOF_TIMEOUT_MS`), only at proof rung R4 (formal-models.md).

## 7 Model/provider requirements
No provider API or key. Agents pin `opus` (comment-judge) and `sonnet` (explorer), others `inherit` (dist/claude-code/astack/agents/*.md). Gideon policy forbids Opus/inherit sub-agents (CLAUDE.md), so these agent files would need rewriting. `arena`/`council` skills reference external model "seats" (skills/arena/references/external-seats.md; contents not read, UNVERIFIED).

## 8 Reusable candidates for Gideon
1. Merge/work-loss guard pattern (concept-reimplement): grant only from owner prompt or base-branch profile, deny on unreadable/dynamic shell; spec in docs/reference/session-guards.md. Code is tied to Bun, a 1.1 MB bundle and POSIX sh parsing; reimplement a small PreToolUse guard in Gideon's own stack.
2. Change-proof rung model (concept): risk-based proof rung R0..R4 with fail-closed globs (docs/runbooks/formal-models.md). Copy the idea, not the TLA+ gate.
3. Skill text, copy with MIT notice: `tdd` (skills/tdd/), `diagnosing-bugs`, `code-review`, `plan` grill/ticket flow, `mode/playbooks/{session-pickup,pause-safely}.md`, `show-me-your-work`. Plain markdown, no runtime. Note pstack-derived ones need the Lauren Tan notice.
4. Stop-hook "follow-up at stop" idea and tiered fail-open/fail-closed policy (README table).
5. TLA+ examples `examples/formal/RetryBudget.tla` as a tutorial only.

## 9 Do NOT integrate
- The CLI, hooks.json and dist bundle wholesale: Bun/Node+sh+gh runtime, 1.1 MB opaque bundle executing on every tool call, heavy ADR/proof process designed for the author's repo.
- Formal-proof gate (`astack check proof`): needs Java 17+, downloads a jar, proves properties of astack's own models, not of Gideon code.
- `control-cli/scripts/pty_session.py`: POSIX-only (fcntl/pty/termios). Gideon already has ConPTY.
- Agents with `opus`/`inherit` models: conflict with Gideon routing rules.
- `outbound` deny-list and `file-pr`/`babysit-pr`: assume the author's companion config and `gh` workflow.

## 10 Overlap tags
- Planning: instructions-only (marketplace/plugins/astack/skills/plan/SKILL.md) plus plan-file hook code (src/astack/hook/handlers/plan-file.ts)
- TDD: instructions-only (skills/tdd/SKILL.md)
- Code review: instructions-only (skills/code-review/SKILL.md, agents/*-reviewer.md)
- Security: implemented for git/merge/outbound guards (src/astack/hook/handlers/merge-guard.ts, destructive.ts, outbound.ts); no general security review skill found (UNVERIFIED, not searched exhaustively)
- UI/UX review: instructions-only (skills/control-ui/SKILL.md; visual-parity playbook skills/mode/playbooks/visual-parity.md)
- Browser QA: instructions-only (skills/control-ui/references/playwright.md)
- Handoffs: instructions-only (skills/mode/playbooks/session-pickup.md, skills/takeover/SKILL.md)
- Workflow hooks: implemented (dist/claude-code/astack/hooks/hooks.json, src/astack/hook/handlers/)
- Verification: implemented (src/astack/change-proof/, formal/*.tla) plus instructions (skills/mode/references/change-proof.md)
- Git safety: implemented (src/astack/hook/handlers/destructive.ts, merge-guard.ts, .githooks/pre-push)

## Formal verification requirements
Java 17+; TLC v1.7.4 `tla2tools.jar` downloaded to cache (SHA-256 pinned) or `ASTACK_TLC_JAR`; invoked as `astack check proof` (runs `java -XX:+UseParallelGC -cp tla2tools.jar tlc2.TLC -workers 1 ...`); only at rung R4; no Apalache. Ships 15 real specs in `formal/` (+ `formal/models.json` registry) and a tutorial `examples/formal/RetryBudget.tla` (docs/runbooks/formal-models.md). Windows: UNVERIFIED.
