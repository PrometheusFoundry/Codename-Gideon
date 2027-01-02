# Wave 4: open defects from HANDOFF.md (SHERLOCK, read-only, source inspection only)

No code was run and no file under src/ was edited. All verdicts are from reading source; live behaviour is NOT RUN.

| # | Defect | Verdict |
|---|--------|---------|
| 1 | Restart mid-task: row "working", Continue says "still starting" | FIXED in source (live NOT RUN) |
| 2 | Missed @@DONE turn-end event | STILL OPEN (probable cause found, UNVERIFIED) |
| 3 | Local model reply labelled "third-party" | STILL OPEN |
| 4 | Task from global Overview chat reports to project chat | STILL OPEN |
| 5 | "Mission stopped: Session limit reached" lingers in sidebar | PARTIALLY: mission state is right, sidebar note never expires |

## 1. Restart mid-task: FIXED
- `src/mission.ts:241-246`: on mount, `interruptedByRestart(d.current)` (`src/liveness.ts:50`) resets `status:"ready"`, `pending` cleared, `acked:true`, and posts "A restart stopped GIDEON during...". `give()` (`:312`) then sees `ready` and calls `sendTask()`.
- Runs once per app start: boards are mounted once (`src/main.ts:595`), so a board switch does not reset a live task. Capped, done and non-chat missions are excluded.
- Unit test exists: `tests/recovery.test.ts:60`. Real restart with Continue: NOT RUN.
- Residual: `give()` `:331` still answers "still starting" if a console dies mid-session while status stays running; the tick's `orphanCheck` (`:378-385`) turns that into "stopped" within seconds, so it self-heals.

## 2. Missed @@DONE: STILL OPEN
- Chain: hook `done` (`src/main.ts:1091`) calls `setStatus(id,"idle")`; `onTurnDone` fires only inside `setStatus` when `was === "working"` (`:1023`). Mission reads the report only from that listener (`src/mission.ts:563-567`) and `checkReport`.
- Gap: if status is not "working" when `done` arrives, the event is dropped silently. Ways that happens: `notify()` sets status "needs" mid-turn (`main.ts:2140`, e.g. the permission-prompt notice `mission.ts:442`), then a focus or keypress sets it "idle" (`main.ts:899`, `:906`), or the startup-output downgrade at `:1083`. `done` then finds idle and `setStatus` returns early (`:1017`).
- Nothing else rescues it: the 1 s tick calls `checkReport(false)` only for status `needs-you` (`mission.ts:438`), not `running`. A running mission with @@DONE on screen stays "running".
- Root cause is UNVERIFIED (no live capture); it fits every code path read and the "once, rarely" history.
- Minimal fix (two lines):
  1. `main.ts:1091`: `if (event === "done" && n.role === "orchestrator") { const was = L.status; setStatus(id, "idle"); if (was !== "working") onTurnDone(id); }`
  2. `mission.ts:438`: also run `checkReport(false)` every 3 s when `c.status === "running" && c.acked`, so a screen @@DONE is found without the event. (Optional belt and braces.)

## 3. "third-party" label on local models: STILL OPEN
- `src/command.ts:678` appends " (third-party)" when `m.model` matches `/^(nv|local):/`. `local:` is local model server on this local machine, not third-party. The same flaw is in `isExternal` (`src/router.ts:12`), `announce()` (`:21`, `:30`) and the bell title "Third-party model" (`src/main.ts:2120`), which fires for local model server calls too.
- Fix: `command.ts:678` use `/^nv:/`. `main.ts:2120`: title `detail.startsWith("local:") ? "Local model" : "Third-party model"`. Leave `isExternal` (it means "not Claude", used for routing).

## 4. Global-chat task reports to project chat: STILL OPEN
- The task goes to `projectMission(active()!.cwd)` (`src/main.ts:1957`), i.e. the board that happens to be active, not a project the user named. All later reports use `gideon?.report(b.cwd, ...)` (`:2903`, `:2910`), stored under that cwd (`src/command.ts:1048`). The Overview chat key is `""` (`command.ts:167`), so it never sees them.
- Fix: in `command.ts` keep `const viaGlobal = new Set<string>()`; in `run()` when `key === ""`, add `board()?.cwd` after the action; in `report()` also push the same message into `chatMsgs("")` when `viaGlobal.has(cwd)`. Clear the entry on a `GIDEON finished` or `did not get` report. Also say in the reply which project got the task.

## 5. Capped mission and sidebar note: PARTIALLY
- Mission state is correct, not stale: the cap is wall-clock from `sessionAt` (`src/sessionclock.ts:15`), runs even when the console is idle (`mission.ts:395`), persists as `capped` and is cleared only by `newSession()` (`:294-306`), which `give()` calls after a user confirm (`:323`). A new task on a capped project therefore asks first, then clears it. Not auto-clearing is by design (hard cap).
- The sidebar line is a different thing: `renderSidebar` shows the newest in-memory notification for the board (`main.ts:2335`, `:2354`), with no age limit, and `newSession` removes nothing. It disappears only on app restart (`notifs` is not saved) or when a newer notification for the board's nodes arrives. After a new session, `host.report` goes to chat, not `notify`, so the old line can outlive the session.
- Fix: `main.ts:2335`: ignore a read notification older than 1 h, `const last = notifs.find((x) => x.node && b.nodes.some((n) => n.id === x.node) && (!x.read || Date.now() - x.at < 3600000));`
- Whether the trust-test mission is genuinely capped now: CANNOT TELL (needs its saved `boards.json`).
