# Agent model policy, revision 2 (2026-12-26)

Status: PROPOSED. Nothing is applied. `~/.claude/agents` is untouched. Builds on `agent-models-2026-12-26.md`.

## Revised allocation

| Tier | Model | Agents |
|---|---|---|
| Orchestrator | claude-sonnet-5-5 now; 5.6 only after a bench (see conflict 1) | GIDEON |
| Light | claude-haiku-5-5 | SAFO, DISPATCH, SENTINEL, SCRIBE, TRANSCRIBER, RELEASE, ORACLE |
| Standard | claude-sonnet-5-5 | FORGE, AEGIS (routine), SHERLOCK |
| Advanced | claude-sonnet-5-6 | ATLAS, CRITIC, PHOENIX, INTEGRATOR, EVOLVE, VECTOR, BUGHUNTER |
| Escalation | claude-opus-5-6 | critical review, architecture dispute, hard debugging, critical security |

## Conflicts with evidence

1. GIDEON on Sonnet 5.6: no Gideon bench exists. The 12-13 bench backs Sonnet 5.5 (5 of 8 tasks, $1.74 vs $2.74 for Opus 5.5). Public tables show Sonnet 5.6 slightly lower on Terminal-Bench 4.1 (67.9% vs 68.8%) and a third party reports about 10% more tokens per task. GIDEON is about 80% of spend, so a wrong default costs most here. Recommendation: keep 5.5 as default; run `scripts/bench/run.mjs` with 5.6 (about $1.7 per side, one run); switch only if it scores at least as well. Not applied until then.
2. Fallback: `src/router.ts` allows only free nv:/local: fallbacks and refuses a paid Claude fallback on purpose. A Claude-to-Claude fallback (5.6 to 5.5) needs a separate, explicit rule; it must never turn a rate limit into a paid tier (contract: "A rate limit never falls through to a paid tier"). Same-price swap 5.6 to 5.5 is safe on cost; the others are not.
3. FORGE on 5.5 with 5.6 escalation: the contract already escalates after a failed self-check and effort raise, one model up. Going 5.5 to 5.6 is a sideways step at equal price, so escalation for FORGE should be 5.5 at higher effort, then Opus 5.6, not 5.6.
4. Haiku compression: summarizing before escalating costs tokens too. Rule below only compresses when the large part is a cacheable or droppable log, not code under edit.

## Escalation policy

- Ladder per agent: same model with a self-check, then higher effort, then one model up (existing contract line, unchanged), capped at two rounds; after three failed rounds stop and ask.
- AEGIS: routine = 5.5. Complex analysis (new network, credential, parser, subprocess surface) = 5.6. Critical (key handling, auth, installer, data loss) = Opus 5.6 second review.
- SHERLOCK: 5.5; after two failed rounds Opus 5.6.
- Haiku over 100k prompt tokens: (1) estimate input; (2) if the bulk is logs or old output, summarize or truncate; (3) if the task needs the whole context, use Sonnet 5.5 (cheaper than Haiku above 100k only when output is large; check with the price table before routing); (4) never silently pay the 5x rate.
- Cost limits: escalation to Opus needs the task budget (`taskTokens`) to allow it; with no cap, GIDEON states the reason in its "→ agent/model: why" line. Escalation never changes permissions.

## CRITIC independence contract (prompt text)

Add to `critic.md` and the `reviewer` prompt: receive the original task and acceptance criteria, not the author's summary; run `git diff` itself; run its own checks where it can; treat FORGE's explanations as claims to test; report **Blocking** and **Suggestions** in separate lists; tag every result with a status word.

## Fallback rules

- Model unavailable (not auth or bad-model): Sonnet 5.6 agent to claude-sonnet-5-5; Sonnet 5.5 stays, retry once then report BLOCKED; Opus 5.6 to Opus 5.5 (same price). Haiku 5.5 to none: report BLOCKED rather than pay more.
- Every substitution is written to the outcome log and named in the report; no silent change. Config errors surface.

## VECTOR tracking

`src/agentstats.ts` already derives runs, models, tokens, verdicts, failures and health from the outcomes log. Missing: cost, retries, duration, human intervention. Plan: add `cost`, `retries`, `ms`, `handback` fields to outcome rows (optional, backward compatible), extend `AgentStat`, show per model. Cost uses the `PRICES` table (Sonnet 5.6 row already added).

## What will change, by file

| File | Change | Risk |
|---|---|---|
| `~/.claude/agents/*.md` (17) | `model:` pinned per table; CRITIC and AEGIS get the contract and tier text | Global config; needs approval; backups taken |
| `src/mission.ts` contract | Escalation tiers, Haiku rule, fallback rule, GIDEON model line | Changes every mission's prompt; contract tests update |
| `src/mission.ts` ROSTER `reviewer`, `security` prompts | Independence text; security tiers | Low |
| `src/outcomes.ts`, `src/agentstats.ts`, tests | New optional fields and per-model stats | Low; parity checked |
| `src/router.ts` | No change. Claude-to-Claude fallback goes in the mission layer | Keeps free-only guard |
| Already in the branch | Persona ids, Sonnet 5.6 price, apply script | Gate passes |

## Order

1. Bench GIDEON 5.5 vs 5.6 (decides item 1).
2. Contract and agent-file text (items 2 to 6, 8).
3. VECTOR fields and stats (item 7).
4. Apply agent files, one build, install on the maintainer's go-ahead.

## Decision 2026-12-26 (the maintainer): "go to 5.6 from now on"

Overrides conflict 1 above. GIDEON default and every Sonnet agent move to claude-sonnet-5-6. Still true: no Gideon bench backs 5.6, so run `scripts/bench/run.mjs` with it and revert if it scores lower. Haiku stays on claude-haiku-5-5 (no Haiku 5.6 exists). Applied: contract tiers, Haiku rule, fallback rule, reviewer independence (src/mission.ts); critic.md and aegis.md text; all agent files pinned. Not built yet: VECTOR cost, retries, duration and hand-back fields.
