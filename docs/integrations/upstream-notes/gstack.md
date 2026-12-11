# gstack upstream notes (Stage A discovery)

## Provenance
- URL: https://github.com/garrytan/gstack
- Commit: c5ac3d0d4d1ccd24a6eaded0444a679b89c989c5, 2026-12-10T17:19:30Z, VERSION 1.110.2.0 (`VERSION`, `package.json`)
- Clone (untrusted, read-only): C:/Users/m.ahmed/AppData/Local/Temp/claude/s/476596437816/scratchpad/upstream/gstack
- 5737 tracked files, 66 skill templates (`*/SKILL.md.tmpl`, ~65 generated `SKILL.md`). Nothing from the clone was run.

## 1 Architecture summary
- Two layers: (a) skill markdown (`<skill>/SKILL.md.tmpl` -> generated `SKILL.md`, via `scripts/gen-skill-docs.ts`, Bun) = instructions only; (b) a large Bun/TypeScript + bash helper layer: `bin/` (~100 `gstack-*` CLIs), `lib/*.ts`, `hosts/claude/hooks/*`, `browse/` (browser daemon), `make-pdf/`, `design/`.
- Installed by cloning to `~/.claude/skills/gstack` and running `./setup` (README.md "Install"; `setup`, `setup.ps1`). `setup` edits global `~/.claude/settings.json` to register hooks (`setup` ~L5082+).
- Browser: preferred engine is the macOS-only Aside browser; fallback is a persistent headless Chromium daemon (Bun.serve on localhost, Playwright/CDP) behind compiled CLI `$B` (ARCHITECTURE.md "The core idea", "The fallback engine"; `browse/src/*`).
- Multi-host: hosts/ has claude, codex, cursor, gemini, copilot, kiro, etc. adapters (`hosts/*.ts`); `model-overlays/` per-model prompt tweaks.
- Heavy self-measurement: evals, CI workflows (`.github/workflows/*`), 1653 files under `test/`.

## 2 Capability inventory
| Capability | Mechanism | File path | Maturity | Windows OK? |
|---|---|---|---|---|
| Idea pushback / design doc (/office-hours) | skill-md | office-hours/SKILL.md | high (README claims eval-tested) | yes (prompt only; preamble calls bash helpers) |
| Plan reviews CEO/eng/design/devex, /autoplan | skill-md | plan-eng-review/, plan-ceo-review/, plan-design-review/, plan-devex-review/, autoplan/ | high | prompt yes; helper bins need Git Bash+Bun |
| Code review + specialist army | skill-md + references | review/SKILL.md, review/specialists/*.md (security, testing, performance, api-contract, data-migration, state-machines...) | high; README admits procedure ran unreliably in a Nov-27 pilot | prompt yes |
| Ship (review panel, tests, PR) | skill-md + bin | ship/SKILL.md, ship/DRIVER.md | high | needs git/gh; bash |
| Browser QA (/qa, /qa-only), design-review | skill-md driving `$B` | qa/, qa-only/, design-review/, browse/SKILL.md | high | `$B` Bun-compiled binary; doc says Windows build `browse/dist/browse.exe` (BROWSER.md:585); cookie import limited (ARCHITECTURE.md:170) |
| Headless browser daemon | code (TS, Bun) + binary (built by `bun build --compile`, not committed: `browse/dist` absent) | browse/src/*.ts, package.json `build:gates` | high | claimed; needs Bun + Playwright Chromium; UNVERIFIED by running |
| Destructive command guard (/careful, /freeze, /guard) | hook (bash) + skill-md | careful/bin/check-careful.sh, freeze/bin/check-freeze.sh, hosts/claude/hooks/destructive-guard-hook.ts | high (replay-tested per README) | bash scripts via `bash -c`; handles PowerShell matcher; Git Bash required |
| Skill contract stop hook / skill routing | hook (Bun TS) | hosts/claude/hooks/skill-contract-stop-hook.ts, skill-route-hook.ts; docs/skill-routing-and-contracts.md | medium; off by default | Git Bash+Bun |
| Context save/restore (handoffs) | skill-md + bin | context-save/SKILL.md, context-restore/, bin/gstack-context-checkpoint, gstack-context-recovery | medium | bash |
| Land/deploy, canary, release docs, retro | skill-md | land-and-deploy/, canary/, document-release/, retro/, setup-deploy/ | medium | prompt yes |
| Design (consult, html, shotgun, motion) | skill-md + TS | design-*/, design/src/cli.ts, lib/design-catalog.ts (Apache-2.0 derived) | medium | partial |
| Security audit | removed (/cso cut: docs/cut-skills.md per README); review/specialists/security.md remains | review/specialists/security.md | n/a | n/a |
| Telemetry / egress ledger | bash+TS | bin/gstack-telemetry-log, gstack-telemetry-sync, gstack-egress, lib/egress-receipt.ts | high | bash |
| Memory/brain sync (gbrain), learn | bin + skill-md | bin/gstack-brain-*, setup-gbrain/, learn/ | medium | UNVERIFIED |
| Pair-agent / tunnel (ngrok) | code | pair-agent/, browse/src (ngrok dep) | medium | UNVERIFIED |
| iOS skills, Capy, openclaw, supabase | skill-md/code | ios-*/, capy/, supabase/ | niche | n/a for Gideon |

## 3 Dependency inventory
- Runtime: Bun >=1.4.2 (package.json engines; setup auto-installs pinned Bun with `--yes`), Node (required on Windows), Git for Windows/Git Bash, bash, python3 (some bins, e.g. bin/gstack-brain-secret-scan.py). `setup.ps1` checks git, bun, node and runs `./setup` in Git Bash.
- npm deps (package.json): @anthropic-ai/sdk, @huggingface/transformers, @ngrok/ngrok, playwright (patched, patches/), sharp, socks, html-to-docx, marked, diff, cross-spawn, xterm. Dev: @anthropic-ai/claude-agent-sdk, typescript.
- External services: GitHub API/raw (update check, bin/gstack-update-check), Supabase telemetry endpoint (supabase/config.sh, bin/gstack-telemetry-sync), ngrok (tunnel), Aside browser (macOS), optional gbrain, Codex/second-model reviewer, impeccable engine binary download (NOTICE.md).
- Hardcoded models: `claude-opus-5-5` (lib/autoplan-shadow.ts:49, lib/context-bill.ts:1374); overlays for opus-4-7/4-8, gpt-5.x/6, gemini, fable-5 (model-overlays/).

## 4 Licence & attribution
- MIT, (c) 2026 Garry Tan (LICENSE:1-3; package.json "license").
- NOTICE.md: Apache-2.0 derived material from impeccable (Paul Bakaus): lib/design-catalog.ts, scripts/resolvers/design.ts, design-consultation sections; unmodified fixture test/fixtures/impeccable-antipatterns.json. Apache-2.0 text in licenses/Apache-2.0.txt; changes must be marked.
- licenses/ also has MIT-elaya, MIT-hallmark, MIT-ibelick, MIT-pstack, MIT-skill-diet, MIT-tstack = further MIT-derived material.
- Obligations: keep MIT notice on any verbatim copy; Apache notice if design files copied. Concept re-implementation needs none, but credit is courteous.

## 5 Security assessment
- Executing hooks: setup registers hooks into GLOBAL `~/.claude/settings.json` (setup ~L5082-5130): PreToolUse destructive guard (on by default), skill routing + skill contracts (off by default), plan-tune/question hooks, timeline stop hook (flags in setup L269). Hook files: hosts/claude/hooks/*. These run Bun/bash on every tool call; a broken hook blocks tools (setup has parse gate `bin/gstack-hook-check`).
- Telemetry/network: bin/gstack-telemetry-sync curls a Supabase endpoint (bin/gstack-telemetry-sync L28-30, L168); update check hits api.github.com / raw.githubusercontent.com (bin/gstack-update-check); egress ledger records attempts (bin/gstack-egress, forensic only, not a control). Tier/consent defaults UNVERIFIED (not traced).
- Shell commands: skills run extensive bash from preambles; setup downloads/installs Bun when missing; downloads impeccable engine only after user opt-in (NOTICE.md).
- Permission changes: modifies settings.json hooks; browser cookie import reads Chrome/Edge profiles + OS keys (ARCHITECTURE.md:184-202); tunnel (ngrok) exposes browser to remote agents.
- Prompt-injection: skills fetch web pages/browser content; docs state page content is untrusted (ARCHITECTURE.md Aside paragraph). Skills are large and instruction-heavy; `sensitive: true` frontmatter on careful.
- SkillSpector (--no-llm, recursive, JSON): see "SkillSpector result" below.

## 6 Performance/token implications
- Generated SKILL.md files are ~10 KB each (review 9.9 KB, ship 10.0 KB, qa 10.1 KB) with sections/ expanded on demand ("lean preamble", README Dec-2 default) but review panel costs ~2.4x a plain review ($1.60 vs $0.66/run, README "Measured"). 66 skills' descriptions load into context list. Hooks add per-tool-call process spawn (Bun/bash) on Windows: UNVERIFIED cost.

## 7 Model/provider requirements
- Works with Claude Code; defaults reference claude-opus-5-5; second-model reviewer uses Codex/OpenAI GPT (README "Measured"); API keys optional. No NVIDIA/Ollama support noted (grep not exhaustive).

## 8 Reusable candidates for Gideon
1. Destructive-command guard families (careful/bin/check-careful.sh, ask vs deny tiers, headless ask->warn rule in destructive-guard-hook.ts header): concept-reimplement in TS; do not copy bash+Bun stack.
2. Review specialist checklists (review/specialists/*.md, review/checklist.md) and qa/references/issue-taxonomy.md: markdown content, copy-with-MIT-notice or rewrite as Gideon roster briefs.
3. Skill-contract stop gate idea (required outputs before stop; hosts/claude/hooks/skill-contract-stop-hook.ts) and egress receipt ledger (lib/egress-receipt.ts): concept-reimplement.
- Also: context-save/restore handoff format (context-save/SKILL.md); /office-hours + plan-review prompts as planning briefs.

## 9 Do NOT integrate
- `setup` / global settings.json hook registration, auto-update, telemetry (Supabase), Aside/ngrok/pair-agent, cookie import, gbrain sync: broad side effects, network egress, conflicts with Gideon's own hooks and approval model.
- The whole Bun toolchain and `browse` daemon as a dependency (Gideon is Tauri/Rust+TS; adds Bun+Playwright+Chromium; Windows cookie path disabled).
- Apache-derived design files unless Apache notice handling is wanted. iOS/Capy/openclaw/supabase skills (irrelevant).

## 10 Overlap tags
- Planning: instructions-only (plan-eng-review/SKILL.md, autoplan/SKILL.md, office-hours/SKILL.md)
- TDD: absent (only captain/SKILL.md.tmpl mentions it; /qa adds regression tests, qa/SKILL.md)
- Code review: instructions-only (review/SKILL.md, review/specialists/*.md); ship panel is skill-md orchestration
- Security: instructions-only (review/specialists/security.md); /cso removed (README); guard is implemented under Git safety
- UI/UX review: instructions-only (design-review/SKILL.md, plan-design-review/SKILL.md)
- Browser QA: implemented (browse/src/*.ts daemon) + instructions (qa/SKILL.md, qa-only/SKILL.md)
- Handoffs: instructions-only (context-save/SKILL.md, context-restore/SKILL.md) backed by bin/gstack-context-checkpoint
- Workflow hooks: implemented (hosts/claude/hooks/*, setup)
- Verification: implemented partly (hosts/claude/hooks/skill-contract-stop-hook.ts, off by default) + instructions (ship/SKILL.md)
- Git safety: implemented (careful/bin/check-careful.sh, freeze/bin/check-freeze.sh, hosts/claude/hooks/destructive-guard-hook.ts)

## SkillSpector result
- Command: `skillspector scan <clone> --recursive --no-llm --format json --output .../upstream/gstack.skillspector.json` (2.0 MB). First run failed with an empty `Error:` (Windows console encoding); rerun with `PYTHONUTF8=1 PYTHONIOENCODING=utf-8` succeeded (~12 min).
- Overall: score 100, CRITICAL, recommendation DO_NOT_INSTALL. 444 issues: CRITICAL 1, HIGH 220, MEDIUM 202, LOW 21.
- HIGH by category: Tool Misuse 77, YARA Match 38, Supply Chain 31, Privilege Escalation 30, Data Exfiltration 19, Agent Snooping 6, Excessive Agency 5, Prompt Injection 4, Anti-Refusal 3, System Prompt Leakage 2.
- The single CRITICAL (YR1, rule agent_skill_credential_exfiltration_webhook) points at CHANGELOG.md:434, a changelog line about restoring `process.env` keys in a Windows test: a YARA false positive. Not manually triaged beyond this; the other 443 are UNVERIFIED individually (static pattern hits on a ~5.7k-file repo with many shell/env/curl helpers; consistent with section 5 findings of real network/settings-write behaviour).
