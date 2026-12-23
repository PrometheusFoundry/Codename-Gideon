# Integration assessment — Freehand (microsoft/FreeHand)

- Source: https://github.com/microsoft/FreeHand @ `67a9683`, MIT (Microsoft). PyPI `freehand-ai`. Paper arXiv:2612.02442. Alpha.
- Decided 2026-12-13: **NOT INSTALLED. Two ideas adopted as proposals for Gideon's own harness.**

## What it is
Not a design tool: an agent harness that competes with Claude Code. A ~200-word descriptive system prompt, one `bash`
tool, the model edits its own transcript file to manage context, and a meter line after each turn (context size,
tokens, cost, time). Reports higher scores at lower cost than Claude Code on its benchmarks with Opus 5.5.

## Why not installed
- **No sandbox**: the model's commands run with your permissions and nothing asks first (its own README). That bypasses
  Gideon's permission tiers, cmdguard and approval rules.
- **No native Windows** ("coming soon"); CLI only under WSL2. Gideon is a Windows app.
- **Second harness / orchestrator**: AGENTS.md allows one orchestrator (GIDEON + ROSTER). Its rules forbid plan mode,
  sub-agents and approvals by design, the opposite of Gideon's contract.
- **Different billing**: it signs in with ChatGPT or an OpenAI/Anthropic **API key** (pay per token), not the maintainer's Claude
  plan. A paid provider needs the maintainer's explicit OK.
- `install.sh` pipes a remote script to `sh` and installs uv; not run.

## Ideas worth taking ("optimize for Gideon") — PROPOSED, not built
1. **Meter in the loop.** Feed each mission a one-line meter after each sub-agent report (tokens so far, context size,
   budget left). Gideon already tracks budget (`src/budget.ts`); surfacing it to the model is cheap and matches
   Freehand's main cost lever. Owner: VECTOR measures before/after on 5 missions.
2. **Describe, don't prescribe.** Freehand's result agrees with our own benchmark (extra agent briefs cost 17-29% more
   tokens for no gain): trim the Mission contract in `src/mission.ts` toward a short description of the runtime plus the
   hard safety rules only. Owner: EVOLVE drafts, CRITIC reviews, measured with `npm run eval:routing`.
3. Optional later: run Freehand in WSL as an *external benchmark* of Gideon missions on the same tasks. Needs an API key
   (paid) and WSL; the maintainer decides.
