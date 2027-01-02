# Recovery drills (audit D6)

Status: traced in code, pure logic exercised by `tests/recovery.test.ts` (17 tests, run by `npm test`). The live behaviour (real console kill, real Claude cap, real local model server stop) is NOT RUN; no drill touched app data or processes.

## What is persisted (all scenarios)
- `boards.json` in app data: `save_state` writes a `.tmp`, copies the old file to `.bak`, renames, and keeps one copy a day (last 14) in `~/.paddock` (src-tauri/src/lib.rs:262-280). The UI debounces saves by 400 ms (src/main.ts:118-120) and saves once more on close (main.ts:2289). If boards.json is unreadable the app refuses to overwrite it (main.ts:116, 3680).
- Mission data (`d.current`, `d.history`, sub-agent cards, `sessionAt`, `clock`, `capped`) lives inside boards.json nodes. Per-mission `orchestrator.md` and run logs are under app data `missions/<id>` (src/mission.ts:457).
- Outcomes log: `<repo>/.paddock/gideon-outcomes.jsonl`, rotated, appender never throws (src/outcomes.ts:73-90).
- `HANDOFF.md` in the repo root is written by GIDEON itself when prompted (mission.ts:482); nothing in Gideon writes it for the model.

## 1. Model provider down
- Trigger: Claude capped or logged out; NVIDIA 5xx or 429; local model server not listening on 11434.
- Behaviour today:
  - Claude console: `claudeDown` reads the last 14 screen lines (src/router.ts:121-124). The mission tick calls `failover` then `relaunch` (mission.ts:398-399); studios do the same for headless runs (studios.ts:25-26). Free mode is in memory only, with a Claude probe at 5, 10, 20, then every 30 minutes (router.ts:140-160). Failover is skipped when Settings `failover` is off.
  - Chat: `askChat` tries Opus, then local, then NVIDIA, and reports which failed (router.ts:97-110). Free mode drops Opus (`chatOrder`, router.ts:90-96).
  - Tiers: `askTier` retries once on the free fallback for transient, rate-limit and unknown errors. Auth and bad-model errors never fall back, and a paid fallback is refused (router.ts:68-87).
- Evidence: tests `D6.1 claudeDown...`, `chatOrder`, `askChat falls through...`, `askChat throws one joined error...`, `NVIDIA 5xx and local model server down...`, `askTier...`.
- User recovery: the chat tells the user which models failed. For a Claude cap, wait for the automatic return or press "Back to Claude" (main.ts:2915). For a login problem, run `claude /login` in a normal terminal, then restart the console. For local model server, start the local model server. For NVIDIA 401, check `GIDEON_NVIDIA_API_KEY` in the Windows user environment and restart Gideon.
- Gaps:
  - G1: nothing probes local model server or NVIDIA before a task, so a dead local model costs a full 900 s timeout (router.ts:30) before the next model is tried. Fix: `ollamaHas` already exists (router.ts:21); call it first in `askChat` and skip a model that fails a 5 s check.
  - G1b: with `freeOnly` and both free providers down, the error is a joined string and no mission state records it. Fix: surface a bell notification naming the missing provider.

## 2. Gideon process killed mid-task
- Trigger: task manager kill, crash, power loss, reboot.
- Behaviour today: on next start, `interruptedByRestart` resets a running chat mission to "ready" and posts "A restart stopped GIDEON during: <task>" with Continue (mission.ts:241-246). `endStaleSubs` closes running sub-agents with the result "Stopped: Gideon restarted..." (liveness.ts:60, main.ts:3688). The `orphanCheck` grace of 90 s marks a console with no hooked Claude as stale (liveness.ts:6-10, mission.ts:378). Workers saved without a start time get a fresh clock instead of an instant kill (main.ts:2272). A second launch focuses the running window (lib.rs:304).
- Evidence: tests `D6.2 restart: a saved running...`, `...sub-agents are closed...`, `...orphaned console...`, `...worker saved before the cap...`.
- User recovery: open Gideon, read the chat notice, press "Continue from handoff". GIDEON reads HANDOFF.md, git status and log (mission.ts:202). If boards.json is damaged, restore `boards.bak` beside it or the newest `~/.paddock/boards-<day>.json` (an Install-safety step, see CLAUDE.md).
- Gaps:
  - G2: `interruptedByRestart` only covers chat missions. A non-chat mission saved as "running" relies on the 90 s orphan check. Fix: reuse the same reset at load for any active status.
  - G2b: `endStaleSubs` marks killed sub-agents "done", which the cards show as success. Fix: set status "failed" (or add "interrupted") and keep the same text.
  - G2c: up to 400 ms of state is lost on a hard kill, and a kill during the `.bak` copy leaves the old boards.json (safe). Accepted.
  - G2d: HANDOFF.md is only as fresh as the last prompt, so a kill at hour 1 leaves a stale or missing handoff. Fix: have the mission tick write a short `.paddock/gideon-checkpoint.md` (task, subs and their status, `git status` summary) every 10 minutes.

## 3. The 4-hour session limit
- Trigger: wall clock reaches 4 hours from `sessionAt`.
- Behaviour today: `clockStep` asks for an assessment at 3 h, a HANDOFF.md at 3 h 15, tells the user if the console was never quiet at 3 h 30, and stops at 3 h 45 whatever the console is doing (sessionclock.ts:6-14). `capSession` presses ESC, marks the mission capped and stopped, notifies the user, writes a run log and kills the console 1.5 s later (mission.ts:488-497). Workers and pipeline runs over the limit are failed and killed (main.ts:2273-2279, pipeline.ts:165, orchestrator.ts:329) and told "its work is unverified". The clock waits for a trust prompt and for a session nobody has used (mission.ts:~380, liveness.ts:20-24). Old saved missions migrate to capped (`migrateClock`).
- Evidence: tests `D6.3 clock...`, `legacy stopped session migrates...`, `a capped mission offers Continue only`, `D6.2 a worker saved before the cap...`.
- User recovery: the project page says "GIDEON stopped at the 4-hour limit" with Continue; confirming "New session" restarts from HANDOFF.md (mission.ts:250, 323).
- Gaps:
  - G3: the handoff depends on the model obeying one prompt at 3 h 15. If it is missed, the user must ask for it. Fix: on `handoff-missed` or at `capSession`, Gideon writes the same checkpoint file as G2d so the new session always has something.
  - G3b: the stop kills the console 1.5 s after ESC, so a half-written HANDOFF.md can be cut off. Fix: at step 4, wait for the file's mtime to be newer than step 2 (cap at 20 s) before the kill.

## 4. Verification fails
- Trigger: tester reports fail, or reviewer reports SPEC or QUALITY fail.
- Behaviour today: `completionVerdict` returns "failed" if tests or review fail, "unverified" without both a tester pass and (when code changed) a reviewer SPEC pass (evidence.ts:33-37). The mission summary gets the prefix "failed:" and the report says "GIDEON finished (failed)" (mission.ts:597-601). A rerun after a fix replaces the earlier verdict (latest tester, latest reviewer).
- Evidence: tests `D6.4 tester fail or reviewer SPEC fail...`, `a fix then a passing rerun...`, `no tester evidence is unverified...`, `a failed task is terminal in the state model...`.
- User recovery: read the report in the chat, then tell GIDEON to continue (it still has the sub-agent results), or discard the work in git. The failed run is kept in `d.history` with its outcome text.
- Gaps:
  - G4: a failed verdict still sets `c.status = "done"` (or "ready" for chat), so `fromMissionStatus` maps it to `completed` (taskstate.ts, mission.ts:599). Boards and the Agile page can show a failed task as complete. Fix: add a mission outcome field (`verdict`) and map done plus failed to the `failed` task state.
  - G4b: no automatic retry or debugger dispatch on failure; the user must ask. Fix: one bounded retry (max 1) that starts the `debugger` sub-agent, then fails for good.
  - G5: the tester regex ignores a bare "fail" line when the next line starts with a digit (`(?!\s*\d)` also matches the newline; evidence.ts:17). The result is "unverified", the safe direction, but it is not labelled failed. Fix: use `[ \t]*\d` in place of `\s*\d`. Pinned by the test `D6.4 gap G5`, which will need flipping when fixed.
  - G5b: a free model's report is prefixed "not checked by Claude" but passes through the same verdict (mission.ts:595); acceptable.

## Priority
G4 (failed shown as complete) and G2d/G3 (checkpoint file) first; G1 probe second; G5 and G2b are one-line fixes.
