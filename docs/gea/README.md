# Gideon Engineering Assurance (GEA)

Trust through evidence. GEA is how Gideon checks that a coding agent's work is correct before GIDEON accepts it. It is part of Gideon, not a plugin and not a second orchestrator.

- GIDEON stays the only orchestrator (`docs/invariants.md` rule 3). It plans, delegates and decides accept, reject or send back.
- Agents do the work. They never mark their own work verified (`AGENTS.md` rules for every agent).
- GEA supplies the standard verification command, the evidence record, the rules and the reports. It reports what ran. It does not decide.
- the maintainer keeps approval for pushes, merges, installs, deletes, data-format changes and releases (`docs/invariants.md` rule 9).

Status (2026-12-23): built: verification CLI and evidence, feature map and the gideon-verify skill, runtime harness, architecture rules, gardener, playbooks with a handoff validator, and the HTML dashboard. Orchestration: `missionVerdict` reads the newest GEA record (see below). One propose-only hook is wired (a failed `npm run gate`); the rest are opt-in, see `docs/gea/hooks.md`. The plan table below keeps the original phase letters; the order they shipped in differs. Status words are the ones in `AGENTS.md`.

## Phase 0 assessment (2026-12-23, on main at 1e926fc)

### What already exists
| Need | What Gideon has | Where |
|---|---|---|
| Orchestrator and 17 agents | GIDEON plus the roster; the in-app roster is `ROSTER` | `AGENTS.md`, `docs/master-orchestration-v2.md`, `src/mission.ts`, `src/orchestrator.ts` |
| Task states | 17 canonical states, legal transitions, dashboard phases, mappings from the older enums | `src/taskstate.ts` |
| Done needs evidence | `completionVerdict`: verified, unverified or failed from tester and reviewer reports; numbered acceptance criteria | `src/evidence.ts`, `tests/evidence.test.ts` |
| Merge approval | `mergeDecision` sends sensitive paths and low confidence to a human | `src/approval.ts` |
| Pipeline | spec, build, review, fix, approve, merge, human | `src/pipeline.ts` |
| Command and path guards | forbidden commands, protected roots | `src/cmdguard.ts`, `src/guard.ts` |
| Local gate | type-check, tests, vite build, Rust tests | `scripts/gate.mjs` (`npm run gate`) |
| Targeted tests | maps changed files to tests | `scripts/impacted-tests.mjs` |
| Repo and vault checks | secrets, JSON, nested repos, wikilinks | `scripts/check.mjs` |
| Latency baseline | LLM latency regression | `scripts/perf.mjs` |
| Rules for changes | invariants, review rules, security model | `docs/invariants.md`, `REVIEW.md`, `SECURITY.md`, `TESTING.md` |
| Learning loop | outcomes, patterns, learning | `src/outcomes.ts`, `src/patterns.ts`, `src/learning.ts`, EVOLVE agent |
| Knowledge and handoff | vault notes, `HANDOFF.md`, session handoff skill | `AGENTS.md`, `HANDOFF.md` |
| UI | 10-item navigation list driving sidebar, palette and keys | `src/nav.ts`, `src/main.ts` |

### Gaps
1. The gate answers pass or fail once. It leaves no record: no evidence file, no changed-file list, no counts, no skipped checks.
2. No profiles (quick, standard, deep, release). Quick work runs the whole gate.
3. oxlint was added to the gate while this work was under way (#68). There are no architecture rules yet (dependency boundaries, import limits).
4. No runtime check of the real app, and no performance baseline for the app itself (only for LLM latency).
5. No feature map. Agents find features by searching.
6. Skills exist (`~/.claude/skills`, `AGENTS.md` triggers), but there are no Gideon-specific engineering playbooks in the repo, and no standard handoff format that carries verification evidence.
7. No gardener: nothing reports dead code, duplicates or recurring mistakes.
8. `completionVerdict` reads free-text tester and reviewer replies. It does not read a machine record of a real run.
9. No event inputs (CI failure, PR, scheduled gardening) to the orchestrator.

### Reuse and conflicts
- Reuse `taskstate.ts` and `evidence.ts`. Do not add a second state machine. The nine GEA states in the spec map onto existing ones (table below).
- Reuse `gate.mjs`, `check.mjs`, `impacted-tests.mjs`, `perf.mjs` as the engines behind the CLI. GEA wraps them and adds the record.
- Conflict to watch: `AGENTS.md` says its agent names are documentation and not enforced. GEA enforcement therefore goes into code and tests, not into prompts.
- Conflict to watch: free models never write files (invariant 5). GEA never routes a verification step through a free model.
- Constraint: GitHub Actions is off, so every rule must run locally through `npm run gate`.
- Constraint: the repo is public. Evidence files stay local (`.gea/` is ignored). Docs carry no session links.

### State mapping (no new state machine)
| GEA state | Existing `TaskState` |
|---|---|
| PLANNED | `planning`, `queued` |
| IN_PROGRESS | `running` |
| AWAITING_VERIFICATION | `verifying` |
| VERIFICATION_FAILED, CORRECTION_REQUIRED | `running` (a new round) with the failure attached; `failed` after the retry limit |
| VERIFIED | `verifying` with a `VERIFIED` evidence record |
| AWAITING_APPROVAL | `awaiting_approval` |
| ACCEPTED | `completed` |
| REJECTED | `failed` or `cancelled` |

## Plan

Each phase is one draft PR on its own branch from main, and leaves the app working. `npm run gate` passes before each push. the maintainer merges.

| Phase | Content | Acceptance |
|---|---|---|
| A. Foundation | `scripts/gea.mjs` CLI, profiles, hash-chained evidence records, this document | Skipped or unrunnable checks never report PASS; a hand-edited record is detected; unit tests pass; gate passes |
| B. Knowledge | Feature map (`skills/engineering/verification/feature-map/` plus a validator in the gate), engineering playbooks in `docs/gea/playbooks/`, standard agent handoff format | The validator fails on a missing file reference or an undocumented module; the ambiguous-bug scenario resolves through the map |
| C. Enforcement | Architecture rules as tests: pure modules stay free of DOM and Tauri, dependency boundaries, no circular imports, a `lint` check that replaces NOT_RUN | A prohibited import fails the gate; recurring mistakes get a rule |
| D. Gardening | `gideon-verify garden`: dead exports, duplicate code, circular imports, unused dependencies, stale doc references; a report with severity; paved-path list | A report is produced from real data; a recurring pattern yields a proposed rule |
| E. Orchestration | Wire GEA records into `evidence.ts` and the pipeline: `completionVerdict` reads the record; bounded correction loop; GIDEON accepts only on VERIFIED | A failing run goes back to the agent with locations; after the retry limit it escalates to the maintainer; no agent can mark itself accepted |
| F. Interface and events | Engineering Assurance page in the existing UI from real `.gea/` data; local event hooks (CI failure, PR, scheduled gardening) that create tasks and need approval to run | Page shows real records only; an event cannot run code or deploy without approval |

Out of scope unless the maintainer asks: Slack, Datadog, Sentry, PlanetScale, building or installing the app, any StageBay, CablePath or client work.

## Phase A: the verification CLI

One entry point for every agent:

```powershell
node scripts/gea.mjs verify --profile quick --task <task-id>
```

Add the npm shortcut `npm run gea -- verify --profile quick`.

### Commands
| Command | Runs |
|---|---|
| `verify [--profile P] [--task ID] [--json]` | every check in the profile, writes one evidence record |
| `typecheck`, `test`, `build`, `security`, `regression`, `rust-test`, `performance`, `audit`, `lint`, `runtime` | one check, writes a record |
| `report [ID]`, `report --last`, `report --list` | shows a record (re-checks its hash first) or lists records |
| `report --verify` | re-checks every record and the chain between them |
| `checks` | lists each check, its profile membership and whether it is implemented |

Exit codes: 0 VERIFIED, 1 FAILED, 2 usage error, 3 INCOMPLETE, 4 AWAITING_APPROVAL.

### Profiles
| Profile | Required | Optional (shown, never block unless they fail) |
|---|---|---|
| quick | typecheck, lint, arch, test (only the tests the changed files impact) | none |
| standard | typecheck, lint, arch, regression (all tests), build, rust-test, security | none |
| deep | standard | performance, runtime |
| release | standard plus audit | performance, runtime; verdict stops at AWAITING_APPROVAL |

### Statuses
`PASS`, `FAIL`, `NOT_RUN` (could not start: missing tool or no implementation), `BLOCKED` (started but the environment stopped it, for example no network), `NOT_APPLICABLE` (a rule says no test is affected, for example a docs-only change).

Only `PASS` counts as passed. Verdict rules: any FAIL gives FAILED. A required check that is NOT_RUN or BLOCKED gives INCOMPLETE. A run where nothing passed gives INCOMPLETE. Otherwise VERIFIED (or AWAITING_APPROVAL for release).

### Evidence record
Stored as `.gea/evidence/<id>.json`, not committed. Fields: `schema`, `id`, `task`, `profile`, `startedAt`, `finishedAt`, `git` (head, branch, dirty, changed files), `env`, `toolHash` (hash of the verifier scripts), `checks` (status, command, exit code, seconds, test counts, failing files, tsc errors with file and line, last 40 lines of output with keys masked), `counts`, `verdict`, `reasons`, `limitations`, `prev`, `hash`.

### Protecting the evidence
- `hash` covers the whole record, and `prev` links to the record before it. `report --verify` finds an edited record, a removed record or a verdict that does not follow from the checks.
- This is tamper-evident, not tamper-proof. An agent with write access to `.gea/` could rewrite the whole chain. Phase E closes this: GIDEON stores the last hash it saw outside the agents' reach and rejects a chain that does not extend it.
- Agents call the CLI. The CLI does not read a result from the agent.

### Known limits (Phase A)
- `lint` runs oxlint (added to the gate in #68): errors fail, the existing warnings stay a backlog. Architecture rules join it in Phase C. `runtime` drives the built web UI (`dist/`) over CDP with a stubbed native layer, so it proves the UI loads, every nav item opens and the page stays inside its budget; it does not cover native commands or the Tauri window, and it reports NOT_RUN without `dist/` or a browser.
- `performance` needs the app's `llm-usage.jsonl`. Inside the Claude Desktop package that path is redirected, so it reports NOT_RUN there.
- `rust-test` runs `gideon-core` only. The full `src-tauri` tests need Windows with the Tauri toolchain.
- `audit` needs network access. Offline it reports BLOCKED.
- Evidence is per machine.

## Architecture rules (phase E)

`gideon-verify arch` (check `arch`, also a step of `npm run gate`) enforces rules from `skills/engineering/verification/architecture-rules.json`:

| Rule | Fails when |
|---|---|
| `no-cycles` | modules of `src/` import each other in a loop (known loops can be listed, with the loop spelled out) |
| `core-no-tauri`, `core-no-dom`, `core-no-ui-import` | a module that a unit test imports (the core) imports `@tauri-apps`, touches `document`, `window` or storage, or imports a UI module |
| `no-ts-ignore`, `no-eval`, `no-secret-logging` | the forbidden pattern appears in `src/`, comments excluded |

Exceptions need a written reason in the rules file and are listed in the output; a stale exception warns. When an agent repeats a mistake, add a rule here rather than a sentence to a prompt: the check is the hard layer, prompts and skills are the soft one. Open exceptions today: `types.ts` (DOM helper), `router.ts` (native calls), `modelout.ts` (false positive).

## Gardener (phase F)

`gideon-verify garden` reads `src/`, `tests/`, `scripts/`, the docs and `package.json`, prints the medium findings and writes everything to `.gea/garden/report.json`. It changes nothing.

| Finding | Severity | Why it matters |
|---|---|---|
| stale doc reference | medium | an agent follows a path that is not there |
| unused dependency | medium | surface area and audit noise |
| duplicate block (8+ lines in two files) | medium | agents copy what they see; one paved path beats two |
| dead export | low | code nobody calls is still code an agent may imitate |
| large module (over 1500 lines) | low | where reading cost and merge conflicts grow |

It also counts recurring patterns (`as any`, empty `catch`, TODO) and proposes a rule when one repeats: add the rule to `architecture-rules.json` with the existing uses listed, so old uses stay and new ones fail. A cleanup is a normal task that goes through GIDEON and the verification profile like any other change.

## Dashboard

`node skills/engineering/verification/gideon-verify.mjs dashboard` writes `.gea/dashboard.html`, one self-contained page: latest verification by check, evidence-chain integrity (every record re-hashed), the last runtime run, the architecture and feature-map status, the gardener report with proposed rules, and history. It shows only data on disk; a section without data says so. Open it in a browser. The in-app **Assurance** page (sidebar, Knowledge group) shows the same evidence per open project, read-only: latest verdict, failing and not-run checks, chain integrity (the CLI's `report --verify` exit code) and age. Its call path from the app is UNVERIFIED until run in the real app; the runtime harness opens the page (empty state), and a one-off harness run with stubbed evidence rendered the table. NOT RUN: the in-app `run_cmd` path. Chains are re-checked only when you press Verify chains, because that runs the project's own script.

## Orchestration: how GIDEON uses the records

`src/mission.ts` loads the newest record in the task's time window for the current commit (`loadGea`, refreshed every 5 s while a task runs) and re-checks the whole chain with `gea.mjs report --verify`; the exit code is the trust. `missionVerdict` then applies `src/geaevidence.ts`:

| Record | Effect on the verdict |
|---|---|
| none, or for another commit or before the task | the old tester and reviewer rule, unchanged |
| trusted `FAILED` | task is `failed`, whatever the agents report |
| trusted `VERIFIED` with a passing `test` or `regression` check | stands in for a missing tester report; a reviewer pass is still required when code changed |
| any record, chain not intact | never upgrades; a would-be `verified` drops to `unverified` |
| `INCOMPLETE`, `AWAITING_APPROVAL`, or no passing tests | no effect |

Setting `requireGea` (default off) goes further for code changes: without a trusted `VERIFIED` record the task stays `unverified` (`geaGap` in `src/evidence.ts`). With the setting off, the same gap is only a warning in the task summary and the outcomes log (`no-gea-backing`). A sub-agent report that opens with VERIFIED but cites no record id also logs a warning (`src/handoffcheck.ts`). A record can fail or support a task. It cannot accept one: acceptance stays with GIDEON and, for sensitive paths and releases, with a person. If the check could not run at all (node or the script missing, call refused) there is no GEA input and the old rule stands. A record is tied to a commit, not to edits made after it ran, so the reviewer pass stays required. Limits: a miss on the first poll falls back to the old rule; the chain is tamper-evident, not tamper-proof (Phase 4: `gea.mjs` saves the chain length and head hash in `~/.gideon/gea-anchors/` after each run and `report --verify` compares, so deleted or rewritten records are caught; whoever can write both places can still change both, and `anchor --reset` needs a terminal); the in-app call path (`run_cmd` with `node`) is UNVERIFIED until run in the real app on Windows.

## Event hooks
Propose-only hooks (CI failure, PR event, scheduled gardening) turn an event into a proposal a person approves or rejects. See `docs/gea/hooks.md`. They are not wired to anything until you wire them.

## Phase 4 additions (2026-12-26)
- **Chain anchor:** see the limits line above. A missing anchor prints `NOT CHECKED against an outside anchor`, never a pass. `GEA_ANCHOR_DIR` moves the folder.
- **Working-tree fingerprint:** each record stores `git.tree` (HEAD plus every uncommitted change and untracked file). `summarizeGea` accepts a `tree` option and then counts a record only for that exact tree. NOT YET WIRED: `src/mission.ts` does not pass `tree` yet; that is a one-line change after the mission-settings work lands.
- **Wired hook:** when `npm run gate` fails, it writes one `ci-failure` proposal (deduplicated per branch and failed step). It runs nothing; a person approves it (`docs/gea/hooks.md`).
- **`native` check** (optional in `deep` and `release`): `gideon-verify native` starts the built `gideon.exe` with a throwaway data folder (APPDATA, USERPROFILE, WebView2 and API keys isolated), opens its DevTools port, walks the nav, and makes one real `run_cmd` call (`node --version`). Windows only; NOT RUN elsewhere. The launch path was written in a Linux container and has NOT been run against a real window; its rules are unit-tested (`tests/geaintegrity.test.ts`). If `run_cmd` refuses the repo folder, the probe reports that as FAILED, which is a real finding.
