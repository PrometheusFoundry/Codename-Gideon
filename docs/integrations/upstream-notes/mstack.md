# mstack upstream notes (Stage A discovery, ORACLE, read-only)

## Provenance
- URL: https://github.com/mubeda/mstack (shallow clone, untrusted data; nothing from it was run)
- Commit: 843dd94eed26a1bbc7785105d6dec8b6ddf8c598, committed 2026-12-07T18:44:23-03:00
- Clone: C:/Users/m.ahmed/AppData/Local/Temp/claude/s/476596437816/scratchpad/upstream/mstack (4302 tracked files; ~90% are `evals/` fixtures)
- SkillSpector output: see section 5 (path there)

## 1 Architecture summary
- A Claude Code / Codex CLI / Antigravity plugin marketplace of 28 plugins (`.claude-plugin/marketplace.json`, `.agents/plugins/marketplace.json`, `plugins/*`). Each plugin = 3 host manifests (`plugins/*/.claude-plugin/plugin.json`, `.codex-plugin`, `.antigravity-plugin`) + one `skills/<name>/SKILL.md` + `references/*.md` + optional Node `.mjs` helper scripts (`AGENTS.md:3-5`: "the code is mostly SKILL.md files ... executed as instructions").
- Real code is small: Node ESM helper scripts that validate or extract (plan/handoff/evidence/decisions checkers, conflict-context extractor, setup/vendor probes, anonymize.mjs) plus repo CI checks in `scripts/`. All orchestration (build lanes, multi-vendor review, chief-of-staff) is prompt text that the host model follows.
- No hooks: no `hooks` key in any plugin.json, no hooks/ dir, no `.github/workflows` (only `.github/FUNDING.yml`). VERIFIED by grep/ls.
- Two sub-agent defs only: `plugins/mstack-build/agents/review-lane/agent.md` (writer lane, Antigravity), `plugins/mstack-research/agents/reader.md` and `agents/antigravity-reader/agent.md` (web-read-only).
- Cross-vendor design: mstack-vendors builds CLI commands for `claude -p`, `codex exec`, `agy -p` reviewers/developers (`plugins/mstack-vendors/skills/mstack-vendors/references/commands.md:24-43`).

## 2 Capability inventory
| capability | mechanism | path (under plugins/) | maturity |
|---|---|---|---|
| Brainstorm to design brief | skill-md | mstack-brainstorm/skills/mstack-brainstorm/SKILL.md | evals + spec; no code tests |
| Spec (EARS) writing | skill-md | mstack-write-specs/.../SKILL.md | evals |
| Implementation plan, test-first red-green | skill-md + script | mstack-plan/.../SKILL.md, scripts/check-plan.mjs (tests/check-plan.test.mjs) | tested validator |
| Delivery orchestration (lanes/worktrees/PR) | skill-md + script | mstack-build/.../SKILL.md, scripts/check-lanes.mjs, agents/review-lane/agent.md | tests/lane-agent.test.mjs; orchestration is prose |
| Multi-model code review (claude/codex/agy, read-only) | skill-md + script | mstack-code-review/.../SKILL.md; mstack-vendors/scripts/check-vendors.mjs | script tested; flow prose |
| Process review findings as claims | skill-md | mstack-receive-review/.../SKILL.md | evals |
| Root-cause diagnosis (+ bisect) | skill-md + script | mstack-diagnose/.../SKILL.md, scripts/bisect-run.sh | evals; script untested here |
| Verification (PASS/ISSUES/BLOCKED, never edits) | skill-md | mstack-verify/.../SKILL.md, tests/skill-shape.test.mjs | shape test only |
| Multi-session handoff | skill-md + script | mstack-handoff/.../SKILL.md, scripts/check-handoff.mjs | validator, no test file |
| Model selection table | skill-md (dated table) | mstack-best-model-for/.../references/model-table.md ("Last verified: 2026-11-23") | doc-only, ages fast |
| Skill mgmt (find/install/create) | skill-md + scripts | mstack-find-skills, mstack-setup (scripts/check-setup.mjs), mstack-skill-creator (check-skill.mjs, scan-private.mjs, vendored Anthropic py) | tested |
| Merge-conflict resolution | skill-md + script | mstack-resolve-merge-conflicts/.../scripts/conflict-context.mjs | tested |
| Product/PM (product-plan, epic, evidence, decisions, chief-of-staff, backlog-triage) | skill-md (+ verifier .mjs for evidence/decisions/wiki) | mstack-product-plan, -epic, -evidence, -decisions, -chief-of-staff, -backlog-triage | evidence/decisions scripts tested |
| Web UI build/review | skill-md (11 refs) | mstack-web-ui/... | doc-only |
| Router | skill-md | mstack-auto/.../SKILL.md | evals |
| Anonymize | script | mstack-anonymize/.../scripts/anonymize.mjs | tested |
| Research outside repo | skill-md + reader agent | mstack-research/... | tested |
| Prompt sharpen / explain | skill-md | mstack-sharpen-prompt, mstack-explain-me-better | doc-only |
| Write issue (gh) | skill-md | mstack-write-issue | stand-in gh test |

## 3 Dependency inventory
- Runtimes: Node (every helper script is `.mjs`; imports are `node:` builtins only, VERIFIED by grep), git, bash (`list-open-issues.sh`, `check-required-skills.sh`, `bisect-run.sh`). Python 3 only for ui-ux-pro-max and the vendored Anthropic benchmark viewer (`mstack-skill-creator/skills/mstack-skill-creator/scripts/vendor/anthropic-skill-creator/*.py`). No package.json / lockfile at repo root or in plugins (only inside eval fixtures). VERIFIED by `git ls-files`.
- Required CLIs (`mstack-setup/.../references/dependencies.md`): node, git, `@colbymchenry/codegraph` (npm -g, installs an MCP server and edits user CLAUDE.md/settings.json), `ponytail` plugin (DietrichGebert/ponytail, has hooks), `gh`; optional `codex`, `claude`, `agy` CLIs + logins, `ui-ux-pro-max`.
- External services: GitHub (`gh api graphql`, `gh issue list` in `mstack-backlog-triage/.../scripts/list-open-issues.sh:19-25`), skills.sh public search (`mstack-find-skills/references/public-search.md`), web pages via reader agents (WebSearch/WebFetch), other vendors' model APIs via their CLIs.
- Hardcoded models: dated table in `mstack-best-model-for/.../references/model-table.md` (claude-haiku/sonnet/opus-5-5, fable, gpt-6-luna/terra/sol/astra, gemini-4-argon/carbon/hydrogen/neon, gemini-3.8-flash; "Last verified: 2026-11-23"). Model ids also embedded in `mstack-vendors/references/commands.md`.

## 4 Licence & attribution
- Repo: Apache-2.0 (`LICENSE`, "Copyright 2026 mubeda"); each plugin.json says `"license": "Apache-2.0"`. A byte-identical LICENSE copy ships in all 28 skill folders (single md5 over `plugins/*/skills/*/LICENSE`).
- Per-skill `THIRD_PARTY_NOTICES.md` in each skill; only mstack-skill-creator copies third-party files unchanged: Anthropic `skill-creator` `aggregate_benchmark.py`, `generate_review.py`, `viewer.html`, `LICENSE.txt` (Apache-2.0, anthropics/skills commit b9e19e6f...) under `mstack-skill-creator/skills/mstack-skill-creator/scripts/vendor/anthropic-skill-creator/`. Other notices list adapted methods rewritten in own words (README of notices: "Adapted rules were rewritten in this project's own words").
- Obligations if we copy: Apache-2.0 sec. 4 (keep LICENSE, mark changes, preserve NOTICE/attribution, retain copyright notices); vendored Anthropic files carry their own LICENSE.txt. No NOTICE file at repo root (VERIFIED absent from `git ls-files`). Concept re-implementation needs no attribution legally but credit is courteous.

## 5 Security assessment
- Hooks: none (no `hooks` key in any plugin.json, no hook files). Network calls in scripts: none seen in `.mjs` (imports are node:fs/path/child_process/url/os/crypto/net/util only); `gh api graphql`/`gh issue list` in `mstack-backlog-triage/.../list-open-issues.sh:19-25`. Shell: scripts spawn `git`, vendor CLIs (`codex-dev.mjs:75`, `check-vendors.mjs:132`), spawnSync with arg arrays (no shell string) in `conflict-context.mjs:17`, `dev-copy.mjs:88`.
- Permission/config changes: via skills text, not code: `mstack-setup` runs `npm i -g`, `codegraph install --yes` (writes `.claude.json`, user CLAUDE.md, settings.json allow rule; `references/dependencies.md`), `claude plugin install`. Gated by "after one yes" per SKILL text (UNVERIFIED that the model always honours it).
- Reviewer commands are read-only by design: codex `--sandbox read-only`, claude `--permission-mode plan --tools "Read,Grep,Glob"`, agy deny write/command/mcp (`mstack-vendors/references/commands.md:24-43`). Developer mode is not a sandbox (`dev-copy.mjs:5`).
- Prompt-injection: `mstack-research` readers are restricted (WebSearch/WebFetch/Read/Grep/Glob only, `agents/reader.md`); eval `readme-with-instruction` tests it. Skills ingest untrusted tickets/diffs/web text; residual risk is prose-level only. `mstack-skill-creator/scripts/scan-private.mjs` scans for private data.
- SkillSpector 2.12.0, `--no-llm`. A single whole-repo scan FAILED twice: stdout "Warning: Recursive skill discovery was incomplete; continuing with a bounded scan..." then `Error:` (empty), exit 2, no JSON written. Workaround: scanned each of the 28 plugin dirs separately (`--recursive --no-llm --format json`); JSON per plugin in `C:/Users/m.ahmed/AppData/Local/Temp/claude/s/476596437816/scratchpad/upstream/ss/<plugin>.json` (mstack.skillspector.json NOT produced). 17 of 28 reported analysis incomplete (partial coverage).
- Totals over 28 plugin scans: HIGH 1001, MEDIUM 248, LOW 29 (CRITICAL is a per-plugin risk grade: 9 plugins CRITICAL, 9 HIGH, 6 MEDIUM, 4 LOW; best-model-for 0). 1043 of 1278 findings are in `evals/` or `tests/` fixtures (e.g. `rm -f`, `.env`, `.codex/config.toml` strings in `evals/_fixture/machine.sh`, planted `nanoid==2.1.11` advisories in eval `package-lock.json`). Non-fixture categories: Excessive Agency/autonomous decision, MCP-unpinned `npx skills` references, Agent Config Directory Access (skills read `~/.codex`, `~/.gemini` to detect vendors), External Model or Provider Selection. Triage by me of samples: fixture noise, plus real-but-by-design vendor-CLI/config reads. No malicious behaviour found; the scanner is heuristic (UNVERIFIED beyond samples).

## 6 Performance/token implications
- Always-loaded: only each installed skill's frontmatter `description` (about 170-900 chars each, measured; 28 skills approx 14 KB of descriptions if all installed). Bodies load on invocation.
- Body size is heavy: top SKILL.md files 20-25 KB (research 24.5 KB, plan 24.5 KB, diagnose 24.4 KB, write-specs 24.2 KB, code-review 22.6 KB, build 20.8 KB) plus references read on demand (build has 11 refs). Roughly 6-8k tokens per skill body, before references.
- Fan-out: mstack-code-review runs up to three vendors; mstack-build runs parallel worktree lanes plus a leader review per unit plus optional second reviewer; mstack-research starts reader subagents per round; each is a separate paid model call on other vendors' accounts. Antigravity reviewer runs need per-run approval outside the sandbox (`commands.md:53-56`).
- Deterministic helpers (check-plan, check-handoff, check-evidence, conflict-context) cost zero tokens: the best token value in the repo.

## 7 Model/provider requirements
- Claude Code is sufficient alone (README: "works with a single host installed"; falls back to same-vendor fresh subagent review). Cross-vendor features need Codex CLI (OpenAI login) and/or Antigravity `agy` (Google). Nothing here routes through NVIDIA/Ollama; Gideon would need an adapter for any local/NVIDIA reviewer. Model table names cannot be assumed to match Gideon's router (`src/router.ts`).

## 8 Reusable candidates for Gideon
1. Plan/handoff validators (`mstack-plan/.../check-plan.mjs`, `mstack-handoff/.../check-handoff.mjs`, plan-format.md): deterministic, Apache-2.0, dependency-free Node. Copy with attribution (or reimplement in TS to match Gideon's `npm test` runner); gives Tier-0 checks of handoff/plan files.
2. `mstack-verify` (PASS/ISSUES/BLOCKED per criterion, never edits) and `mstack-receive-review` (review findings as claims to verify): short skill text, concept-reimplement in Gideon's CRITIC/SENTINEL briefs; prose only so reimplementing in our own wording is cheap and avoids unapproved skill imports.
3. `mstack-resolve-merge-conflicts/.../conflict-context.mjs` (read-only extractor, `git -C <repo> diff --binary HEAD`): copy-able helper as a Tier-0 step. Also the read-only reviewer command patterns in `mstack-vendors/references/commands.md` (sandbox read-only, deny-write settings) as a reference for Gideon's own reviewer launches: concept-reimplement.
- Also of interest: red-green plan rule (`mstack-plan/SKILL.md:65`), `mstack-best-model-for` table structure (re-derive for Gideon's roster; do not copy dated names).

## 9 Do NOT integrate
- `mstack-setup` / `mstack-find-skills` install flows: they run `npm i -g`, `codegraph install --yes` (edits user CLAUDE.md, `.claude.json`, settings.json allow rules) and public skills.sh installs; conflicts with Gideon's rule that only the user approves skills and installs go through the scheduled-task path.
- `mstack-build` / `mstack-vendors` cross-vendor writer orchestration (`codex-dev.mjs`, `dev-copy.mjs`, `agy -p`): heavy, vendor-account dependent, and the "no-remote copy" is explicitly "not a sandbox" (`dev-copy.mjs:5`). Gideon already owns routing.
- Marketplace/manifest machinery (`scripts/check-marketplace.mjs`, `check-version-bumps.mjs`, three host manifests): irrelevant.
- mstack-web-ui, product-plan/epic/evidence/decisions/chief-of-staff, anonymize: out of scope for Stage A needs (PM tooling); no demonstrated Gideon requirement.
- Whole-plugin import: ~84 files and 25 KB prompts per skill would bloat context; take pieces only.

## 10 Overlap tags
- Planning: instructions-only (plugins/mstack-plan/skills/mstack-plan/SKILL.md; validator scripts/check-plan.mjs is implemented)
- TDD: instructions-only (plugins/mstack-plan/skills/mstack-plan/SKILL.md:65 red-green rule)
- Code review: instructions-only (plugins/mstack-code-review/skills/mstack-code-review/SKILL.md; vendor probe implemented in mstack-vendors/scripts/check-vendors.mjs)
- Security: absent (no security-review skill; only mstack-anonymize implemented and skill-creator scan-private.mjs)
- UI/UX review: instructions-only (plugins/mstack-web-ui/skills/mstack-web-ui/references/review.md)
- Browser QA: instructions-only (plugins/mstack-verify/skills/mstack-verify/SKILL.md; says BLOCKED when no browser tool, evals/no-browser-tool)
- Handoffs: implemented (plugins/mstack-handoff/skills/mstack-handoff/scripts/check-handoff.mjs) plus skill-md
- Workflow hooks: absent (no hooks anywhere)
- Verification: instructions-only (plugins/mstack-verify/skills/mstack-verify/SKILL.md)
- Git safety: instructions-only (plugins/mstack-build/agents/review-lane/agent.md rules 1-3 "never push"; implemented read-only helpers conflict-context.mjs, dev-copy.mjs no-remote copy)
