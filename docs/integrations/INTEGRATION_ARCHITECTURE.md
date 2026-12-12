# Engineering Intelligence Layer: proposed architecture

Status: APPROVED by the user on 2026-12-11, all three decisions as recommended. Built so far: see [STACKS_HANDOFF](STACKS_HANDOFF.md). Baseline: `369759a` (0.9.61).
Evidence: [gideon-baseline](upstream-notes/gideon-baseline.md), [UPSTREAM_AUDIT](UPSTREAM_AUDIT.md), [UPSTREAM_COMPATIBILITY](UPSTREAM_COMPATIBILITY.md).

## Decision in one paragraph

Gideon absorbs the ideas, not the runtimes. Almost all of the four stacks is instructions for an agent, not code. The executable parts need Bun, bash, Java or Chromium, and several of them write global settings. So the layer is a small set of pure TypeScript modules holding a capability registry, a deterministic selector and a gate evaluator. They plug into the orchestrator, router, evidence and task-record code Gideon already has. No upstream installer, hook bundle, agent file or daemon runs inside Gideon.

## Structure

The master prompt suggests eight core files and four adapter trees. Gideon's convention is flat, pure, unit-tested modules (`budget.ts`, `evidence.ts`, `approval.ts`), so this is the same design in fewer files:

```
src/capabilities/
  registry.ts     types, validation, merge of the four manifests, enable/disable
  select.ts       task facts -> capability ids (no model call)
  gates.ts        ten gates -> PASS | FAIL | BLOCKED | NOT APPLICABLE, with evidence
  mstack.ts  pstack.ts  gstack.ts  astack.ts    one manifest per upstream (the adapter)
src/engineering.ts   the one UI panel
```

Each manifest is data: the upstream URL, pinned commit, licence and its capabilities. Removing or updating one file cannot affect the other three. A test enforces that manifests import nothing from each other.

A capability entry has: `id`, `source`, `upstreamCommit`, `upstreamPath`, `localVersion`, `licence`, `reuse` (concept, adapted or copied), `description`, `requires`, `roles`, `tier`, `permissions`, `gate`, `brief`, `enabled`, `status`. `tier` is a Gideon tier name, never a model name; `router.ts` and the ROSTER stay the only places that resolve models.

## How a task flows

1. The user gives GIDEON a task. GIDEON stays the only orchestrator.
2. `select.ts` reads facts already available: task type, files named or changed, acceptance criteria, risk paths. It returns capability ids and the gates that apply. It makes no model call.
3. The matching briefs are added to the sub-agent brief GIDEON was already going to send. No extra agent starts because a capability was selected.
4. Sub-agents run on their current ROSTER model in their current worktree.
5. `gates.ts` reads the existing evidence and returns a result for each gate. A mandatory FAIL or BLOCKED stops the task reading as verified.
6. The task record stores the results. The existing handoff and Obsidian note show them.

| Risk | Example | Capabilities and gates |
|---|---|---|
| R0 | Docs, comments | No brief. Mandatory gates 3 and 8 |
| R1 | Small fix | Test-first brief. Mandatory gates 3, 4, 7, 8 |
| R2 | Feature, several files | Spec, plan, test-first, review. Mandatory gates 1 to 4 and 6 to 9; gate 5 if a risk path changed |
| R3 | Security, git, budget, permissions, installer, data loss | R2 plus security review. Mandatory gates 1 to 9 |

All ten gates are always evaluated. A gate that is not mandatory at that level returns NOT APPLICABLE with the reason. Gate 10 is mandatory at every level whenever something is merged. The risk-level idea comes from astack. Unknown paths fall to the higher level.

## Capability map

Runtime roles are the ten in `src/mission.ts`; the documented agent that owns the discipline is in brackets. No agent is added.

| Capability | Idea taken from | Runtime role | Existing Gideon code it extends |
|---|---|---|---|
| Brainstorm and spec | mstack | architect (TRANSCRIBER, ATLAS) | `AC-n` parsing in `evidence.ts` |
| Plan format and check | mstack `check-plan.mjs` | architect (ATLAS) | Team planner JSON in `orchestrator.ts` |
| Root-cause diagnosis | mstack, astack | debugger (SHERLOCK) | ROSTER prompt |
| Test-first with red-green evidence | pstack, astack | coder, tester (FORGE, SENTINEL) | `gatherEvidence` |
| Simplicity and blast radius | pstack | coder, reviewer (FORGE, CRITIC) | ROSTER prompt |
| Architecture and product review | gstack | architect (ATLAS) | Pipeline review stage |
| Code review checklists | gstack, mstack | reviewer (CRITIC) | SPEC and QUALITY verdicts |
| Security review checklist | gstack | security (AEGIS) | Role exists; its verdict is not yet evidence |
| UI/UX review (new to Gideon) | gstack | reviewer (CRITIC) | New brief and verdict line |
| Browser QA (new to Gideon) | gstack taxonomy only | tester (SENTINEL) | Browser tools the user already has |
| Destructive-command guard | gstack, astack | None, deterministic | Hook server in `extras.rs` |
| Release review | gstack | docs, tester (RELEASE) | `/ship`, install safety steps |
| Handoff completeness | mstack `check-handoff.mjs` | None, deterministic | `taskrecord.ts`, `mergeHandoff` |

## Gates

| # | Gate | Evidence source | Today |
|---|---|---|---|
| 1 | Requirements approved | `AC-n` lines plus user approval in the Inbox | Parsing exists, approval is new |
| 2 | Plan approved | Plan check plus Inbox approval | New |
| 3 | Isolated branch or worktree | `git rev-parse`, branch is not main | Worktrees exist, check is new |
| 4 | Tests | Tester verdict | Exists |
| 5 | Security | Security role verdict plus `npm run check` | Verdict parsing is new |
| 6 | Independent review | Reviewer verdict, from a role that did not write the code | Exists |
| 7 | Regression | Full test run recorded after the last edit | New |
| 8 | Evidence | `completionVerdict`, `missionVerdict` | Exists |
| 9 | PR readiness | Every mandatory gate 1 to 8 is PASS, plus a clean tree | New |
| 10 | Merge authorised by the user | An explicit user click | **Conflicts with today's default**, see decision 2 |

Approval of gates 1 and 2 applies at R2 and above, so small fixes never wait for a click.

## Destructive-command guard

Gideon already registers a `PreToolUse` status hook for every Claude console. It posts to Gideon's own local server, which replies with an empty 204 (`extras.rs`, `serve`). The guard is a second, separate `PreToolUse` entry that matches shell tools only, so the status hook stays as it is. It uses Claude Code's HTTP hook type with `onFailure: "block"`, and the same local server answers with a deny decision when a rule matches. The decision is made in Rust with no trip to the UI. That adds no process, bundle or Bun, unlike gstack and astack, which start a script on each call.

Checked in the [hooks documentation](https://code.claude.com/docs/en/hooks): the deny format, HTTP hooks, and that settings hooks also fire for sub-agents. Without `onFailure: "block"` a failed or slow call lets the command through; that field needs Claude Code 2.1.295 or later, so the guard must check the version and show as unavailable below it (this machine has 2.1.334). The "ask" decision is UNVERIFIED.

The rules start from `src/cmdguard.ts`, which `main` gained on 2026-12-11 and which only warns. The guard blocks four of its cases: recursive delete of a protected or root path, force push, `git reset --hard` and `git clean -f`. The rest stay warnings, because agents have valid uses for them. It is active only with the engineering setting on.

Limits: it covers Claude consoles only, and it stops mistakes, not a hostile agent.

## Handoffs, Obsidian and GitHub

`TaskRecord` already feeds `CURRENT.md`, the repo handoff and the vault note. It gains only the missing fields: branch, gate results, failed checks, decisions, model usage, remaining budget and session time left. The Rust twin and parity fixtures change in the same commit. The proposed vault layout is not created: `Gideon/Projects/<board>/Tasks` already holds this, and specs, plans and reviews go beside it. Upstream versions live in the manifests; `npm run check` compares them with the licence record. An update check is a manual `git ls-remote`, and nothing is adopted automatically.

## Token cost rules

- Selection, gates, guard and handoff checks use no model.
- A brief is at most 1,200 characters, and at most three are added to one dispatch. A test enforces both.
- Nothing is added to the always-loaded orchestrator prompt except one line naming the layer.
- A second-model review runs only at R3, once, on an available free model first.

## User interface

One panel, "Engineering", opened from the add menu and the command palette. Three tabs: Pipeline (current task, gates, evidence, agent and model), Capabilities (toggle, source, role, tier) and Upstream (commit, licence, reuse type, manual update check). It uses the existing CSS variables. The app's accent is coral with teal and amber status colours; the navy and ice in the master prompt are not in `styles.css`, so the panel follows the app.

## Left out, with the alternative

| Left out | Why | Instead |
|---|---|---|
| gstack `browse` daemon | Adds Bun, Playwright and Chromium; Windows build UNVERIFIED | Checklist plus existing browser tools |
| astack hook bundle | 1.1 MB opaque script on each tool call | Native guard |
| TLA+ proof gate | Needs Java and a download; upstream models prove astack, not Gideon | Exhaustive transition tests; reconsider for `taskrecord` and budget |
| poteto-mode, pstack agents | Second orchestrator, Opus sub-agents | Principles in short briefs |
| mstack vendor fan-out and setup | Paid accounts, global installs | Gideon router |
| All upstream telemetry, auto-update, auto-merge | Breaks project rules | Nothing |

## Decisions (approved 2026-12-11)

1. **Approach.** Approve native reimplementation with one manifest per upstream, as above. Recommended.
2. **Merging.** Pipeline `autoMerge` defaulted to on when this was written; it is now off for new pipelines. Gate 10 needs it off by default. Recommended: turn it off; it stays a per-pipeline choice. This changes existing behaviour, and switching the layer off does not undo it.
3. **Roster.** The app runs ten roles; the seventeen agents are documented in `AGENTS.md`. Recommended: keep both and map them, as in the table, rather than adding seven runtime agents. A test checks that every role a capability names exists in the ROSTER.
