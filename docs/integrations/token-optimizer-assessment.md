# Integration assessment — Token Optimizer (alexgreensh/token-optimizer)

- Source: https://github.com/alexgreensh/token-optimizer, commit `50e19d9` (2026-12-09), `package.json` version 5.13.87. Clone at `C:\Users\user\ext\token-optimizer`, read-only. License: PolyForm Noncommercial 1.0.0 plus a small-business permission (see "License").
- Decided: **AVOID (do not install).** Ideas may be borrowed by reference; no code or hook from it is adopted. Proposed by INTEGRATOR, not yet confirmed by the user.
- Status: assessment from reading source and docs only. Nothing was run: no `install.sh`, no `measure.py`, no hooks. Every claim below is from file reads (VERIFIED by source) unless tagged otherwise. All benchmark figures are the vendor's own claims, not measured here.

## What it is
A Python hook pack, skills, a dashboard daemon and a status line for Claude Code (also Codex, OpenCode and others). It cuts tokens by (a) compressing Bash and search output after the tool ran, (b) turning repeat file reads into diffs or skeletons, (c) checkpointing and restoring context around compaction, (d) injecting "lean output" and routing nudges into the conversation, and (e) reporting waste on a dashboard. Mechanism list: `HOOKS.md:15-38`; features table `README.md:349-355`.

Vendor claims (unverified here): Delta Mode about 20% on re-reads, structure map about 30%, bash compression about 10%, search compression about 15%, lean-output nudge "estimated 10-15%, not counterfactually measured" (`README.md:349-353`). Its own snapshot: 24.80M tokens saved, about 8% of spent plus saved, and a $422.88 "estimated routing" figure that is outside the token total (`README.md:321-327`). The 8% metered figure is the honest number; the dollar subtotal is API-equivalent estimate.

## What the installer would change in `~/.claude`
`install.sh` clones into `~/.claude/token-optimizer`, symlinks a skill into `~/.claude/skills/`, then runs `measure.py setup-all-hooks` (`install.sh:1622-1650`). That merges the plugin `hooks.json` into **`~/.claude/settings.json`**: PreToolUse (Read, Agent|Task, mcp__.*), PreCompact x3, SessionStart, SubagentStart, Stop, SessionEnd, StopFailure, UserPromptSubmit, PostToolUse, PostToolUseFailure, PostCompact, CwdChanged (`hooks/hooks.json`, `HOOKS.md:25-40`). Plus:
- `cleanupPeriodDays: 99999` written at SessionStart (`HOOKS.md:80`). Optional `subagentPromptCacheTtl` (opt-in env only).
- **`statusLine`: yes, it writes one.** `setup_quality_bar` adds its `statusline.js` (`lifecycle.py:3918-3935`, `4085-4089`). A foreign statusLine is normally kept and an advisory is printed. **But on the script-install path the SessionStart self-heal calls `setup_quality_bar(force=True)` whenever a foreign statusLine is present and its cache hook is in settings.json, and it treats the foreign line as a "clobber" (`lifecycle.py:5499-5503`).** The script install puts that hook in settings.json, so the user's `statusLine -> statusline-tee.mjs` bridge would be overwritten at the next session start. The plugin-install path only writes into an empty slot (`lifecycle.py:5463-5471`), so it is safe for statusLine but still adds all the hooks. Opt-out is `setup-quality-bar --uninstall` (sticky), which has to be run after the damage.
- `~/.claude/CLAUDE.md`: reads it for analysis (`PRIVACY.md:22-24`); `measure.py inject-routing` can write model-routing instructions into CLAUDE.md (`README.md:735-741`). Opt-in command, not run by the installer.
- UserPromptSubmit and SessionStart inject text into the conversation: verbosity steer, prompt continuity, compaction instructions, checkpoint restore (`HOOKS.md:35`, `HOOKS.md:100-101`).
- No MCP server registered by the installer (the MCP guard hook only watches `mcp__.*` calls).
- Hooks also self-heal: `ensure-health` re-adds missing hooks at SessionStart (`install.sh:1643-1645`, `lifecycle.py:2211`). Removing a hook by hand will not stick.

## Network and telemetry
Claim (`PRIVACY.md:5-8`): no telemetry, no analytics. Source agrees: `HOOKS.md:92-94` says no data goes to the author. Real network use, all non-product-data: GitHub API on install and update checks (`PRIVACY.md:8`); a dashboard page fetches Google Fonts and a GitHub star count when opened; an auto-update check once a day for script installs (`lifecycle.py:5508`). **Keep-Warm is on by default** in Claude Code after a one-line notice: it sends real model requests from your own session to refresh the cache, spending plan limits or API credits, up to $3.00 per rolling 24 h on API billing (`README.md:699`, `PRIVACY.md:8`). That is token spend added by a token-saving tool. It stores credential-redacted tool output and truncated conversation snippets locally (`PRIVACY.md:40-60`); on Windows those stores rely on profile ACLs, not 0600 (`PRIVACY.md:26`). No exfiltration found in what I read; I did not audit every Python file.

## License
PolyForm Noncommercial 1.0.0 (`LICENSE`), plus `LICENSE-SMALL-BUSINESS.md`: internal business use only if the organisation has fewer than 5 people AND under US$20,000 revenue per month (`LICENSE-SMALL-BUSINESS.md` "Small business permission").
- Personal, hobby and research use with no anticipated commercial application is allowed (`LICENSE` "Personal Uses").
- **Not clear for this setup.** Gideon is used alongside employer work (client OS, CablePath-AV in the project memory). Use inside an employer's workflow is a commercial purpose unless the employer qualifies under the small-business permission. If the maintainer uses it only for strictly personal projects it is allowed. This needs the user's own judgement; it is a legal reading, not legal advice.
- Obligations: a copy of the terms (or the URL) and the line `Required Notice: Copyright Alex Greenshpun (https://linkedin.com/in/alexgreensh)` must travel with any copy you distribute. Private use that is not distributed triggers no notice duty. Gideon ships to nobody, so vendoring code would create a notice duty and a noncommercial restriction on Gideon itself. Do not vendor.

## Overlap with Gideon
- Model routing: `src/router.ts` (tiers, circuits, free fallback, `routeFor`). Token Optimizer's routing is advice text, not routing.
- Token budget: `src/budget.ts` (`tally`, `budgetLevel`, per-task verdict).
- Memory and compaction: `gideon memory compact` and `memory.yaml` (`src/mission.ts:118`, `src/memorycli.ts`).
- Hooks present in `~/.claude/hooks/`: `skill-guard.mjs` only (names only checked).
- Real gap Gideon lacks: output compression and read-dedup on Claude Code sessions. That is squeez's job, see its assessment.

## Risks
1. Statusline bridge overwrite on script install (above). Blocker by itself.
2. 15-plus global hooks across nearly every event, on every tool call, each spawning Python; per-hook timeouts up to 120 s (`HOOKS.md:19`). Latency and fragility on Windows.
3. Injects steering text (verbosity steer, restore text, CLAUDE.md routing). Under AGENTS.md section "Third-party tools and orchestrators" this is a second orchestrator; rejected.
4. Self-healing settings writes (SessionStart rewrites settings.json) violate "nothing may write settings.json without approval for that specific change".
5. Keep-Warm adds spend; `cleanupPeriodDays: 99999` keeps transcripts forever.
6. Noncommercial license, with unclear fit for employer-related work.
7. Large surface (vendored multi-host adapters, dashboard daemon): more code to trust than the saving justifies.

## How it would be wired (if the user ever overrides)
Not recommended. If the user insists: install as a plugin (not `install.sh`), pin `50e19d9`, set `TOKEN_OPTIMIZER_STATUS_BAR=0`, run `measure.py keepwarm-decide set off`, and approve each hook entry one by one. No settings.json diff is proposed because the answer is no.

A zero-install alternative, PROPOSED and NOT RUN: read its README section on lean-output nudges and the read-cache idea and, if wanted, ask Gideon's own `src/mission.ts` brief to cap output length. No dependency.

## Verdict
**AVOID.** Strongest reason: the script install clobbers the user's statusLine bridge by design, and it adds many self-healing global hooks plus prompt steering, which conflicts with the one-orchestrator and no-unapproved-settings rules. Its stronger savings ideas (read cache, compaction checkpoints) overlap Gideon's memory and router, and the measured saving it reports is about 8% of tokens. The Opus-overuse problem is a routing problem, which Gideon's router already owns; this tool does not change which model runs.
