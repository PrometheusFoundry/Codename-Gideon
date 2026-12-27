# GEA engineering assurance: verified findings (2026-12-27, roadmap 2D)

Checked on `origin/main` at 43c7b10, in a clean worktree. Status words follow `AGENTS.md`.

## What was run
| Check | Result |
|---|---|
| 85 unit tests: gea, evidence, gap, hooks, integrity, verify, independence, gates, assurance | VERIFIED (all pass) |
| `gea.mjs arch`, `feature-map`, `security` on a clean tree | VERIFIED (PASS) |
| Plant a secret-like string in `src/` | VERIFIED: `security` FAILED, exit 1 |
| Plant an import cycle | VERIFIED: `arch` FAILED, exit 1 |
| Edit a stored evidence record | VERIFIED: `report --verify` says TAMPERED, exit 1 |
| `cargo test -p gideon-core` (includes command guard parity) | VERIFIED (all pass) |

So the CLI checks and the evidence chain do block and detect real problems.

## What does not block (open)
1. `requireGea` and `requireIndependent` default to `false` (`src/types.ts:81`). Off means a warning in the summary only.
2. Even when on, they only change the mission verdict label to "unverified" (`src/mission.ts:783-790`). The task still ends and nothing is stopped.
3. The ten completion gates (`src/capabilities/gates.ts`) feed `c.gates`, which is "information only" (`src/mission.ts:788`).
4. The command guard route inside the running app is not tested (`SECURITY.md`, command guard section). The Rust parity tests pass; the live hook path is NOT RUN.
5. Independent model review: the family rule is unit tested. A real mission with two model families is NOT RUN.
6. `native` check (real gideon.exe) is NOT RUN here; it needs a built exe and a Windows desktop session.

## Needs the user's decision (security boundary)
Turning 1 to 3 into real blocks changes how missions end. Not done here.

## Update: user approved enforcement (2026-12-27)
- `requireGea` and `requireIndependent` now default to `true` (`src/types.ts`). Saved user settings keep their own value.
- A finished code change that these rules call unverified is now held: status `needs-you`, one notice per report (`heldForUser` in `src/evidence.ts`, used in `src/mission.ts`). Before, it closed with a warning.
- Checks: `tests/geagap.test.ts` passes (5). Full suite: 1051 of 1056 pass; the 5 failures are missing `@tauri-apps/api` and similar packages (no `node_modules` in this worktree). `tsc --noEmit` NOT RUN for the same reason. The hold inside the running app is NOT RUN.
