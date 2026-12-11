# pstack upstream notes (Stage A discovery, read-only)

## Provenance
- URL: https://github.com/backnotprop/pstack, a mirror of https://github.com/cursor/plugins/tree/main/pstack plus mirror edits (MIRROR.md:1-3).
- Commit: 9fa04c93a927f6e2adf50803acd227bfb55d77af, 2026-12-10T10:11:23-05:00 (git log). Upstream version 0.15.51 (plugin.json:4); SYNC-LOG.md says cursor/plugins @ aa9d1df.
- Clone: C:/Users/m.ahmed/AppData/Local/Temp/claude/s/476596437816/scratchpad/upstream/pstack (depth 1, 713 files). No upstream script was run.
- Local install status: PARTIALLY INSTALLED, older revision (VERIFIED by listing ~/.claude/skills, all dated 2026-10-16).
  - Present as dirs: poteto-mode, setup-pstack, the 24 principle-* skills, and 33 of 43 other upstream skill names (swarm, interrogate, blast-radius, show-me-your-work, no-comments, correct, reflect, how, why, teach, unslop, technical-writing, typescript-best-practices, architect/arena/tdd also as pstack-architect/pstack-arena/pstack-tdd, and so on).
  - Missing locally: create-formal-verification-skill, maintain-formal-verification-skill, statechart, in-your-own-words, ketchup, ketchup-video, no-prose, poteto-help, reframe, sharpen. Agents poteto-agent and comment-sicko are not in ~/.claude/agents.
  - Local setup-pstack (79 lines) differs from upstream (86 lines): local writes only ~/.agents/pstack-models.md; upstream writes ~/.claude/rules/pstack-models.md. Neither file exists (checked), so setup-pstack was never run.
  - Installed commit: UNKNOWN (no .git or version file in the skill dirs). Installed by pstack's own installer vs by hand: UNVERIFIED.

## 1 Architecture summary
pstack is a content pack, not a program. 713 files: 60 skill dirs under skills/ (each a SKILL.md, plus an agents/openai.yaml Codex policy stub), 2 agent definitions (agents/*.md), docs/guide, docs/harness (claude-code.md, antigravity.md), and automations/benny. There is no hooks dir, no settings.json, no CI workflow and no MCP config in the tree (git ls-files). Harness: plugin manifests (plugin.json, .cursor-plugin/plugin.json). It targets Cursor first; docs/harness/claude-code.md is a lookup table mapping Cursor tool names, subagent fields and model slugs to Claude Code equivalents.
Behaviour comes from prose that steers the main agent. The only real code is a few helper scripts: poteto-mode/scripts/watch-pr (TypeScript on Bun, wraps `gh`), worktree-audit.sh, show-me-your-work/scripts/log.sh, and the statechart checker (TypeScript for Node plus Lean/TLA+ toolchains). MIT.

## 2 Capability inventory
| capability | mechanism | file path | maturity |
|---|---|---|---|
| Agent style / orchestrator persona (poteto-mode) | skill-md + 22 playbooks | skills/poteto-mode/SKILL.md, playbooks/*.md | high-volume, versioned 0.15.x |
| Principles (24 leaf skills) | skill-md, doc-only | skills/principle-*/SKILL.md | stable text |
| TDD / regression test first | skill-md | skills/tdd/SKILL.md (42 lines) | small, explicit-invoke only |
| Architect (types/signatures before code) | skill-md | skills/architect/SKILL.md | usable |
| Arena (N parallel candidates, graft best) | skill-md using subagents | skills/arena/SKILL.md | usable, multi-model slugs |
| Swarm (fan-out workers) | skill-md | skills/swarm/SKILL.md | usable |
| Interrogate (adversarial multi-model review) | skill-md | skills/interrogate/SKILL.md | usable |
| Blast-radius (what else breaks) | skill-md | skills/blast-radius/SKILL.md | usable |
| Verification skill generator | skill-md | skills/create-verification-skill/, maintain-verification-skill/ | usable |
| Formal verification (TLA+/Lean) | skill-md + code | skills/statechart/scripts/**, create-/maintain-formal-verification-skill | heavy, niche |
| PR babysitting | code (Bun TS, `gh`) with tests | skills/poteto-mode/scripts/watch-pr/*.ts (+ *.test.ts) | tested, Bun-only |
| Worktree audit | script (bash, read-only per header) | skills/poteto-mode/scripts/worktree-audit.sh | small |
| Decision log (TSV) | script (bash) + skill-md | skills/show-me-your-work/scripts/log.sh | small, sanitises formula cells |
| Comment removal | agent def + skill-md | agents/comment-sicko.md, skills/no-comments/ | usable |
| Per-role model config | skill-md writing a rules file | skills/setup-pstack/SKILL.md | usable, slugs are Cursor-style |
| Prose rules | skill-md | unslop, technical-writing, no-prose, bro | doc-only |
| Bug triage automation (Benny) | skill-md + yaml templates | automations/benny/ | UNVERIFIED depth (not read) |
| Bot UI over webhook | skill-md | skills/make-bot-ui/SKILL.md | vendor-specific (Grok Bot, Tailscale) |

## 3 Dependency inventory
- Runtimes: Bun for watch-pr (skills/poteto-mode/scripts/package.json: `bun test`, `import.meta.dir`, `Bun.spawnSync` in bootstrap.ts); Node with `--test` for statechart (skills/statechart/scripts/package.json). bash for the .sh scripts. Python 3 for mirror-assets/codex-policy.py (maintainer tool only).
- Packages: commander 14.0.0 (+ bun-types, typescript `latest`) for watch-pr; fast-check 4.5.3 (dev) for statechart. bootstrap.ts runs `bun install --frozen-lockfile` on first use (poteto-mode/scripts/bootstrap.ts:30-37) which downloads from the npm registry.
- CLIs: `gh` (watch-pr/github.ts:34 spawns argv; `gh pr checks`, `gh pr view`), `git`, optionally Origin CLI (`origin pr ...`, playbooks/shipping.md), TLC and Lean 4 for statechart (UNVERIFIED install requirements, lean/toolchain.ts not fully read).
- Services: GitHub; Grok Bot webhook and Tailscale (make-bot-ui); Cursor.
- Hardcoded models: poteto-mode/SKILL.md:90-92 (`claude-opus-5-5-xhigh-fast`, `claude-opus-5-5-high-fast`, `claude-fable-5-2-high`, `gemini-4-neon-xhigh`); agents/poteto-agent.md frontmatter `model: claude-opus-5-5-xhigh-fast`; setup-pstack defaults (same slugs).

## 4 Licence & attribution
- SPDX: MIT (LICENSE:1; plugin.json `"license": "MIT"`). Copyright (c) 2026 Lauren Tan (LICENSE:3).
- Requirement: keep the copyright and permission notice in copies or substantial portions. Concept re-implementation needs none.
- Other licences: none declared. Third-party assets: assets/logo.png, mirror-assets/*.svg (sponsor images for Plannotator, Inbox) and docs/guide/images/*.jpg; their licences are UNVERIFIED, do not copy them. Dependencies keep their own licences (commander, fast-check; not checked).

## 5 Security assessment
- Executing hooks: none. No hooks dir, settings.json or MCP config in the tree (git ls-files; README grep for hooks found nothing). Nothing runs on session start.
- Auto-running code: bootstrap.ts runs `bun install --frozen-lockfile` (network, npm registry) the first time watch-pr is used (skills/poteto-mode/scripts/bootstrap.ts). Lockfile is pinned except bun-types/typescript set to `latest` in devDependencies.
- Network: github.ts spawns `gh` (GitHub API through the user's gh auth). make-bot-ui instructs POSTing to a webhook with a sender key (skills/make-bot-ui/SKILL.md:11). Otherwise none found in scripts.
- Shell and destructive commands (instructions to the agent, not code): playbooks/worktree-cleanup.md:7 `git worktree remove --force`, `rm -rf`; playbooks/shipping.md:8 `gh pr merge --squash`, `--auto`, `push --force-with-lease`. These conflict with Gideon's "never merge/never push except /ship" rule; must not be adopted verbatim.
- Permission changes: setup-pstack writes ~/.claude/rules/pstack-models.md or ~/.agents/pstack-models.md (outside the project); it does not alter settings.json permissions. Transcript mining (reflect, recall; poteto-mode/SKILL.md:109) reads ~/.claude/projects/*.jsonl, so private session data.
- Prompt-injection surface: poteto-agent tells itself to search ~/.cursor/plugins for a SKILL.md and obey it (agents/poteto-agent.md); playbooks ingest PR comments and bot review text (references/bugbot-triage.md); that is attacker-controlled text read by an agent with shell access. Moderate.
- Always-on persona risk: poteto-mode rewrites the agent's whole style and subagent policy; installed as an always-triggered skill it would override Gideon's orchestration rules (CLAUDE.md "Orchestration order").
- SkillSpector: below.

### SkillSpector (deterministic, --no-llm; run VERIFIED)
- Command: `skillspector scan <clone> --recursive --no-llm --format json --output .../upstream/pstack.skillspector.json` (CLI warned "no sub-skills detected", scanned as one skill).
- Result: 226 findings: 0 CRITICAL, 25 HIGH, 198 MEDIUM, 3 LOW. Overall score 100, severity CRITICAL, recommendation DO_NOT_INSTALL, max issue severity HIGH.
- HIGH locations: README.md:1-86, docs/harness/antigravity.md, docs/guide/06-verify-and-ship.md, skills/poteto-mode/SKILL.md:110, playbooks/autopilot-full.md:8, skills/make-bot-ui/SKILL.md:89, skills/show-me-your-work/SKILL.md:52, skills/maintain-verification-skill/SKILL.md:25, statechart scripts (ir.ts:546, run.ts:260-262, tests, TLA+ corpus). Rule ids/titles were not populated in the JSON (field absent), so per-finding rationale is UNVERIFIED and not triaged by hand.
- Coverage caveat: analysis_completeness partial (0% components fully scanned, 13 static analyzers degraded, "obfuscated instruction text" flagged in watch-pr/*.ts and statechart *.ts). LLM/semantic analyzers disabled by flag. Treat score as a heuristic: most HIGHs sit in prose docs that describe shell, webhooks or transcript paths. My manual read found no hooks, no exfiltration code and no auto-executed network call besides `bun install` and `gh`.

## 6 Performance/token implications
- Skill descriptions are always in context: 60 skills upstream (about 33 already installed here) add description lines to every session. poteto-mode SKILL.md is 122 lines/23.7 KB locally and tells the agent to read it in full before delegating, plus principle leaves on demand (skills/poteto-mode/SKILL.md; local size from ls). Subagent fan-out (arena, swarm, interrogate) multiplies cost by N runners, three-model panels by default (poteto-mode/SKILL.md:92). Defaults are max-effort Opus; that clashes with Gideon's cheapest-model routing.
- watch-pr polls GitHub via `gh`; cost is API calls, not tokens. statechart needs TLC/Lean runs (CPU heavy, UNVERIFIED).

## 7 Model/provider requirements
Cursor-style slugs (`claude-opus-5-5-xhigh-fast`, `gemini-4-neon-xhigh`, `claude-fable-5-2-high`). Claude Code mapping in docs/harness/claude-code.md: `model` limited to opus/sonnet/haiku/fable plus `effort`; non-Claude slugs drop to the session model. Gideon forbids Opus/Fable sub-agents (CLAUDE.md), so every role line needs remapping to sonnet/haiku. No API keys required by pstack itself.

## 8 Reusable candidates for Gideon
1. Principles text (principle-fix-root-causes, prove-it-works, subtract-before-you-add, test-behavior-not-implementation, guard-the-context-window): concept-reimplement as a short rules block in AGENTS.md; copying all 24 costs tokens. MIT permits copy with notice.
2. show-me-your-work/scripts/log.sh: copy-able as is (small, bash, formula-injection sanitising, no network); fits Gideon's reporting/evidence needs. Needs MIT notice if copied.
3. tdd + blast-radius + interrogate skill ideas: concept-reimplement into existing SENTINEL/CRITIC briefs; the tdd skill is explicit-invoke and already installed locally.
4. watch-pr (TypeScript, tests): concept-only for Gideon's Git tab; it needs Bun and `gh`, and Gideon is Node/Rust.
5. docs/harness/claude-code.md mapping table: reference for adapting any pstack skill.

## 9 Do NOT integrate
- poteto-mode as an always-on persona and poteto-agent (hardcoded Opus-max, conflicts with GIDEON as sole orchestrator and the "no Opus sub-agent" rule).
- shipping/worktree-cleanup playbooks (force remove, rm -rf, auto-merge, force push) against CLAUDE.md git rules.
- setup-pstack (writes outside the project, Cursor model slugs).
- make-bot-ui (Grok Bot/Tailscale-specific), statechart/formal-verification (heavy toolchain, niche), benny automations (UNVERIFIED), reflect/recall (reads private transcripts).
- Logo/sponsor images (licence unknown).

## 10 Overlap tags
- Planning: instructions-only (skills/figure-it-out/SKILL.md, poteto-mode/playbooks/multi-phase-plan.md, skills/architect/SKILL.md)
- TDD: instructions-only (skills/tdd/SKILL.md, principle-test-behavior-not-implementation)
- Code review: instructions-only (skills/interrogate/SKILL.md, skills/no-comments/SKILL.md, agents/comment-sicko.md)
- Security: instructions-only, thin (skills/blast-radius/SKILL.md; no dedicated security skill)
- UI/UX review: absent (principle-experience-first is general; make-bot-ui is a builder, not a reviewer)
- Browser QA: instructions-only (skills/create-verification-skill/SKILL.md generates a driver; no browser code shipped)
- Handoffs: instructions-only (skills/ketchup/SKILL.md, poteto-mode/playbooks/session-pickup.md, pause-safely.md)
- Workflow hooks: absent (no hooks in the tree)
- Verification: implemented (skills/statechart/scripts/**, show-me-your-work/scripts/log.sh) and instructions-only (principle-prove-it-works, create-verification-skill)
- Git safety: partly implemented, read-only (skills/poteto-mode/scripts/worktree-audit.sh, watch-pr/*.ts); instructions-only otherwise; note its playbooks are less safe than Gideon's rules
