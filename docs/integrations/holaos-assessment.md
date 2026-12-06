# holaOS vs Gideon: assessment (2026-12-05)

**Verdict: IDEAS ONLY. No code port, no dependency. Borrow 6 UX ideas and reimplement them from scratch.** Status: PROPOSED, awaiting user approval.

Inspected: `holaboss-ai/holaOS`, commit **6fc5431f59e40b7f9b44b6cfac2749a4bff32348** (HEAD of default branch), shallow clone at `C:\Users\m.ahmed\research\agentos-study\holaos`. Nothing was installed, built or run; files were only read and treated as data.

**License: "Modified Apache 2.0" (`LICENSE`). This is NOT an SPDX identifier and NOT permissive.** It adds conditions: (a) no hosted service to third parties and no embedding "as a component of a product or service that is sold, licensed, or otherwise commercially distributed" without written authorization; (b) the logo/copyright in the `desktop/` frontend may not be removed; (c) contributors agree the producer may change the license. Verdict on code: **never copy code from it** (treat like a restricted license). Ideas and UX patterns are not covered by copyright, so reimplementing them is fine. The README also says `desktop/` is the frontend, but the repo actually has `apps/desktop/`; the license text refers to a path that does not exist (inference: stale wording).

## 1. What holaOS actually is

- An **Electron + React desktop "agentic workspace"** (`apps/desktop/`, `electron/`) over a **TypeScript runtime** (`runtime/api-server`, `runtime/harness-host`, `runtime/channel-gateway`, `runtime/state-store`) with `packages/` (app-sdk, app-host, ui, editor, remote-api). Bun/turbo monorepo; ~2.2k files.
- Runs Claude Code, Codex, or its own agent over **shared memory, tools, skills and apps** (README "Agents"). Marketplace of "HolaApps" (live app surfaces beside the agent), a "HolaHub" recipe platform (cloud), IM channels (Slack, Feishu, DingTalk, WeChat), Composio integrations (`runtime/api-server/src/composio-*.ts`), cron automations (`cron-worker.ts`, `cronjob-runtime.ts`), memory (`memory-*.ts`).
- Heavy cloud coupling: built-in models via the vendor account, billing/credits (`components/billing`), cloud marketplace and hub. Not offline-first despite the "local-first" claim for memory files.

## 2. Risks

| Risk | Evidence | Severity |
|---|---|---|
| License bars embedding in a distributed product; logo clause | `LICENSE` | High for any code reuse; none for ideas |
| Competing orchestration: its own agent harness, coordinator sessions | `runtime/api-server/src/coordinator-session-routing.ts`, `runtime/harnesses` | High if adopted as runtime |
| Cloud account/billing path in the desktop app | `apps/desktop/src/components/billing`, `auth` | Medium (not applicable) |
| Instruction file asks agents to always use Context7 MCP "without requiring an explicit user prompt" | `AGENTS.md` | Info only; it is data, not applied to Gideon |

## 3. Overlap with Gideon

| Responsibility | Gideon owner today | holaOS equivalent | Better? |
|---|---|---|---|
| Multi-project shell | Boards + console switcher in `src/main.ts`, `src/attention.ts` | Workspace control center (`docs/plans/2026-05-02-workspace-control-center-spec.md`) | Theirs adds a gallery home; ours is a canvas per project |
| Apps beside agent | Canvas nodes (web preview, Langflow in `src/langflow.ts`, studios) | HolaApps surfaces (`components/panes/AppSurfacePane.tsx`) | Equal; ours is more flexible |
| Notifications | `src/chirp.ts`, toasts in `src/main.ts` | `NotificationToastStack.tsx`, `NotificationInbox.tsx`, `OperationsDrawer.tsx` | Theirs has inbox + running tabs |
| Automations | Automations node (`src/main.ts` ~3697) | `AutomationsPane.tsx` + example preview dialog | Theirs has example gallery |
| Memory | `src/memory.ts`, `src/recall.ts`, vault | Memory tree PRD (`docs/plans/2026-05-20-memory-redesign-prd.md`) | Different; PRD has good separation rules |
| Orchestrator | GIDEON | coordinator sessions | Ours; keep single |

## 4. Ideas worth borrowing

| # | Idea | Source evidence | Gideon files | Have it? | Impact | Effort |
|---|---|---|---|---|---|---|
| 1 | **Example gallery with preview-before-use.** Pre-built automation examples open a preview dialog showing name, instruction and cron; "Set up" or "Customize with agent". No turn spent until the user commits. | `apps/desktop/src/components/panes/AutomationsPane.tsx` (lines ~581-597), `AutomationExamplePreviewDialog.tsx`, `automationExamples` | `src/main.ts` Automations node; also fits `BUILTIN_PRESETS` (~1522) and task prompts in `src/studios.ts` (~314) | Partial: presets and prompt list exist, no preview dialog | M | S |
| 2 | **Control-center home:** cards per project showing last activity, live-run dot, missing-folder warning, a mini last-messages pane and an inline composer that does not leave the home. | `docs/plans/2026-05-02-workspace-control-center-spec.md` | `src/main.ts` (board list/switcher), `src/attention.ts` (rank), `src/mapview.ts` | No: switcher yes, gallery home no | H | M |
| 3 | **Operations drawer: Inbox / Running tabs**, polled running-session list with state label + last error, plus collapsed toast stack that expands on hover. | `components/layout/OperationsDrawer.tsx`, `NotificationToastStack.tsx`, `NotificationInbox.tsx` | `src/chirp.ts`, `src/liveness.ts`, `src/attention.ts`, `src/orchestrator.ts` worker states | Partial: attention sort + chirp, no persistent inbox history | M | M |
| 4 | **Structured onboarding intake** for a new project: problem, desired outcome, success criteria, in/out of scope, existing systems each marked confirmed/assumed/unknown, research confidence, and a per-automation review policy `auto / notify / approval_required`. | `shared/onboarding-contract.ts` | `src/taskrecord.ts`, `src/mission.ts` contract, `src/approval.ts` (map review policy onto existing approval tiers), TRANSCRIBER output | Partial: TRANSCRIBER decomposes tasks; no confirmed/assumed/unknown fields, no per-automation policy | M | S |
| 5 | **Sidebar information architecture:** "Need review" entry, a "Scheduled" section only when non-empty, running dot on each session row, project sections with counts. | `docs/sidebar-wireframe.txt` | `src/main.ts` console switcher, `src/attention.ts` | Partial: needs-first ordering done (Orca idea) | L-M | S |
| 6 | **Memory rules:** every durable item lives in exactly one tree; durable memory separated from session-continuity state; a quality gate before writing interaction memory; hybrid (keyword + embedding) retrieval. | `docs/plans/2026-05-20-memory-redesign-prd.md`, `runtime/api-server/src/interaction-memory-quality.ts`, `memory-hybrid-retrieval.ts`, `memory-governance.ts` | `src/memory.ts`, `src/recall.ts`, `src/memoryio.ts`, `src/learning.ts` | Partial: second-brain provenance exists; verify one-owner rule and write-quality gate | M | M |
| 7 | **Declarative template spec** (`defineTemplate({...})`: objects, dashboards, onboarding prompt, completion rule) so a new node/studio type is data, not hand-wired code. | `docs/plugin-sdk.md` | `src/studios.ts`, `src/nodes.ts`, `src/types.ts` | No: node kinds are coded by hand | L-M | L |
| 8 | **Recipe/combos bundle** (prompt + skills + MCP + integrations as one install). Skills must stay user-approved, so only as a proposal bundle. | README "HolaHub", "Combos" | `~/.claude/skill-proposals/` workflow, `AGENTS.md` | No; conflicts with the user-only skill approval rule unless gated | L | L |

Not worth borrowing: billing/credits, Composio cloud integrations, IM channels (Feishu/DingTalk/WeChat), image/video generation, enterprise SSO. Already have: apps/preview beside agents, real browser nodes, multi-agent harness.

## 5. Code-port note

**No code port.** Modified-Apache restrictions on embedding and distribution make even small snippets risky for a shipped installer. Ideas only. If the user ever wants code, ask Holaboss for written authorization first.

## 6. Plan for approval

| Step | Who | Effort | Needs |
|---|---|---|---|
| A. Idea 1: preview dialog for presets/automation examples | FORGE + SENTINEL | ~1 h | your OK |
| B. Idea 4: intake fields + review policy mapped to `approval.ts` | ATLAS note, FORGE | ~1-2 h | your OK |
| C. Idea 5: "Scheduled" section + running dots | FORGE | ~30 min | your OK |
| D. Idea 2: control-center home | ATLAS design, then FORGE | ~half day | your OK |
| E. Idea 3: Inbox/Running drawer | FORGE + CRITIC | ~half day | your OK |
| F. Record verdict + license note in AGENTS.md / vault `Gideon/Decisions.md` | SCRIBE | 10 min | your OK |

Rollback: additive changes in files under git; revert the commit. No second orchestrator is introduced.
