# Parent-child tasks and file claims: design note (no code yet)

Status: PROPOSED. Written 2026-12-26. Needs the maintainer's OK before any code.

## What exists today
- Every run row and the mission row carry `task` (`taskKey(c)` in `src/mission.ts`). So a sub-agent run already points to the task that started it. That is the only parent link.
- Nothing links one task to an earlier task (a fix round, "Continue from handoff", a retry).
- Nothing records which files a sub-agent may touch. Briefs have a `Files:` and an `Ownership:` field in text, but no code reads them.
- The Agile board has a free-text `owner` (`src/agile.ts`); it is not about files.

## Proposal (small, warning only)
1. **`parent` key** on the mission outcome row: the `taskKey` of the task this one continues. Set when a task is sent as a continuation. Lets the scoreboard count a fix round as rework of one task, not as two tasks.
2. **`claims` key** on the dispatch row: the paths named in the brief's `Files:` line. When a second running sub-agent claims a path that a running one already claims, GIDEON gets a warning row. Nothing is blocked.

## Cost and risk
- Both keys go in the outcomes log, which has a Rust validator (`src-tauri/gideon-core/src/outcomes.rs`) and a TS twin (`src/outcomes.ts`). Both change together and the parity fixture is regenerated (`npm run parity:gen:task`). Same path as Phase 2.
- The old log still reads: new keys are optional.
- No change to agent contracts, model lines or permissions.

## Open questions for the maintainer
- Is a warning enough, or should an overlapping claim hold the second sub-agent back?
- Should "Continue from handoff" always set `parent`, or only a fix round?
