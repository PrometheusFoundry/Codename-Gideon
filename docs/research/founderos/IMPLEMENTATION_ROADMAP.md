# Implementation roadmap

| # | Unit | Complexity | Depends on | Acceptance |
|---|---|---|---|---|
| 1 | Skill contract + registry (`skillcontract.ts`) | Low | none | Tests pass; legacy skill still valid; cycles and unsafe permissions flagged |
| 2 | Wire lint into `npm run check` and Agents page badges | Low | 1 | `check` lists problems for real skills; UI shows draft/enabled |
| 3 | Agent lifecycle ledger | Medium | none | Rows hash-chained; verify command detects tampering |
| 4 | Workflow runner (spec, resume, approvals) | High | 1, 3 | Interrupted run resumes at the failed step; approval step blocks |
| 5 | Execution timeline | Medium | 3, 4 | Page lists a mission end to end from files only |
| 6 | Skill drafts from repeated traces | Medium | 1 | Proposal appears after 3 matching traces; never auto-enabled |
| 7 | Context packages v2 (vault docs) | Medium | none | Measured hit rate on a fixed query set before and after |
| 8 | Valid-time on memory facts | Low | none | Supersession carries a date range |

Each unit: own branch, one draft PR, `npm run gate`, the maintainer merges. Units 3 and 4 touch the Rust core and need a Windows build, so they need the `%APPDATA%\com.paddock.app` backup first.
