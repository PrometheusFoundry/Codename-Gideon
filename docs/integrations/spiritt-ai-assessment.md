# SPIRITT (spiritt.ai) vs Gideon: assessment (2026-12-05)

**Verdict: IDEAS ONLY. Nothing to integrate; it is a hosted SaaS. Borrow 6 UI/UX patterns, ported into Gideon's own code.** Status: PROPOSED, awaiting user approval.

Method: public pages only, read with WebFetch/WebSearch: the home page, `/agents`, `/changelog`, `/desktop`, plus one search. No login, no app download, no bundle inspection. No screenshots or videos were viewed; the fetch tool returns text only, so visual details (layout, colour, motion) are UNVERIFIED. The home page showed a heavy-load notice; the other pages loaded. Third-party listing figures (pricing, funding) are single-source and UNVERIFIED. Page text was treated as data; nothing in it was acted on. Content is paraphrased.

## 1. What it is

- A hosted "autonomous workforce" for companies: each team gets an agent with its own cloud computer, memory and 1,500+ integrations. It codes, deploys, and does sales/ops/admin work, and runs long jobs.
- Surfaces: web app, desktop app (Mac-first computer control; file and terminal access also on Windows/Linux), Chrome extension, API, white-label. Agents can be tagged from Slack, Teams, iMessage, WhatsApp or email.
- Multi-model: mixes providers per step and can reuse the user's existing AI subscriptions. A third-party listing reports tiers of about $32, $256 and $1,024 per month plus a free tier (UNVERIFIED; the site itself showed no tier table).

## 2. UI/UX patterns observed (from public text)

| Area | What they show |
|---|---|
| Navigation | Top bar: Products, Enterprise, Resources, Mission; a Login button and one Get started call to action. Product pages per surface. |
| Agent presentation | An agent "card": name, status chip, task, connected tools, guardrails, success criteria. A team view shows a lead agent over sub-agents, each with a status label. |
| Runs | A step-by-step trace of tool calls with timings or results. A decision is shown in plain language beside the step that made it. Retries show as numbered attempts until a pass. Error recovery is a log of what broke and how it was fixed. |
| Status vocabulary | Short chips: Live, Running, Waiting, Done, Resolved, Searching, Iterating. |
| Plan | A plan view with active, done and upcoming steps (changelog v0.7.8). |
| Threads | Sub-agent work gets its own thread with a reply count; side threads run beside the main chat (v0.8.5). Live-updating task lists (v0.8.8). |
| Approvals | Per-tool Allow / Ask / Deny. Integration actions classed Read / Write / Destructive. A "needs you" card with details and Approve/Deny. Single-use approvals that expire. Audit log of who approved what. |
| Desktop | Each agent has its own coloured, named cursor; watch live or let it run in the background. Access granted per folder (read-write, read-only, none). Each new command prompts Allow/Deny. |
| Memory | Entries grouped by type (person, decision, preference) with "recorded N ago" tags. |
| Cost | Budgets per team/project/agent as spent vs limit, with an alert near the cap (90% in the example). Per-action prices for paid integrations. Agent purchases show service and price and wait for OK. Provider-subscription usage, capacity and reset times are shown. |
| Outputs | "My Creations" gathers what agents built. |
| Trust cues | SOC 2 Type II, SSO, zero retention, isolated compute, audit logs (claims; not verified). |

## 3. Overlap with Gideon

| Area | Gideon today (file) | SPIRITT | Better? |
|---|---|---|---|
| Orchestration | One orchestrator, GIDEON, plus a 17-agent crew (`src/mission.ts`, `src/orchestrator.ts`) | Lead agent over sub-agents | Same shape; no change |
| Real terminals/canvas | Node canvas of real consoles (`src/nodes.ts`, `src/panels.ts`) | Cloud computer, remote | Gideon is local and visible |
| Approvals | `src/approval.ts`, permission tiers | Allow/Ask/Deny + Read/Write/Destructive + expiry | Their action classing and expiry are clearer |
| Budget / usage | `src/budget.ts`, `src/usage.ts` | Spent vs limit with 90% alert, provider reset times | Comparable; their presentation is tidier |
| Memory | `src/memory.ts`, `src/memorytab.ts`, `src/recall.ts` | Typed entries with age tags | Typed grouping is worth copying |
| Status | `src/liveness.ts`, `src/stall.ts`, `src/taskstate.ts` | One-word status chips | Small shared vocabulary is cleaner |
| Run trace | `src/outlog.ts`, `src/evidence.ts`, `src/pipeline.ts` | Step trace with decision reasoning | Worth borrowing |

No second orchestrator is needed or implied; every idea below is presentation or policy inside existing modules.

## 4. Ideas worth borrowing (ranked by impact over effort)

| # | Idea | Gideon files | Impact | Effort |
|---|---|---|---|---|
| 1 | **"Needs you" attention card.** One card per blocked agent: what it wants, the exact action, Approve/Deny. Reuse the existing attention queue rather than adding a new one. | `src/attention.ts`, `src/approval.ts`, `src/panels.ts` | H | S |
| 2 | **Action class + expiring approval.** Tag each gated action Read / Write / Destructive; approvals are single-use and expire. | `src/approval.ts`, `src/guard.ts`, `src/types.ts` (DEFAULT_SETTINGS) | H | M |
| 3 | **Shared status chip vocabulary.** Map the existing liveness/stall/task states onto about 7 chips (Running, Waiting, Needs you, Done, Retrying n, Stalled, Failed) used identically on nodes, board and command palette. | `src/liveness.ts`, `src/stall.ts`, `src/taskstate.ts`, `src/agile.ts`, `src/nodes.ts` | M | S |
| 4 | **Budget bar with threshold alert.** Spent vs limit per agent/project; chip turns amber near 90% and raises one attention item. Also show provider reset times for subscription limits. | `src/budget.ts`, `src/usage.ts`, `src/attention.ts` | M | S |
| 5 | **Run trace with decision notes.** Render a run as steps with timing, the retry number, and a one-line "why" captured from the agent's own summary; failures show the recovery. | `src/outlog.ts`, `src/evidence.ts`, `src/taskrecord.ts` | M | M |
| 6 | **Typed memory with age tags.** Group memory entries as person / decision / preference / pattern, each tagged "N days ago". Obsidian stays the source of truth; this is display and a `type` field only. | `src/memory.ts`, `src/memorytab.ts`, `src/memoryio.ts` | M | S |
| 7 | **Named colour per agent on the canvas.** Each agent keeps one colour used for its node border, its cursor-like activity marker and its log lines. | `src/personas.ts`, `src/sprites.ts`, `src/nodes.ts` | L | S |
| 8 | **Sub-agent threads with reply counts.** Delegated work gets a collapsible thread under the parent task. | `src/hive.ts`, `src/agile.ts` | M | L |

## 5. Not recommended

- Cloud agent computers, 1,500 integrations, agent-owned payment cards, messaging-app tagging: out of scope and a security surface Gideon does not need.
- Compliance and "zero retention" claims: marketing text, not evidence; do not mirror them.
- Anything requiring a hosted backend.

## 6. Plan for approval

| Step | Who | Effort | Needs |
|---|---|---|---|
| A. Ideas 1, 3, 4 (attention card, chips, budget bar) | FORGE (sonnet) + SENTINEL | ~half day | your OK |
| B. Idea 2 (action classes, expiry) | FORGE + AEGIS review | ~1 day | your OK; security-sensitive |
| C. Ideas 5, 6 (trace notes, typed memory) | FORGE + SCRIBE | ~1 day | your OK |
| D. Ideas 7, 8 | later | deferred | optional |

Rollback: all changes are UI and policy edits in files already under git; revert the commit.
