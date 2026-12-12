# Upstream audit: mstack, pstack, gstack, astack

Status: assessment, 2026-12-11. Author: SCRIBE (Sonnet). Evidence: the five notes in `docs/integrations/upstream-notes/` (`mstack.md`, `pstack.md`, `gstack.md`, `astack.md`, `gideon-baseline.md`). Nothing from any upstream was installed or run. Entry numbers below follow the notes' section numbers. Licence detail: `LICENCE_AND_ATTRIBUTION.md`. Capability matrix: `UPSTREAM_COMPATIBILITY.md`.

## Provenance

| Repo | Commit | Commit date | Licence | SkillSpector headline (`--no-llm`, v2.12.0 for mstack) |
|---|---|---|---|---|
| mstack (github.com/mubeda/mstack) | 843dd94e | 2026-12-07 | Apache-2.0 | 1278 findings over 28 per-plugin scans: HIGH 1001, MEDIUM 248, LOW 29. 9 plugins graded CRITICAL |
| pstack (github.com/backnotprop/pstack, mirror of cursor/plugins pstack) | 9fa04c93 | 2026-12-10 | MIT | 226 findings: HIGH 25, MEDIUM 198, LOW 3, CRITICAL 0. DO_NOT_INSTALL |
| gstack (github.com/garrytan/gstack) | c5ac3d0d | 2026-12-10 | MIT (+ Apache-2.0 derived files) | 444 findings: CRITICAL 1, HIGH 220, MEDIUM 202, LOW 21. DO_NOT_INSTALL |
| astack (github.com/vahaah/astack) | e4c45537 | 2026-12-02 | MIT | 172 findings: HIGH 100, MEDIUM 71, LOW 1, CRITICAL 0. DO_NOT_INSTALL |

SkillSpector caveats, all four repos:
- Coverage was partial in every case. pstack: 0% of components fully scanned. astack: 0% of 2078 components fully scanned. gstack: scan completed only after a UTF-8 environment retry. mstack: a whole-repo scan failed twice (exit 2), so each plugin was scanned alone and 17 of 28 reported incomplete analysis. No mstack combined JSON exists.
- HIGH findings were not fully triaged. gstack's one CRITICAL was checked (a changelog line, YARA false positive). mstack findings were sampled (1043 of 1278 sit in `evals/` or `tests/` fixtures). pstack and astack HIGHs were read in part. The rest are UNVERIFIED individually.
- DO_NOT_INSTALL is the tool's verdict for pstack, gstack and astack. The mstack scan produced per-plugin grades, not one verdict. Do not read any of these as "safe". Do not read DO_NOT_INSTALL as "proven malicious" either: the scanner is heuristic and the LLM analyzers were off.

## mstack

1. Architecture: plugin marketplace, 28 plugins, mostly SKILL.md plus small Node `.mjs` helpers. Orchestration is prose. No hooks. (`mstack.md` s1)
2. Capabilities: plan/EARS spec, build lanes, multi-vendor review, diagnose, verify, handoff, merge-conflict context, product/PM skills. (s2)
3. Dependencies: Node builtins only, git, bash. `mstack-setup` also wants `@colbymchenry/codegraph` (npm -g) and the `ponytail` plugin. (s3)
4. Licence: Apache-2.0, copyright mubeda. No root NOTICE. Per-skill `THIRD_PARTY_NOTICES.md`. Three Anthropic files vendored unchanged. (s4)
5. Gideon compatibility: helpers are portable (Node). Skills are prose. Cross-vendor features assume Codex and `agy` CLIs. (s7, s10)
6. Security: no hooks, no scripted network except `gh`. Setup skills write user config via `npm i -g` and `codegraph install --yes`. Reviewer commands are read-only by design. (s5)
7. Performance: skill bodies 20-25 KB (about 6-8k tokens each). Deterministic validators cost no tokens. Review and build fan out to paid vendor calls. (s6)
8. Model requirements: Claude Code alone is enough. Dated model table (verified 2026-11-23) will not match Gideon's router. (s7)
9. Reusable candidates: `check-plan.mjs`, `check-handoff.mjs`, `conflict-context.mjs`; verify and receive-review concepts; read-only reviewer command patterns. (s8)
10. Do not integrate: `mstack-setup` and `mstack-find-skills` install flows; `mstack-build` and `mstack-vendors` writer orchestration; marketplace machinery; PM skills; whole-plugin import. (s9)

## pstack

1. Architecture: content pack, 713 files, 60 skills, 2 agents, no hooks, no CI. Real code is small (watch-pr on Bun, a worktree audit script, `log.sh`, statechart checker). Cursor-first. (`pstack.md` s1)
2. Capabilities: poteto-mode persona plus playbooks, 24 principle skills, tdd, architect, arena, swarm, interrogate, blast-radius, verification generators. (s2)
3. Dependencies: Bun for watch-pr (`bun install` on first use), `gh`, git; Node plus TLC/Lean for statechart. (s3)
4. Licence: MIT, Copyright (c) 2026 Lauren Tan. Images in `assets/`, `mirror-assets/`, `docs/guide/images/` have unknown licence. (s4)
5. Gideon compatibility: prose ports well. Scripts need Bun. Model slugs are Cursor-style and Opus-max by default. (s7)
6. Security: no hooks. Playbooks tell the agent to force-remove worktrees, squash-merge and force-push. `poteto-agent` obeys SKILL.md found under `~/.cursor/plugins`. reflect/recall read private transcripts. (s5)
7. Performance: poteto-mode is 23.7 KB and told to be read in full. arena/swarm/interrogate multiply cost by the number of runners. (s6)
8. Model requirements: needs remapping to sonnet/haiku for every role line. No API keys. (s7)
9. Reusable candidates: a short principles block; `show-me-your-work/scripts/log.sh`; tdd, blast-radius, interrogate ideas; `docs/harness/claude-code.md` mapping table. (s8)
10. Do not integrate: poteto-mode as always-on persona, poteto-agent, shipping and worktree-cleanup playbooks, setup-pstack, make-bot-ui, statechart, reflect/recall, logo and sponsor images. (s9)

## gstack

1. Architecture: skill templates generated to SKILL.md, plus a large Bun/TS/bash layer (about 100 `gstack-*` CLIs, hooks, a browser daemon). `setup` edits global `~/.claude/settings.json`. (`gstack.md` s1)
2. Capabilities: office-hours, plan reviews, review specialists, ship, QA and design review on a headless browser, destructive-command guard, context save/restore, telemetry. (s2)
3. Dependencies: Bun >= 1.4.2, Node, Git Bash, python3, Playwright, many npm packages. Network services: GitHub, Supabase telemetry, ngrok. (s3)
4. Licence: MIT, Copyright (c) 2026 Garry Tan. `NOTICE.md`: Apache-2.0 files derived from impeccable (Paul Bakaus). `licenses/` also holds MIT texts for elaya, hallmark, ibelick, pstack, skill-diet, tstack. (s4)
5. Gideon compatibility: prompts port; helper binaries need Git Bash and Bun. The browse daemon `browse.exe` on Windows is claimed in docs, UNVERIFIED. (s2)
6. Security: registers global hooks; telemetry sync to Supabase; update checks to GitHub; browser cookie import reads Chrome/Edge profiles; ngrok tunnel. (s5)
7. Performance: SKILL.md about 10 KB each; review panel about 2.4x the cost of a plain review (upstream README figures, not verified here). Hook spawn cost on Windows UNVERIFIED. (s6)
8. Model requirements: defaults to `claude-opus-5-5`; second-model reviewer uses Codex/GPT. (s7)
9. Reusable candidates: destructive-command guard design (as TypeScript), review specialist checklists, QA issue taxonomy, skill-contract stop-gate idea, context-save format. (s8)
10. Do not integrate: `setup`, global hook registration, auto-update, telemetry, Aside/ngrok/pair-agent, cookie import, gbrain sync, the Bun toolchain and browse daemon, iOS/Capy/openclaw/supabase skills. (s9)

## astack

1. Architecture: plugin plus TypeScript CLI. Skills, rules, 5 agents, 13 hook handlers, `astack check` commands. `dist/` is committed generated output (1.1 MB bundle `bin/astack.js`). ADR-driven. (`astack.md` s1)
2. Capabilities: plan grill rounds, merge guard, destructive-git guard, outbound deny-list, duplicate-PR guard, change-proof (TLA+), tdd, code-review, takeover and handoff playbooks. (s2)
3. Dependencies: Bun (build/test), Node >= 22, `sh` to launch hooks, `gh`, git, Java 17+ and a downloaded `tla2tools.jar` for proofs. (s3)
4. Licence: MIT, Copyright (c) 2026 Alex Vakhitov. `NOTICE` lists material adapted from pstack, mattpocock/skills, cursor-team-kit and tstack, plus bundled `yaml` (ISC). (s4, and `NOTICE` read directly)
5. Gideon compatibility: hooks and CLI assume POSIX `sh` and Bun/Node. `pty_session.py` is POSIX-only. Windows is UNVERIFIED for guards and proofs. (s2)
6. Security: four hook events, PreToolUse matcher covers Edit, Write, Bash and every MCP tool, 10 s timeout. Executes an opaque 1.1 MB bundle. No telemetry found. Guard "stops a mistake, not a hostile agent". (s5)
7. Performance: about 255 KB of SKILL.md across 43 skills. A process cold start on every tool call, UNVERIFIED. TLC capped at 60 s. (s6)
8. Model requirements: agents pin `opus` or `inherit`. No API keys. (s7)
9. Reusable candidates: merge and work-loss guard pattern (reimplement), change-proof rung idea, tdd and plan and session-pickup text, fail-open versus fail-closed table. (s8)
10. Do not integrate: the CLI, `hooks.json` and `dist` bundle wholesale; the proof gate; `pty_session.py`; opus/inherit agents; outbound deny-list, file-pr and babysit-pr. (s9)

## What was not verified

- No upstream code was run, installed or built. Windows behaviour of every hook, daemon and CLI is UNVERIFIED.
- SkillSpector: partial coverage in all four, HIGH findings not fully triaged, per-finding rule text missing for pstack. No LLM pass. Counts are heuristic.
- Costs and timings quoted from upstream READMEs (gstack review panel ratio) were not reproduced.
- pstack `automations/benny`, astack `apply`/`setup` scripts, gstack telemetry consent defaults, astack `external-seats.md` were not read in depth.
- Licences of pstack images, the TLC jar, and all npm dependencies were not checked.
- Gideon: `npm test` and `tsc` were NOT RUN (no `node_modules` in the worktree); the baseline is a source read at 369759a (0.9.61).
