# Repository intelligence programme: final integration report

Date: 2027-01-02. Covers the 15 monitored repositories. One registry: `docs/research/registry.json`. One weekly job: `npm run research:update`. Clones are reference material in `external/research/<group>/` (ignored by git, never pushed upstream, never run).

The ChiefGyk3D rows below state what is on the main branch as of this report, taken from `docs/integrations/chiefgyk3d-suite-assessment.md` and the merged work it led to. The ChiefGyk3D research thread owns that collection and may refine its rows.

## The 15 repositories

| # | Repository | Group | Licence | Outcome in Gideon |
|---|---|---|---|---|
| 1 | git-your-ship-together | ChiefGyk3D | Apache-2.0 | Rules adopted (least-privilege and pinned actions in `rust.yml`); reusable workflows not called |
| 2 | Strategic-Herding-of-IT-Tasks | ChiefGyk3D | Apache-2.0 | Reference; output validation rules noted |
| 3 | HITMAN | ChiefGyk3D | not re-read | Monitored; assessment owned by the ChiefGyk3D thread |
| 4 | FAFO | ChiefGyk3D | Apache-2.0 | Reference; per-source timeout idea; Health tab (failure classes, attention) merged |
| 5 | Clouds-Against-Humanity | ChiefGyk3D | Apache-2.0 | Rejected on scope; still monitored |
| 6 | Reach-Around | ChiefGyk3D | Apache-2.0 | Rejected on scope; still monitored |
| 7 | department-of-internal-arguments | ChiefGyk3D | Apache-2.0 | Role map; bounded internal review module (`src/internalreview.ts`) |
| 8 | security-audit-skill | ChiefGyk3D | not re-read | Vendored as the repo skill `security-audit` |
| 9 | AI-security-crash-course | ChiefGyk3D | GPL-3.0 | Link only; knowledge pack and skill written from scratch (`AI_SECURITY_KNOWLEDGE_PACK.md`) |
| 10 | git-bouncer | ylove | Apache-2.0 | **Built**: repository trust gateway (`src/repotrust.ts`, `npm run repotrust`) |
| 11 | expo-advanced-protection | ylove | MIT | Reference for a future mobile companion; nothing added to the desktop app |
| 12 | lawglass | ylove | Apache-2.0 | **Built**: evidence and claims checker (`src/claims.ts`) |
| 13 | agent-roundtable | ylove | Apache-2.0 | Review room: challenge step already built; orchestrator, workers and debate modes rejected |
| 14 | agent-im | ylove | Apache-2.0 | **Built**: model evaluation lab (`src/modeleval.ts`); chat window and outside router rejected |
| 15 | agent-union | ylove | Apache-2.0 | **Built**: agent governance (`src/governance.ts`) |

Rows 3 and 8 carry "not re-read" because their licences were not re-read in this change; fill them from the next weekly run.

## What changed in Gideon (this change)
Pure modules with tests, not wired into missions (same "shadow first" approach as GIC):
- `src/repotrust.ts` + `scripts/repotrust.mjs`: read is not execute; fail-closed verdict; approval bound to one commit.
- `src/governance.ts`: limits, action checks above the contract ceiling, work order check, structured blocker, resume record.
- `src/claims.ts`: verified quotes with line numbers, claim classes, confidence, conflicts, freshness.
- `src/modeleval.ts`: ten synthetic cases, deterministic graders, run planning, summaries, advice for DISPATCH, benchmark versus real results.
- `docs/research/registry.json`, `scripts/research-registry.mjs`: all 15 repositories, one weekly job, safe fetch and fast-forward only.

Preserved: one orchestrator (GIDEON), the 17 agents, one task at a time, the Claude Agent SDK and local model integrations, Obsidian and Graphify, centralized model routing, offline use.

## Not done, and why
- Nothing is wired into missions, the UI or the outcomes log yet: each wiring step changes how missions run and needs the maintainer's go (`docs/research/ylove/INTEGRATION_ROADMAP.md`). No UI was added; the Agents, Tasks, Models, Knowledge, Activity and Workflows pages are where these will show, using the existing palette and no new navigation.
- The evaluation lab has not been run against any real model.
- The weekly job was exercised on the six ylove clones (dry run: all up to date). The nine ChiefGyk3D clones are not present in this checkout.
- Advisory lookups and a container sandbox for the trust gateway need outside services or a runtime and were left out.

## How to check
`npm test` (new files: `repotrust`, `governance`, `claims`, `modeleval`, `research-registry`), `npm run gate`, `npm run secscan`, `npm run research:check`.
