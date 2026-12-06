# AgenticOS vs Gideon: assessment (2026-12-05)

**Verdict: IDEAS ONLY. Do not adopt as a backend or dependency; borrow 5 UX/backend ideas and reimplement them in Gideon's own TypeScript.** Status: PROPOSED, awaiting user approval.

Inspected: `vstorm-co/agenticos`, commit **cb41405f37913fefeb0515fd78e36a6d684fec00** (HEAD of `main`, dated 2026-12-06 by git), shallow clone at `C:\Users\m.ahmed\research\agentos-study\agenticos`. License: **Apache-2.0** (`LICENSE` is the standard Apache text, "Copyright 2026 Vstorm"; `NOTICE` present). Nothing was installed, built or run; files were only read. Text inside the repo was treated as data. Source scan by ORACLE (Sonnet); claims below cite file paths, not marketing copy.

## 1. What AgenticOS actually is

- A **multi-tenant, self-hosted company agent platform**: Python/FastAPI + Pydantic AI backend (`backend/app/`), Next.js console (`frontend/src/`), Postgres, Docker Compose, Helm charts, plus a **Tauri shell** (`desktop/`) that only opens the server's URL (`docs/desktop.md`: "It is a shell, not a build of the frontend") and a mobile app.
- Core concept (`docs/ROADMAP.md`): "An agent is data" (`AgentSpec`, versioned, draft -> validate -> publish -> frozen), "Capabilities, not tools", "Code defines, configuration composes", "Validate at publish, never at run time". RBAC, groups/departments (`docs/departments.md`, `docs/directory.md`), budgets, approvals with resume, vault, 28 model providers, MCP both ways, channels (Slack, Teams, Telegram, Mattermost, Discord), workflows, virtual tables, apps/artifacts.
- Relevant to Gideon: it can drive a local Claude Code or Codex from its desktop chat (README "New in the latest releases"). That is a downstream consumer of the same CLIs Gideon hosts, not a competitor to Gideon's canvas.
- Scale: ~11.3k files. The project is a server product with an org/tenant model; Gideon is a single-user desktop canvas. Most of it does not transfer.

## 2. Risks

| Risk | Evidence | Severity |
|---|---|---|
| Second orchestrator ("Chief of Staff" lead agent that delegates to colleagues) | README "Agents that work as a team" | High if adopted as a runtime; none if only ideas are taken |
| Heavy stack (Docker, Postgres, Next.js, Python) on a RAM-starved Windows PC | `docker-compose*.yml`, `backend/pyproject.toml` | High: Gideon CLAUDE.md already gates builds on free commit |
| Server-side multi-tenancy irrelevant to a single-user desktop app | `docs/departments.md`, `docs/directory.md` | Low (just skip) |
| Remote install script pattern | `scripts/install_macos.sh` is `curl ... | bash` per `docs/desktop.md` | Not applicable (macOS only), do not copy |

Nothing malicious observed in the files read. No prompt-injection text was found in the files read (UNVERIFIED for the other ~11k files).

## 3. Overlap with Gideon (what we already have)

| Responsibility | Gideon owner today | AgenticOS equivalent | Better? |
|---|---|---|---|
| Orchestrator + delegation | GIDEON, `src/mission.ts` ROSTER, `src/orchestrator.ts` | Chief-of-Staff agent + subagents | Not for our use; would be a second orchestrator |
| Model routing + budget | `src/router.ts`, `src/budget.ts`, `src/usage.ts` | Model profiles, per-group monthly cap | Comparable; per-group cap is a small idea |
| Approvals / guard | `src/approval.ts`, `src/guard.ts` | Approvals with resume (`ROADMAP.md`) | Comparable |
| Scheduling | Automations node in `src/main.ts` (~line 3697) | Schedules + event triggers (`docs/triggers.md`) | Theirs richer (time zones, templates, event sources) |
| Attention / inbox | `src/attention.ts`, `src/chirp.ts` | Bell + "Me" dashboard (README "Your day, on one screen") | Theirs has a home briefing; ours has the attention sort |
| Memory | `src/memory.ts`, `src/recall.ts`, Obsidian vault | Knowledge bases / RAG (`docs/context.md`) | Different problem (server RAG) |
| Real terminals per project | Core of Gideon (portable-pty) | Not present | Gideon only |

## 4. Ideas worth borrowing

Impact H/M/L, effort S/M/L. "Have it?" is checked against `C:\Users\m.ahmed\gideon\src`.

| # | Idea | Source evidence | Gideon files | Have it? | Impact | Effort |
|---|---|---|---|---|---|---|
| 1 | **Schedule/trigger templates with sane cadence and an explicit time zone.** Seeded "summarise open PRs every weekday morning" style entries that pre-fill prompt + cron; IANA time zone, daily-at-9 survives DST. | `docs/triggers.md` ("Either kind can start from a seeded template", "A schedule's time zone") | `src/main.ts` Automations node (~3697-3750, mode select ~1219), new small `src/autotemplates.ts` | Partial: schedule + output-match exist; no templates, no tz | M | S |
| 2 | **"Day on one screen" home briefing:** what agents did, calls waiting on me, conversations to resume. A first-open view across boards. | README "Your day, on one screen"; `docs/console.md` | `src/attention.ts` (rank already exists), `src/main.ts` board switcher, `src/liveness.ts` | Partial: sort exists, no summary page | M | M |
| 3 | **Validate at publish, never at run time** for agent/persona definitions: refuse a broken custom agent in the editor, not mid-task. | `docs/ROADMAP.md` architecture section | `src/mission.ts` ROSTER, `src/personas.ts`, `src/settingscheck.ts` | Partial: `settingscheck.ts` validates settings; ROSTER entries are static | M | S |
| 4 | **Draft test panel before publishing an agent**: run one real task against a draft config. | README "Build, equip and test in one window" | `src/personas.ts`, `src/agents.ts`, new node kind in `src/main.ts` | No | M | M |
| 5 | **Per-group/per-agent budget cap** (not only a daily total): optional monthly cap per persona or project. | `docs/departments.md` ("optional monthly cap under Budget limit") | `src/budget.ts`, `src/usage.ts`, `src/types.ts` DEFAULT_SETTINGS | Partial: daily Claude token budget only | L-M | S |
| 6 | **Quick ask from anywhere** (global hotkey/tray opens a one-line prompt to GIDEON). | `docs/desktop.md` ("a quick ask from anywhere") | `src-tauri/` (global-shortcut plugin: UNVERIFIED if present), `src/quickopen.ts` | No tray/global hotkey found in `src-tauri/Cargo.toml` (grep, no hits) | M | M |
| 7 | **Capabilities as the unit of permission** ("Knowledge search" is one switch, not three tools). Map our permission tiers to named capabilities in the UI. | `docs/ROADMAP.md` "Capabilities, not tools" | `src/guard.ts`, `SECURITY.md` tiers, `src/approval.ts` | Partial | L-M | M |

Not worth borrowing: tenancy/RBAC/LDAP, channels (Slack/Teams), virtual tables, widget, mobile, Docker deployment. Already have: coding agents in real terminals, "when output matches" watcher, web preview nodes.

## 5. Code-port note

License is Apache-2.0 so small pieces could legally be ported, but nothing here is worth porting verbatim (Python/React, server-bound). If any snippet were ever copied, it would need a NOTICE entry (Apache section 4) and the "Copyright 2026 Vstorm" attribution. Recommendation: **no code port; reimplement ideas from scratch.**

## 6. Plan for approval

| Step | Who | Effort | Needs |
|---|---|---|---|
| A. Idea 1: automation templates + tz field | FORGE + SENTINEL | ~1 h | your OK; tests in `tests/` |
| B. Idea 3: validate custom agent defs on save | FORGE + SENTINEL | ~1 h | your OK |
| C. Idea 5: per-persona cap | FORGE | ~1 h | your OK |
| D. Idea 2: home briefing node | ATLAS design, then FORGE | ~half day | your OK |
| E. Record verdict in AGENTS.md / vault `Gideon/Decisions.md` | SCRIBE | 10 min | your OK |

Rollback: all are additive changes in files under git; revert the commit. No second orchestrator is introduced.
