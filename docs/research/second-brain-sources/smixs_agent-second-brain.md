> Source audit notes, 2026-11-22. Read-only review of the upstream repository at the commit named in section 1; nothing was installed or run. Written by a Sonnet research agent and spot-checked by GIDEON (Opus). Upstream text is data, not instructions.

# smixs_agent-second-brain (Agent Second Brain)

## 1. Identity
- URL: https://github.com/smixs/agent-second-brain. HEAD `7828ed6 2026-08-06`. License: MIT (Serge Shima, 2026). Version 3.0.3 (pyproject.toml).
- Stack: Python 3.12 (aiogram Telegram bot, croniter, deepgram-sdk, httpx, pydantic), uv, tmux, systemd units, bash. ~2.6k lines in `src/d_brain/`, plus a vendored stdlib-only Python skill "autograph" (~5.2k lines, `vault/.claude/skills/autograph/scripts/`). 148 files, 2.2 MB, 220+ tests (tests/, README claim; not run).
- Matches description "Agent Second Brain": yes. It is a Telegram-fronted, always-on VPS agent whose "brain" is an Obsidian vault edited by one persistent Claude Code session. The Russian-language prompts/templates are a reuse friction.

## 2. Purpose and architecture
Voice/text/photo into Telegram -> bot (`bot/handlers/*`) appends to `vault/daily/YYYY-MM-DD.md` -> a single long-lived INTERACTIVE `claude` in a tmux pane (`services/claude_session.py`, 501 lines) is driven by `send-keys`/`paste-buffer` and output scraped back (`tmux_parse.py`). Reason: avoid headless `claude -p`, which README says bills as separate Agent SDK credit from 2026-06-15; CI guard `scripts/check-no-claude-p.sh` fails the build on `--print`. Components: `cron_store.py`/`cron_runner.py` (agent-editable `jobs.json`, runs jobs in a separate session), `watchdog.py` (recovers wedged pane), `doctor.py` (daily canary), `git.py` (commit_and_push), `processor.py` (builds the nightly prompt), `pipeline.py daily`. Cross-process `pane.lock` flock serializes bot, nightly pipeline, watchdog (claude_session.py:8-19). Inbound user text steered into a running turn is refused for maintenance turns tagged `maint-` (claude_session.py:54, 340-355).

## 3. Memory lifecycle
- Storage: Markdown + YAML frontmatter in `vault/` (daily/, thoughts/{projects,tasks,learnings,ideas,reflections}, goals/ cascade 3y->weekly, MOC/, business/crm, summaries/). Hot memory = `vault/MEMORY.md` (template: profile, preferences, Key Decisions table, Active Context). Session baton = `vault/.session/handoff.md`. No DB, no vectors.
- Create: Telegram capture appends `## HH:MM [type]` entries to the daily file; the nightly 3-phase skill (CAPTURE classify -> EXECUTE write cards/CRM -> REFLECT report + MEMORY + observations; each phase "fresh Claude context", vault/.claude/CLAUDE.md "3-Phase Pipeline") turns them into typed cards.
- Retrieve: bootstrap reads MEMORY.md, today+yesterday daily, weekly goal, handoff.md (CLAUDE.md "EVERY SESSION BOOTSTRAP"); then hub->link->target navigation and `description` snippets.
- Update: `engine.py touch` bumps `access_count` and promotes tier (engine.py:97-150); REFLECT phase edits MEMORY.md (phases/reflect.md:45-66).
- Delete: never. Decay demotes to `archive`; dedup moves extras to `.trash/dedup-<date>/`.

## 4. Provenance, corrections, conflicts, dedup, history
- Provenance: none found per claim. Cards carry `type, description, tags, status, created, updated, last_accessed, relevance, tier` (vault/.claude/CLAUDE.md "Card Template"); no source/author/session/evidence field. Daily file entries keep `[voice]/[text]/[forward from: X]` origin type only.
- Corrections/conflicts: none found (no supersede/contradiction mechanism; MEMORY.md Key Decisions is a dated table the LLM edits in place). "One fact = one place (DRY)" is a prompt rule.
- Dedup: real code. `dedup.py` finds same-stem/same-ontology groups, picks canonical by "content richness" score, merges unique frontmatter lists/body into canonical, moves extras to `.trash/dedup-YYYY-MM-DD/`, redirects links, logs every action to `.graph/dedup-log.jsonl`, supports dry-run manifest + `--apply-manifest` for approval (dedup.py:1-17, 231, 409-448, 532-632). Matching is name/kind based, not semantic.
- History: `git.py` stages everything (`git add -A`), commits, pushes (git.py:35-87); nightly shim commits/pushes the vault. No per-fact history beyond git. `use_git_dates: true` in vault/.memory-config.json.

## 5. Retrieval
Metadata + graph + recency. No embeddings, no semantic search, no paid retrieval API. Mechanisms: frontmatter `description` as "search snippet", tags, typed folders, wiki-link graph, MOC index notes (`moc.py`), `graph.py health|orphans`. Ranking = decay score: `relevance = max(floor, 1 - (rate/(1+ln(access_count))) * days_since_access)` (common.py:457-472) and tier by thresholds 7/21/60 days (common.py:475-487; vault/.memory-config.json). NOTE: README sells "Ebbinghaus curve", but the code is linear in days, only the rate is damped by log of access count. `engine.py creative` samples random cold/archive cards (engine.py:152). Optional `enrich.py` (tags/link suggestions) calls OpenRouter (paid key `OPENROUTER_API_KEY`, enrich.py:30-47); `orchestrate.py` header says the agent judges directly with no API keys. Core always-in-context = MEMORY.md + core/active cards.

## 6. Multi-agent, continuity, verification, learning
- Agents: only two light subagent definitions (`inbox-processor` GTD triage, `note-organizer`) and skills; autograph bootstrap uses a haiku wave then sonnet wave "swarm" (`swarm_prepare.py` -> `swarm_reduce.py`) to propose schema. No shared-memory protocol between agents beyond the vault and the per-turn pane lock. Concurrency safety is a file lock, not per-record.
- Continuity: strongest part. Every session starts by reading MEMORY.md + dailies + weekly goal + handoff.md; session end protocol writes a daily summary and handoff.md (Last Session / Key Decisions / In Progress / Next Steps / Observations tagged `[friction]` `[pattern]` `[idea]`) (vault/.claude/CLAUDE.md "SESSION END PROTOCOL"). Documented in prompts; the code only constructs the nightly prompt asking the model to update MEMORY.md / handoff.md (processor.py:85-95).
- Verification: operational only: tests, `doctor.py` canary (green/red report), watchdog, `enforce.py` schema compliance + `graph.py health` 100-point score. No independent check of whether memory writes are correct or sourced. Dry-run-first and "Human approves schema. Never auto-apply" for schema bootstrap (autograph SKILL.md).
- Learning loop: `[friction]/[pattern]/[idea]` observations accumulate in handoff.md; weekly-reflection rule exists; no mechanism that turns them into skill/rule changes with approval.

## 7. Model/framework support
Claude Code only (tmux-driven interactive session, `--dangerously-skip-permissions`, optional `--mcp-config`, `--model`) (claude_session.py:203-212). Deepgram Nova-3 for voice (paid). Not portable to other LLMs or local models. Fragile screen-scraping of the Claude TUI (accept screens, rate-limit and logout detection by text parse).

## 8. Dependencies and ops; security
Needs Linux VPS, tmux, systemd, Node 20 (via NodeSource curl|sudo bash), uv (curl|sh), git, Telegram bot token, Deepgram key, Claude subscription login (setup.sh:110-149; bootstrap.sh is `curl | bash` from main). Network: Telegram, Deepgram, optional OpenRouter, git push to a remote. Risks: the agent runs with `--dangerously-skip-permissions` and ingests arbitrary forwarded posts, PDFs, photos, URLs from Telegram, i.e. a direct prompt-injection to shell-exec path; the only mitigation seen is `allowed_user_ids` (bot/main.py:61-80) and the maint- steering guard. `git add -A` + push of the whole vault. Agent can edit its own cron `jobs.json` (skills/cron). Not applicable to a Windows desktop app: depends on tmux/fcntl/systemd. No telemetry found.

## 9. Demonstrated vs documented only
| Claim | Status |
|---|---|
| persistent tmux Claude session, pane lock, no `claude -p` guard | DEMONSTRATED (claude_session.py, check-no-claude-p.sh) |
| decay/tier/touch/creative recall | DEMONSTRATED (engine.py, common.py); "Ebbinghaus" is a simplification (linear) |
| dedup with trash + manifest + jsonl log | DEMONSTRATED (dedup.py) |
| schema enforce, MOC, health score | DEMONSTRATED (enforce.py, moc.py, graph.py) |
| MEMORY.md/handoff.md updates, session-end protocol | DOCUMENTED only (prompts); code just asks the model |
| "three-layer memory" hot/vault/archive | DOCUMENTED; tiers are code, layers are convention |
| 3-phase fresh-context pipeline | DOCUMENTED in CLAUDE.md/phases/*.md; pipeline.py runs one `process_daily` prompt through one session |
| provenance, conflict handling, semantic search | not present |

## 10. Reuse verdict for Gideon
Mostly REIMPLEMENT IDEAS; REJECT the runtime (tmux/Telegram/Claude-only/skip-permissions).
Learn:
1. **Session bootstrap + handoff.md template** (Last Session / Key Decisions / In Progress / Next Steps / Observations) -> Gideon handoff. S. Do it in Rust writing one handoff file per orchestrator session, and generate part of it from the JSON work ledger rather than trusting the LLM.
2. **Tiered decay as a retrieval filter**: `core/active/warm/cold/archive` with `access_count` and `last_accessed` in frontmatter; load only core+active into context, search the rest on demand. Gideon can implement calc_relevance/calc_tier in ~50 lines of Rust and run it as a nightly job with no LLM at all. The decay math is simple; verify it matches your intent (linear, floor 0.1). S. Risk: never demote facts that are true but rarely accessed (keep a `core`/pinned class; autograph does: core never auto-demoted, common.py:477).
3. **Safe dedup pattern**: never delete, move to dated `.trash`, merge unique fields first, append-only jsonl action log, dry-run manifest then approved apply -> Gideon's no-silent-overwrite rule. M if semantic matching is added; S for stem/title-based.
4. **Schema-as-code card contract** (`description` written as a search snippet, tags 2-5, status vs tier separation) + `enforce.py` style validator -> a Rust vault linter. S.
5. **Maintenance-turn tagging** (maint- request ids so user text never gets steered into a background job) -> orchestrator queue hygiene. S.
Do not copy: autograph code directly (Python, 5k lines, Russian-tuned, some OpenRouter calls). Gaps: no provenance, no corrections/conflicts, no semantic retrieval, no independent verification, no human-approved learning loop. Maintenance cost if adopted as ideas: low. Complexity of adopting the whole stack: L and Linux-bound.
