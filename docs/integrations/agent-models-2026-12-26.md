# Agent model assignments (2026-12-26)

Status: PROPOSED. The repo part (persona display models, Sonnet 5.6 price row) is in this branch. The agent files in `~/.claude/agents` change only when the maintainer approves and runs `node scripts/apply-agent-models.mjs --apply`.

## How many agents

The count is not 19.
- 17 files in `~/.claude/agents`: 16 roster agents plus BUGHUNTER (a helper, not a roster member).
- 18 personas in `src/personas.ts`: GIDEON, the 16 roster agents and STANDBY. The Roster card shows 17 agents plus Standby.
- 10 runtime worker types in `ROSTER` (`src/mission.ts`): Explore, quick-edit, coder, tester, reviewer, researcher, architect, debugger, security, docs.

GIDEON is the main session, not an agent file. This table covers the 17 files plus GIDEON.

## Prices (official page, read 2026-12-26)

Source: platform.claude.com/docs/en/about-claude/pricing. USD per million tokens.

| Model | Input | Output | Cache read |
|---|---|---|---|
| Opus 5.6 | 4 | 20 | 0.20 |
| Sonnet 5.6 | 2 | 10 | 0.10 |
| Sonnet 5.5 | 2 | 10 | 0.10 |
| Haiku 5.5, prompt up to 100k | 0.10 | 0.50 | 0.01 |
| Haiku 5.5, prompt over 100k | 0.50 | 2.50 | 0.05 |

Sonnet 5.6 costs the same per token as Sonnet 5.5. The earlier note "no price for Sonnet 5.6" is closed. A third-party source says Sonnet 5.6 uses about 10% more tokens per task at default effort; that is not verified.

## Assignments

Rules used: agents that edit files stay on Claude. Opus only for the second review of a risky change. Haiku only where the prompt stays under 100k tokens. Free NVIDIA and Qwen models are not assigned to any agent file, because they have no tools.

Evidence classes: **E** = measured or read from a source in this repo or the official page. **I** = inferred, not measured in Gideon.

| Agent | Old | New | Why | Class |
|---|---|---|---|---|
| GIDEON (main session) | claude-sonnet-5-5 | claude-sonnet-5-5 (Opus 5.6 per mission) | 2026-12-13 bench: Sonnet 5.5 matched Opus 5.5 on 5 of 8 tasks at 63% of the cost. No 5.6 bench exists | E |
| ATLAS | sonnet | claude-sonnet-5-6 | Read-only, rarely run, low risk. Same price. Trial for 5.6 | I |
| FORGE | sonnet | claude-sonnet-5-5 | Highest volume, edits files. 5.6 is slightly lower on Terminal-Bench 4.1 (67.9% vs 68.8%, vendor table via llm-stats) and may use more tokens. Pinned until a 5.6 bench | E (bench), I (5.6) |
| SHERLOCK | sonnet | claude-sonnet-5-5 | Debugging. Same reason as FORGE | I |
| CRITIC | sonnet | claude-sonnet-5-6 | Reviews code that 5.5 wrote; a different version adds some independence. Second reviews of risky changes still go to claude-opus-5-6 by the contract | I |
| AEGIS | sonnet | claude-sonnet-5-5 | Security quality over novelty; pinned to the measured model. Risky second review: claude-opus-5-6 | I |
| INTEGRATOR | sonnet | claude-sonnet-5-6 | Rarely run. Trial | I |
| EVOLVE | sonnet | claude-sonnet-5-6 | Rarely run, drafts proposals only. Trial | I |
| VECTOR | sonnet | claude-sonnet-5-6 | Rarely run. Trial | I |
| PHOENIX | sonnet | claude-sonnet-5-6 | Rarely run. Trial | I |
| BUGHUNTER | sonnet | claude-sonnet-5-6 | Read-only helper. Trial | I |
| ORACLE | haiku | claude-haiku-5-5 | Search and reading. Pinned to the exact id. Over 100k prompt it costs 5x, so use Sonnet 5.5 for big reads | E (price) |
| SENTINEL | haiku | claude-haiku-5-5 | Runs tests. Same 100k limit | E (price) |
| SCRIBE | haiku | claude-haiku-5-5 | Docs. Edits files, so Claude | E (price) |
| SAFO | haiku | claude-haiku-5-5 | Board rows | E (price) |
| DISPATCH | haiku | claude-haiku-5-5 | Routing. A free model could make the routing call, but it would need a script around it. Not done here | I |
| TRANSCRIBER | haiku | claude-haiku-5-5 | Requirements, literal edits | E (price) |
| RELEASE | haiku | claude-haiku-5-5 | Builds and git hygiene | E (price) |

Result: 10 agents move to Sonnet 5.6 (trial) or stay on 5.5 pinned, 7 stay on Haiku pinned to `claude-haiku-5-5`. No agent moves to Opus or to a free model. Nothing is faster or cheaper per token; the gain is that every agent now names one exact model, so a CLI alias change cannot move an agent silently.

## What changed in the repo

- `src/personas.ts`: persona models for 12 personas now use exact ids. CRITIC and AEGIS showed "opus" while their agent files used Sonnet; they now match the files. Personas that use a ROSTER type (ATLAS, FORGE, SENTINEL, ORACLE) still follow `ROSTER`.
- `src/models.ts`, `src-tauri/gideon-core/src/usage.rs`, parity fixture: a price row for `claude-sonnet-5-6`. Without it the usage page matched the shorter id `claude-sonnet-5` and overstated cache reads at $0.20.
- `scripts/apply-agent-models.mjs`: dry run by default; `--apply` backs up each file to `~/.paddock/agents-backup-<date>/` first.

## Not changed

- `ROSTER` in `src/mission.ts` keeps the aliases `haiku` and `sonnet`. The orchestrator passes an alias on each Agent call, and the CLI decides which version an alias means. Pinning ids there changes the dispatch checks and is a separate decision. UNVERIFIED: which version each alias resolves to in the installed CLI.
- Effort levels.
- No benchmark was run. Sonnet 5.6 on FORGE and SHERLOCK needs `scripts/bench/run.mjs` first.

## Backups

- Agent files: copied to `~/.paddock/agents-backup-20261226/` (33 files) before any change. Nothing in `~/.claude/agents` has been edited.
- App data: `~/.paddock/appdata-20261226-pre-install-main/` exists from earlier today. Take a new backup before installing.
