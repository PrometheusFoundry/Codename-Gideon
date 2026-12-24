# T3 Code plan for Gideon

Status: PROPOSED, awaiting maintainer approval. See `assessment.md` for the reasons. Knowledge and skills work is in a separate thread (FounderOS) and is not linked here until it lands.

Rules for every unit: one draft PR on its own branch from main; the maintainer merges; `npm run gate` passes before each push; no new dependency; pure modules stay free of DOM and Tauri; a saved-format change ships a migration (invariant 2); back up `%APPDATA%\com.paddock.app` before any build or install; one build at a time.

## Order

| Unit | Content | Needs |
|---|---|---|
| T1 Run log and receipts | Append-only log of commands and events for a task run, SHA-256 chain, receipt per command id, state rebuilt by replay, recovery rule for interrupted effects | Decision on language (below) |
| T2 Checkpoints | Hidden Git refs under `refs/gideon/checkpoints/`, four kinds, capture, list, diff, restore, tied to a floor and to T1 events | T1 |
| T3 Permission tiers | Pure scope module (read, controlled write, full), narrowing only, cmdguard reports against the tier, approval of project-supplied commands by exact text | none; can run in parallel with T1 |
| T4 Provider adapter contract | Pure TS contract with declared capabilities, wrappers for the existing router and Claude paths, shared conformance test | T1 for events |
| T5 Observability feed | UI reads the run log; no new transport | T1, later |
| T6 Remote execution | Design note only | later |

T1 and T3 touch different files and can run at once. T2 and T4 wait for T1. T5 and T6 are not planned for implementation now.

## Unit detail

### T1 Run log and receipts
- Existing: outcomes log (Rust, SHA-256 chain), `taskstate.ts`, `taskrecord.ts`.
- New: `run-log` row shape (`seq`, `at`, `kind` command or event, `taskId`, `type`, `payload`, `prev`, `hash`); receipts keyed by command id; a pure `replay(rows)` that returns task state; a recovery function that marks effects that started and never finished as `needs-review`.
- Acceptance:
  - A retried command returns the stored receipt and adds no row.
  - A hand-edited or removed row is detected by the chain check.
  - Replay of the log equals the live state in a fixture run.
  - An effect interrupted mid-run is never rerun automatically if it is flagged destructive.
  - Existing outcomes and evidence files are unchanged.
- Risk: duplicating the outcomes log. Mitigation: reuse its row builder and rotation in Rust, or write the pure shape in TS with a parity fixture.

### T2 Checkpoints
- Existing: floors (git worktrees) in `src/main.ts`.
- New: capture with Git plumbing so the user's branch gets no commit; untracked files included; `.gea/` and ignored paths excluded; restore refuses on a dirty target unless approved; restore also refuses if the provider session cannot roll back.
- Acceptance: capture, change, restore returns the same tree hash; user branch history is identical before and after; two runs cannot restore into one floor at once; a restore of an approved checkpoint is logged in T1.
- Risk: large repos. Mitigation: a size cap and a clear failure, never a silent partial snapshot.

### T3 Permission tiers
- Existing: `approval.ts` (merge), `cmdguard.ts` (warn-only), `SECURITY.md` tiers.
- Also the Rust copy of cmdguard (`gideon-core/src/cmdguard.rs`) and its parity fixture; both must report the same findings.
- New: `scope.ts` with `tierOf(task)`, `allows(tier, action)`, and `narrow(parent, child)`. A child never gets more than its parent. cmdguard findings carry the tier. Project-supplied commands are run only when the approved text matches exactly.
- Acceptance: a sub-agent at read tier cannot be handed a write action; narrowing never widens; an unapproved or edited command text is refused; cmdguard still never throws.
- Risk: behaviour change. Mitigation: warn and record first; blocking is a later change that needs the maintainer's approval.

### T4 Provider adapter contract
- Existing: `router.ts` paths, `codesession.ts`.
- New: `provider.ts` contract and capability flags (streaming, terminal, checkpoints, tools); wrappers that keep current behaviour; one conformance test run against every wrapper with fake transports.
- Acceptance: the router picks by capability, not by provider name; a provider that lacks a capability degrades without an error; free models still get no tools (invariant 5); no silent fallback (invariant 6).

## Open questions for the maintainer
1. Should the run log append in Rust (`gideon-core`, like outcomes) or start as pure TS and move later? Recommendation: Rust append, pure TS types and replay, parity fixtures.
2. Start T1 and T3 together as two draft PRs?
3. May cmdguard stay warn-only for now, with blocking proposed separately?
