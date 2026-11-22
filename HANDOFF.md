# Handoff

> Task ID: none assigned (SCRIBE doc sync requested by GIDEON, 2026-10-24)
> Status: Paddock 0.9.7 is installed. The review pipeline ran end to end on a throwaway project. Open gaps are under Outstanding work.
> Project: Paddock (C:\Users\user\gideon), a Windows desktop app. Stack: Tauri 2, Rust core (portable-pty/ConPTY), xterm.js, vanilla TypeScript + Vite.
> Supersedes: the 2026-10-23 handoff (written at 0.9.3).
> Vault summary: C:\Users\user\Documents\Obsidian Vault\Gideon\Handoff.md

## Session handoff (2026-10-31, session clock 3h15)

**Done this session:** no product work; no task was given. Only this section was added. Everything else uncommitted below predates this session and was not reviewed here.

**Failed:** nothing attempted failed.

**Blocked:** nothing new. Earlier open items stand: see the sections below (`boards.json` restore pending and pipe-test removal unexplained; two Mission defects; Ollama unreachable; `@@DONE` root cause not found).

**Pending:** the NOT RUN checks listed under the `## Latest` section below (claude.ai listing, Gideon-card button, real Mission/Team run, named specialist lit, busy-agent click, stop-and-move dialog, real-mouse drag, restart persistence).

**Test results (run this session, on the uncommitted tree):**
- `npx tsc --noEmit`: pass, 0 errors.
- `npm test`: 128 tests, 128 pass, 0 fail, 0 skipped.
- `npm run check`, `npx tauri build`, manual app checks: NOT RUN.

**Files changed:** nothing is committed. Branch `main`, level with `origin/main` at last fetch. `git diff --stat`: 13 tracked files, +158/-66.
- Modified: `HANDOFF.md`, `SECURITY.md`, `index.html`, `package.json`, `src-tauri/tauri.conf.json`, `src/agile.ts`, `src/command.ts`, `src/hive.ts`, `src/main.ts`, `src/personas.ts`, `src/styles.css`, `src/types.ts`, `tests/hive.test.ts`.
- Untracked: `src/claudeapp.ts`, `tests/claudeapp.test.ts`.

**Stale notes, not fixed:** line 4 of this file says Paddock 0.9.7 is installed; the `## Latest` heading says 0.9.25 while its body covers up to 0.9.27; `package.json` says 0.9.27. Installed version NOT VERIFIED this session.

**Next steps:**
1. Run `git status`. The tree may be shared with other consoles, so never stash it.
2. Read `%LOCALAPPDATA%\Gideon\gideon.exe`'s timestamp to confirm what is installed, then correct the stale version notes.
3. Run the pending checks in the app and record each result.
4. Run `npm run check`.
5. Done: the 0.9.25-0.9.29 work is committed locally on main (the maintainer asked 2026-11-01); not pushed.

## Latest: bug hunt and fix pass (2026-11-16, installed as 0.9.49; committed as d783e6e and pushed to origin/main)

Status: PARTIALLY VERIFIED. Source checks ran on the final tree and 0.9.49 is built and installed. The fixes themselves have not been exercised in the running app. Base commit 2678a44 on `main`. Version 0.9.49 in package.json and src-tauri/tauri.conf.json.

- How it ran: orchestrated by a project thread configured for claude-fable-5-2 (the serving model was not verified). A read-only hunt by SHERLOCK and VECTOR (claude-sonnet-5-5), and by AEGIS and CRITIC (claude-opus-5-5), found about 45 findings, none critical. Four FORGE workers on claude-sonnet-5-5 made the fixes, each with exclusive files: mission core; orchestrator and pipeline; UI and sessions; Rust. CRITIC (Opus) reviewed the TypeScript diff twice, and AEGIS (Opus) reviewed the Rust diff once. Their findings were fixed in rounds 2 and 3. SAFO (haiku) registered the task, and SCRIBE (haiku) wrote these notes. Not invoked this pass: ATLAS, ORACLE, SENTINEL, DISPATCH, TRANSCRIBER, INTEGRATOR, RELEASE, EVOLVE, PHOENIX. No NVIDIA or local Qwen calls were made. The pass was interrupted twice by Claude usage limits (2026-11-11 weekly, 2026-11-16 five-hour) and resumed.
- Fixed, mission core: a failed dependency no longer hangs an orchestrated run (the dependent task is blocked instead of waiting forever). Dependency cycles are broken, and the dropped edge is shown in the plan summary. A previous task's report still on screen no longer finishes the next task after a prefixed report. A mission is "verified" without sub-agents only if GIDEON itself used no Edit, Write, MultiEdit or NotebookEdit tool. With sub-agents, GIDEON's own edits count as a code change that needs a reviewer pass. Relaunch and failover can no longer freeze a mission after a thrown error. The verdict is written to the run log and the outcome row. Handoff and assess sends advance the session clock only when delivered. Token counts agree with the Usage page (fresh = input + output, cache writes counted as cached). Free-model tokens (ids labelled nv: or local:) are left out of the Claude daily budget, and unknown ids are counted. Budget text no longer shows "1000k". "author" no longer triggers the auth risk rule. A mission stopped at clock step 3 is no longer marked capped on restart. "Fail: 0" and "Fail-safe" lines are no longer read as a failing verdict.
- Fixed, orchestrator and pipeline: a launch failure during escalation or reassign marks the worker failed. Escalation never downgrades an unknown model. Resume run re-delivers tasks that were never sent. Duplicate worker ids are de-duplicated. A diff too large for a local or NVIDIA reviewer goes to the human stage with an outcome record and no model call. Merge ignores a double click. Start again asks before deleting the old worktree and branch. Agile status lookups ignore prototype keys.
- Fixed, UI: Ctrl+Z never removes a running console. An output-match loop sends its prompt once. Markdown note autosave writes to the note that was edited and retries a failed save per note (new file `src/pendingsave.ts`). The WSL shell choice survives a restart. Stop in the GIDEON inspector shows the console as stopped. Closing a floor waits for its consoles, reports a failed git cleanup, and cannot run twice. Saving Settings keeps the New-project folder. The Instructions tab refuses to save into another project's CLAUDE.md. Removing a project no longer creates a throwaway Mission node. One failed usage call no longer stops the token pills. A late chat reply is dropped after New chat. Usage bars count only claude- ids and add a Fable bar. The limits file accepts seconds or milliseconds. Free-model chat calls are capped at 120 s each (Claude calls are not capped).
- New: "Fable 5.2" (claude-fable-5-2) is selectable as GIDEON's model. The default stays claude-opus-5-5. It has no price entry, so it shows as unpriced.
- Security (Rust): NVIDIA_API_KEY is removed from the environment of every console and child command Gideon starts (unconditionally, in the lib.rs pty spawn and strip_claude_session_env). The core still reads it. `gideon llm` goes through the core and does not need the key in the console. `~/.claude/bin/nv.mjs` no longer works inside a Gideon console and still works outside. Hybrid routing sends a Haiku turn to NVIDIA only when every tool is one of Read, Grep, Glob, LS, WebFetch, WebSearch, TodoWrite; anything else goes to Anthropic. Usage commands reject network (UNC) paths and non-disk paths, and require a UUID session id. File listing skips symlinks and junctions. The local API caps headers at 64 KiB and reads a body only after the token matches. Poisoned locks are recovered.
- Checked: `npx tsc --noEmit` rc 0. `npm test` rc 0, 258 pass, 0 fail, 0 skipped (was 236). `npx vite build` rc 0. Rust, GIDEON's own run on the final tree: `cargo test --lib -j 1` rc 0, 30 passed, 0 failed, 0 ignored.
- Built and installed (2026-11-16): `npx tauri build -- -j 2` rc 0, release build 8m04s, `Gideon_0.9.49_x64-setup.exe` (5.43 MiB). Installed through the one-shot scheduled task with `~/.paddock/thread-diag/install0949.cmd` (log `install0949.log`). Backup first: `~/.paddock/appdata-20261116-pre0949`, 123 files, 0 failed. installer-rc 0. Real `%LOCALAPPDATA%\Gideon\gideon.exe` dated 2026-11-16 15:43, 10,283,008 bytes. Real `boards.json` unchanged (165,878 bytes) and still has its 7 boards. Gideon was not running before the install, so no mission was interrupted. Free commit was 2.7 GB when the build started and it completed.
- Checked in the installed app, read-only over the debug port 9333 (no clicks): the app reports version 0.9.49; "Fable 5.2" is an option in each of the 7 GIDEON model selects, next to "Opus 5.5 (GIDEON, recommended)"; the UI renders with no error text on screen; the process runs from the real `%LOCALAPPDATA%\Gideon\gideon.exe`. After the first start of 0.9.49 the real `boards.json` (read through a scheduled task) is byte-identical to the pre-install backup: 7 boards, 55 nodes, 39 settings keys.
- NOT RUN: the fixes in the running app: a live Mission showing the new verdict. A console showing the key is absent. `gideon llm` from a console after the change. Whether Claude Code writes the proxy's nv:/local: label into its transcripts. The round-3 corrections and the last Rust corrections had no independent second review (GIDEON read the diffs).
- Cost effect to know: Claude Code's Explore agent carries Bash, so with the read-only allowlist most Haiku sub-agent turns stay on Claude, and hybrid Haiku-on-NVIDIA will rarely trigger.
- Outstanding:
  1. File changes GIDEON makes through shell commands are not detected, so such a task can still read "verified". The proposed fix compares git status and HEAD before and after a task.
  2. A report whose text equals the previous one is not picked up. The proposed fix marks the terminal position when a task is sent.
  3. The read-only exception for ~/.claude.json still returns MCP server env and header values to the webview. AEGIS's design is a Rust write_mcp_config command.
  4. The key stays readable by any child through `reg query HKCU\Environment`. Closing that needs the key moved out of the user environment (for example Windows Credential Manager).
  5. The Antigravity timeout does not kill the agy process (needs a Rust change).
  6. Local API: a slow pre-auth connection can hold a thread.
  7. CSP allows all of cdn.jsdelivr.net.
  8. Free-mode env is applied only when the command starts with claude.
- Pushed and logged (2026-11-16, at the maintainer's request "do it for me"): `git push origin main`, 2678a44..d783e6e, a fast-forward. Google Sheet tab "Codename: Paddock - Gideon": one row added at row 6 for v0.9.49 and the dashboard line in A3 updated (version and revision date only; "Prochaine" left as it was).
- Next: the by-hand checks in the app; then the outstanding items above.
- Follow-up (2026-11-22, source only, not committed, not built): outstanding 1 and 2 are fixed in source. At the first send GIDEON snapshots the repo (HEAD, `git status --porcelain -uall`, `git diff HEAD --numstat`); at each turn end a changed source file, or a commit touching one, sets `wrote`, so the task can no longer read "verified" without review (`gitChangedSource`, `noteShellEdits`). A report identical to the previous one now counts when the new task's echo is on screen above its @@DONE (`staleReport`, `sendMark`). Checked: `npx tsc --noEmit` rc 0, `npm test` 260 pass, 0 fail. NOT RUN: in the app (needs a build and install). Known ceiling: an already-dirty file edited again with the same +/- counts is missed.
- Follow-up 2 (2026-11-22, source only, not committed, not built): outstanding 5 (run_cmd takes `timeoutSecs` and kills the process tree; the agy call uses it), 6 (local API closes a connection whose head is not in after 10 s), 7 (CSP allows only the exact jsdelivr folders of onnxruntime-web and kokoro's transformers; `tests/csp.test.ts` fails when an upgrade changes a version) and 8 (`is_claude` in freeproxy.rs: full paths, quoted paths and npx @anthropic-ai/claude-code get the free-mode env) are fixed. CI: rust.yml runs on windows-latest with tsc, npm test, vite build and cargo test in src-tauri; the Datadog step is skipped while DD_API_KEY is unset. Checked: tsc rc 0, npm test 264 pass. NOT RUN: cargo test (failed to start: os error 1455, 0.6 GB free commit), voice in the app with the narrowed CSP, CI on GitHub (not pushed). Not done, by choice: 3 and 4. run_cmd lets the webview run any program, so hiding ~/.claude.json values from read_text or moving the key to Credential Manager (same user) closes nothing; the real boundary would be restricting run_cmd.
- Installed as 0.9.50 (2026-11-22): one combined build of these fixes (5279ea6, rebased on Phase 0 at 36be2a3) plus the GitHub/Obsidian tabs branch claude/project-thread-205abi (30eac64), merged locally. Checked: tsc 0, npm test 272 pass, cargo test --lib -j 1 30 pass, `npx tauri build -- -j 2` rc 0 (3.1 GB free commit at start). Install through `~/.paddock/thread-diag/install0950.cmd` (backup `~/.paddock/appdata-20261122-pre0950`, 123 files; installer-rc 0; real boards.json unchanged, 7 boards). The running app reports 0.9.50 and its health reads "No errors". NOT pushed: the push to main was refused by the session's safety check. NOT RUN: the fixes exercised in the app, voice under the narrowed CSP, CI on GitHub.

## Latest: waves 2-4, visible overhaul and usage (2026-11-08, installed as 0.9.42; committed locally)

- 0.9.40 (fdcf60b): new Overview home, top-bar pills, Code and Git tabs, board and console cards, crew gallery, GIDEON orb. 0.9.41 (3a58def): model registry and task classifier (routing hint per task), Agile/Tasks/Models/Knowledge/Activity pages, voice state and barge-in, `npm run perf`, lazy highlight.js, Langflow start progress.
- 0.9.42: Usage page, top-bar usage pill and "Usage today" card (`src/usage.ts`, Rust `usage_scan`/`usage_llm_log`/`usage_log_write`); plan limits read only from `~/.paddock/claude-limits.json`, written by `~/.paddock/statusline-tee.mjs`, which the maintainer wired into his `statusLine` himself (it chains coucou). Direct Ollama calls are logged. Defect fixes per `docs/wave4/defects.md`; a turn end fires once per turn (`Live.ended`). Recovery drills: `docs/recovery-drills.md`, `tests/recovery.test.ts`. Security fixes from AEGIS (scan only `~/.claude`, no symlink recursion, cache eviction, future-dated limits file ignored).
- Wave 4 ran all 17 roles; who did what is in `docs/wave4/` and the Obsidian handoff. Free models: NVIDIA minimax-m3.1-flash drafted docs and release notes; local qwen3.5:2b summarised. Sending code to NVIDIA and editing `~/.claude/settings.json` are blocked by the session's safety classifier even with the maintainer's OK; he did the settings edit himself.
- Checked: `npm test` 230/230, `cargo test usage_tests` 3/3, tsc 0, vite build OK; live on 0.9.42 over port 9333: version, Usage page renders, scan of 2,467 rows 177 ms cold / 131 ms warm, UNC folder rejected. `npm run check` fails on 6 broken wikilinks in another vault ("Moe's Master Brain"), not repo code.
- NOT RUN: a live Mission showing the verdict label, the budget refusal, the voice indicator with a real mic, the turn-end fix under a real missed event.
- Next: Antigravity CLI (`agy` 1.5.3, signed in) as a provider; remaining desktop parity.

## Latest: audit gaps closed by the crew, light theme (2026-11-07, installed as 0.9.39; committed locally as 85fc73a)

- Done (four sonnet FORGE workers in parallel, then a CRITIC review; GIDEON on Opus wired and fixed): daily Claude token budget (`src/budget.ts`, Settings → Limits `dailyTokens`, 0 = off; `give()` in `src/mission.ts` warns at 80% and refuses new tasks at 100%; counts fresh Claude tokens of finished tasks in `MissionData.spent`; `llm-usage.jsonl` holds only free NVIDIA/Ollama calls, so it is not counted). Verified-only completion (`src/evidence.ts`, wired in `checkReport`): a task with sub-agents is "done" only with a tester pass and, when code changed, a reviewer `SPEC: pass`; otherwise "done (unverified)" or "failed" in the summary and the chat report. ROSTER gains `debugger`, `security` (both read-only) and `docs` (haiku), lighting SHERLOCK, AEGIS, SCRIBE. Settings repaired at load (`src/settingscheck.ts`; field names logged, never values). Top-bar health says "No errors / nothing probed" instead of "Healthy". Theme setting System/Light/Dark (`applyLook` in `src/main.ts`, `:root[data-theme="light"]` in `src/styles.css`, terminals follow); status colour literals moved to tokens.
- Checked: `npx tsc --noEmit` 0, `npm test` 169/169, `npx vite build` OK. CRITIC found a tester-summary false pass ("ℹ pass 160" read as a verdict) and a fail-open budget read; both fixed with tests.
- Installed through the scheduled-task script `~/.paddock/thread-diag/install0939.cmd` (backup `~/.paddock/appdata-20261107-pre0939`; the real `boards.json` still has its 7 boards). Checked over the debug port 9333: version 0.9.39; the Theme select and the daily budget field are in Settings; the light palette renders (checked by switching `data-theme` for a screenshot only, the saved setting was not changed); top-bar health reads "Attention, 1 stopped"; a sandboxed `srcdoc` preview renders its inline-styled HTML with no CSP violation.
- NOT RUN: the budget refusal in the app, a real Mission showing the verdict label, terminals redrawn in light mode, contrast measured.
- Known limits: the budget does not count a task still running, and a task's tokens land on the day it finished. Persona art and iframes keep their dark colours in light mode.

## Latest: hardening, Code tab, change folder (2026-11-06, installed as 0.9.34; not committed)

- Picked up the uncommitted work of the two threads that failed on 2026-11-02: the project Code tab (`src/codesession.ts`, `src/codeparse.ts`, Rust `claude_sessions`/`claude_session_messages`/`claude_session_search`/`stream_kill`) and the GIDEON restart fix (`interruptedByRestart`: a mission saved mid-task comes back as ready, so Continue from handoff delivers).
- Fixed: sub-agent cards saved as Running are ended at startup (`endStaleSubs`, in the boot of `src/main.ts`); a project's Settings has Change folder… (`moveProject` in `src/main.ts`, `repointProject` in `src/repoint.ts`): refuses while its consoles run, snapshots to `.paddock/removed`, repoints every path-keyed piece, robocopies Claude Code transcripts to the new folder's slot so resumes work; mounted hosts read `cwd` live through getters.
- 0.9.33-0.9.34 (both checked in the installed app): the project title no longer shows the previous project's branch; Code tab sessions started from a project thread are titled by the coordinator's note (0 of 63 untitled now, was 52); ledger rows with no update for 6 h count as exited, so Agile no longer says "2 running" and GIDEON no longer "Needs you" for 5-day-old rows.
- Checked in the installed 0.9.32 over the debug port: version 0.9.32; 4 stale Running sub-agents now Done; Code tab lists 62 sessions, loads one, sends a real haiku turn (PONG, 15 s) and resumes it; Change folder… shows; every project tab and nav page opens with no errors. `npm test` 149/149, Rust `claude_session` tests 2/2. Backup: `~/.paddock/appdata-20261107-pre0932`.
- Checked live on 0.9.34 with a throwaway project `C:\Users\user\paddock-tests\trust-test` (opened through the real folder dialog, at the maintainer's request): GIDEON started on its own and showed "waiting for you to trust this folder"; Trust this folder took it to ready; Give to GIDEON posted "GIDEON has the task", then "GIDEON finished" in Chat after 30 s, and `hello.txt` was written. Committed locally as fa5532a.
- NOT RUN: Change folder through its real folder dialog; mic, needs-you alerts, real-mouse drag, Opus takeover after a Claude limit, Move to Claude app on a running console.

## Earlier: usability review, Chat hands work to GIDEON (2026-11-01, installed as 0.9.30, not committed)

- Why: the maintainer's "lets continue on this project - waypoint" in Project Chat got a reply saying GIDEON was being restarted, and nothing happened. The chat model has no tools, and `tell` silently dropped messages to a stopped console.
- Added: chat action `gideon` and a "Give to GIDEON" button, both through `give()` in `src/mission.ts`; the `pGideon` row on a project's Overview and Chat tabs (`missionView` in `src/liveness.ts`) with Start, Continue from handoff, Open console, Trust this folder; GIDEON's report posted to the project chat (flagged `report`, kept off the chat model).
- Clock: starts at the first task, not when the console opens (`sessionUnused`), waits at the trust prompt (`trustWait`), and after work started nothing moves it. Replacing a session now kills the old console. The global top-bar clock says "No session started" once over with nothing live, instead of "Session time is up".
- Checked in the installed app over the debug port on pipe-test: Give to GIDEON through a capped session's dialog, to a real answer; Send with the real phrase "lets continue on this project" reached GIDEON, which did real work and whose report reached the chat (branch `add-clamp-slugify` commit 4c37bbd in pipe-test is that test's output). `npx tsc --noEmit` 0, `npm test` 140/140. pipe-test is archived again. Backups: `~/.paddock/appdata-20261101-pre0930`, `-pre0930b`, `-pre0930c`.
- Failed live on Waypoint (0.9.30): no Trust button. A trust prompt's output marks an unhooked console "working" (`main.ts` line 958), so `c.sends` became 1 and the prompt was read as old output. The same false "working" counted the brief as picked up after the maintainer answered by hand, though Claude dropped it (transcript had no user message); it was delivered with `gideon send` at 20:44 local. Fixed in 0.9.31 source: a prompt can only be up before the first hook (`countsAsWork`, `worked: host.hooked(id)`), and the `start` hook clears the startup "working", so the retry works. Added at the maintainer's request: Mission notifications, `gideon notify`, task started and task not picked up all show in the project chat. Installed 0.9.31 at the maintainer's request while GIDEON ran (backup `~/.paddock/appdata-20261101-pre0931`); GIDEON resumed its session and was told to carry on. Open defect: after a restart mid-task the console resumes idle but the row says "working", and Continue answers "still starting" because `give()` sees status running with a dead console. It should reset that status to ready so the task is delivered. NOT RUN on 0.9.31: Trust this folder on a real first-run prompt, events seen in Chat.
- NOT RUN: Trust this folder on a real first-run prompt, Continue from handoff (same `give()` path), Open console, Start GIDEON, chat action on free models, a real 4-hour cap.
- Not fixed: a project's folder can't be changed in the app; saved sub-agent cards can show "Running" after a restart ("Run npm test" on the Agile list); a chat question the model can answer from Claude's git snapshot stays in chat rather than going to GIDEON; a task given from the global Overview chat reports to the project chat.
- Installing from a session: see `~/.paddock/thread-diag/install0930.cmd` (scheduled task: close, back up, `/S /UPDATE`, relaunch with debug port 9333). Commit limit is 42.8 GB (RAM 31.7 + fixed 11 GB page file), so free RAM says nothing about whether a build fits.

## Earlier: source folder renamed, Qwen and Langflow retested (2026-11-01, 0.9.29)

- The source moved from `C:\Users\user\paddock` to `C:\Users\user\gideon` with `~/.paddock/rename-to-gideon.ps1`. The first two runs stopped at the rename because three Claude sessions had their working directory there. Backup: `~/.paddock/appdata-20261031-232857-prerename`. The old `~/.claude/projects/C--Users-m-ahmed-paddock` copy is still there.
- Run the script outside the Claude package (own PowerShell or a scheduled task), or it patches the redirected `boards.json`. Gideon launched from a scheduled task reads the real one.
- Checked in the installed app over the debug port: all six projects listed; with Free models only on, chat answered through `qwen3.5:0.8b` in 10 s (free commit 4.4 GB before); Start Langflow from pipe-test's Workflows tab was healthy after 216 s and created one Langflow project and one `Gideon · <project>` flow for each of the six; pipe-test's card links to its own project and map; the map renders in a browser; Stop Langflow closed port 7861.
- `qwen3.5:0.8b` at `num_ctx` 16384 holds about 5 GB of commit while Ollama keeps it loaded: free commit went from 1.5 to 6.8 GB on unload. Right after a local chat, Langflow's auto-start refuses (it showed 1.7 GB free). RAM stayed near 10 GB free, so commit is the limit, not RAM.
- Small defects seen, not fixed: a local model's reply is labelled "third-party"; the Workflows tab was no longer showing when Langflow finished starting, for a reason not found (it may have been a user click).

## Earlier: project tabs, chat, Langflow per project (2026-11-01, installed as 0.9.28)

- Each project has a page with tabs (Overview, Chat, Board, Threads, Tasks, Files, Instructions, Memory, Workflows, Settings), reached from a Projects list in GIDEON's left nav (`projectLayout` and `p*` panels in `src/command.ts`). Home cards open it.
- Removal is deliberate: the bar's Close and the home card X now Archive (`state.archived`, hidden, nothing deleted). Remove needs the exact name typed, and writes `~/.paddock/removed/<name>-<time>.json` first; Archived in the nav lists those copies with Bring back. A workspace close always asks and keeps a copy, and the only workspace has no X, because that X was one of the ways a whole project could go. pipe-test was brought back from the 0.9.25 backup this way.
- Chat replaces the one-line Overview output, which was cut with an ellipsis and cleared after 9 s. History per project in `ui.chats`, capped at 200 messages. Local commands, @ and mic still work; free text goes to `chat()` in `src/voice.ts` through `askTier` with setting `chatModel`, not the planner, which here is the tiny local qwen3.5:0.8b. 0.9.28 defaulted to `general` (NVIDIA); 0.9.29 defaults to `auto`, the maintainer's standing order of Opus, then local, then NVIDIA (`chatOrder`/`askChat` in `src/router.ts`), and runs Opus with no settings or tools, about 3 thousand tokens a call instead of 34 thousand. A third-party answer shows in the bell and is labelled under the reply; a failed model is named there too. It sends titles and states, never console output. Each reply shows its model.
- Langflow (`src/langflow.ts`, reverses the 2026-10-25 "stays out" decision at the maintainer's request): uses Langflow Desktop 1.12.6's own venv, port 7861 (Desktop kills whatever holds 7860), data in `~/.paddock/langflow`. One Langflow project per Gideon project plus a "Gideon · <name>" map flow, kept up to date; the user's other flows are never touched. The map is notes, not a runnable pipeline. Starts from a project's Workflows tab only, refuses to auto-start under 3.5 GB free commit, keeps running after Gideon closes until Stop or reboot. HTTP goes through curl.exe because the CSP blocks fetch.
- Measured: 276 s first start, 890 MB RAM, 2.3 GB commit; free commit went from 3.0 to 0.3 GB. On this PC netstat lists no listeners and Get-NetTCPConnection's State reads blank, hence `stopScript`.
- Advanced SystemCare had deleted 11 large files from the Langflow venv and `uv.exe` from Desktop's folder. Repaired with `uv pip install --no-deps --reinstall` of 9 packages, run through a scheduled task. It will happen again if Custom Clean runs Large Files; Langflow then fails to start with a DLL error.
- Checked in the installed app over the debug port: all tabs render, a real chat answer rendered as Markdown, Bring back, Archive through the real dialog (gone from nav, Home, selector), Restore, remove dialog stays disabled on a wrong name, auto-start refusal on low memory, Start button launching the 3 processes, stop by `stopScript` logic. `syncProject` was run against a real Langflow from Node (create, update, re-find, URLs 200). NOT RUN: start-to-sync inside the app (memory too low), Langflow's pages looked at in a browser, completing a Remove, mic into the chat. Backup: `~/.paddock/appdata-20261101-pre0928`.
- Reading app data from a session inside the Claude package shows the redirected copy: it listed pipe-test while the real `boards.json` did not. Use a scheduled task to read the real one.

## Earlier: Gideon consoles show in the Claude app (2026-10-31, installed as 0.9.25)

- Interactive `claude` consoles (missions, Team run workers, pipeline builders, plain consoles) start with `--remote-control "Gideon <board> <title>"`, added once in `commandFor` (`src/main.ts`, helpers in `src/claudeapp.ts`). Setting: Agents > Show in the Claude app, on by default. Skipped on free models and for `claude -p`.
- The link comes from `bridgeSessionId` in `~/.claude/sessions/<pid>.json` (never read the `.key` files beside it). It is saved as `node.threadUrl`; board cards show Open thread next to Open. A resume gets a new claude.ai session id, so the link is refreshed each start.
- Checked in the installed app: a new console and the resumed GIDEON both got links saved to the real `boards.json`. NOT RUN: seeing them listed in claude.ai (needs the maintainer's browser), the button on a Gideon-started card (unit test only), a real Mission or Team run started after install. Backup: `~/.paddock/appdata-20261031-pre0925`.
- 0.9.25 also carries the "Restore missing agents" edits (`command.ts`, `hive.ts`, `personas.ts`, `styles.css`). All of it is uncommitted.
- Agents page: it only ever listed the `ROSTER` sub-agent types; it now lists `PERSONAS` (17 plus STANDBY) with portraits, state from `crewView` and models (`personaModel`: the ROSTER type, else the pin copied from `~/.claude/agents/<id>.md`, so change both together). No data was lost. Workflows flow: now the v2.0 Part 6 order (task, GIDEON, TRANSCRIBER, SAFO, DISPATCH, specialists, Verify, SCRIBE, outcome). A step stays idle unless it really ran, and the path lights through idle steps. 0.9.26 and 0.9.27 (installed 2026-10-31 local time, backups `~/.paddock/appdata-20261101-pre0926` and `-pre0927`): Claude threads and Claude consoles seat on GIDEON, not DISPATCH (`personaFor`), because they do work and do not route it; with no project chosen the flow shows the busiest project, not the open board's. Checked over the debug port with a real `gideon-work.json` row set to working: GIDEON went Active with that task and the flow switched to it with one live edge. NOT RUN: a named specialist lit in the app (unit test only), clicking a busy agent, a real Mission. At 1440 px wide the flow scrolls sideways.
- Desktop sidebar (0.9.27): the desktop app's list holds only sessions it owns; `claude://resume?session=<uuid>` imports a CLI session into it and switches its window there. Board cards have "Move to Claude app" (`moveToClaude` in `src/main.ts`), which stops a running console first, after asking, because two writers can fork a transcript. The app's own resume picker refuses running sessions for the same reason. Not automatic, because each import pulls the Claude window away from what the user is doing. Checked in the installed app: a stopped console's card button added it to the desktop list. NOT RUN: the stop-and-move dialog on a running console. Two small test sessions remain in the sidebar (`local_9e23fff3…`, `local_ed98906d…`).
- pipe-test left `boards.json` after the 0.9.25 launch because the maintainer closed it (confirmed 2026-11-01), so there is no bug to chase. It was restored from backup in 0.9.28. Editing `boards.json` needs Gideon closed, because the running app overwrites it. The two test sessions in the sidebar are archived.

## Earlier: Agile board fixes (2026-10-31, installed as 0.9.24)

- "Open thread" and every other Open link now use `rundll32 url.dll,FileProtocolHandler` (`openInBrowser` in `src/nodes.ts`). `explorer.exe <url>` opened the Documents folder on this machine. Do not go back to it.
- Any card except outcome logs drags to any column. A drag is stored in `agile.moved` and holds until the card's live state changes column; it never starts or stops an agent. Backlog and Done on a backlog card still set its real status.
- The yellow session bar has a close button. It comes back at the next stage (low, handoff, over) and after a restart.
- Checked on the installed app over the debug port with simulated drag events: drag and back, bar close, Open thread reached Brave. NOT RUN: a drag with the real mouse, and a move surviving a restart. Backup: `~/.paddock/appdata-20261031-pre0924`.

## Earlier: Floorplan added, SAFO and DoIA refreshed (2026-10-31, installed as 0.9.23)

- 0.9.23: risky-change reviews use a fresh opus reviewer; private diffs reach free models only if the maintainer allows it for that project. Floorplan plugin 0.6.0 installed; a real map of pipe-test renders under the gdoc sandbox header (checked in a browser, not in the node). Backup: `~/.paddock/appdata-20261031-pre0923`.

- 0.9.22 also carries the voice brain, free-mode fixes, the Team run Plan button fix, needs-you on a pipeline permission prompt, and no false needs-you on Team run. Backup: `~/.paddock/appdata-20261031-pre0922`.
- Checked in the installed app: the Floorplan node shows a test page sandboxed (no storage, no parent access); a saved "Free models only" survives a restart and a `claude` started afterwards loaded `qwen3.5:0.8b`.
- Voice brain: small local models only chat. On the full action prompt `qwen3.5:0.8b` and `2b` returned wrong JSON or promised actions they did not send, so anything that looks like a board command goes to the planner (`src/voicechat.ts`). Model calls measured at about 2.5 s; the full path from a real microphone is NOT RUN.
- NOT RUN live: the two status fixes (unit tests only).
- A console started with no xterm attached stalls on ConPTY's cursor query, and a `.cmd` launcher never returns from `claude` without `call`. Both matter only when probing with `pty_spawn` directly.

- Floorplan board node, `researcher` sub-agent, and new contract rules. Record, blockers and the maintainer's install commands: `docs/integrations/floorplan-safo-doia-2026-10-31.md`.
- SAFO and DoIA's installer are expected to fail on native Windows (POSIX-only `fcntl` and `os.O_*`); read from source, not run. Do not apply SAFO's baseline to Gideon until it has CI with those check names.

## Earlier: free mode, Gideon without Claude (2026-10-31, installed in 0.9.20)

- Mission console moves by itself to free models when Claude is capped, logged out or down, and back to Opus when a small check finds Claude answering; Opus then reviews the free work. Order, tests and limits: `docs/free-mode.md`.
- NOT RUN: real Opus resuming a mixed session (the CLI login here is expired). qwen3.5:0.8b cannot do real work: see the note.

## Earlier: safety floor part 2, 0.9.18 (2026-10-31, audit thread)

- **Lockdown (B1, most of it):** CSP and `withGlobalTauri: false` (`src-tauri/tauri.conf.json`). The dialog permission is cut to `ask` and `message`; folder and save pickers moved to Rust (`pick_folder`, `pick_save`, `new_project_dir`), which grant what the user picked. File commands are scoped in Rust (`src-tauri/src/scope.rs`, `extras.rs`) to the startup board folders and vault, app data, `~/.paddock`, `~/.claude`, `~/.codex`, temp and the dialog grants. Paths are checked as written and as resolved on disk, and credential files are denied. `http_post_json` reaches only local Ollama or the startup planner URL's https host, with no redirects. The API token comes from `getrandom`.
- **Documents:** placed docs (`gideon html`) and Graphify pages load through the new `gdoc` protocol (`serve_doc`), which serves UTF-8 with a sandbox CSP header. The inline scripts and CDNs in agent docs keep working under the app CSP. `src/guard.ts` (`safeToken`, `safeUrl`, `insideRoot`, `docUrl`) guards model text before it reaches a command line.
- **Hard cap (B3):** a capped mission's console is killed 1.5 s after the ESC. Pipeline builders, orchestrator workers and API workers are killed at 3h45 wall clock. `killConsole` = `pty_kill` + `markExited`.
- **Verified in the cloud copy:** `npx tsc --noEmit` 0, `npm test` 86/86, vite build OK, `scope.rs` tests 7/7, `cargo check --target x86_64-pc-windows-msvc` OK (TLS feature of ureq and icons stubbed for the check only). An independent review's majors are fixed. NOT RUN: tauri build, install, any runtime check.
- **Check after install:** voice model download (CSP), Graphify view (charset), `gideon html` docs with scripts, web nodes and Open, new project (new and existing folders), open folder, studio exports (save dialog), vault writes, the console for CSP violations.
- **Known limits:** a vault path, planner URL or board folder changed in Settings is in scope only after a restart (folders opened through the dialogs work at once). An http planner other than Ollama on 11434 is refused. `run_cmd`/`pty_*` stay unrestricted (see SECURITY.md gap 1). The orchestrator worker cap is per attempt.
## Latest: Master Orchestration v2.0 roster (2026-10-25, v2.0 thread)
- Done: 17-agent roster, option B (the maintainer: "b"). `AGENTS.md` rewritten for SAFO, DISPATCH, TRANSCRIBER; INTEGRATOR, RELEASE, EVOLVE added; SCOUT, MNEMOSYNE, KEEPER folded into ORACLE, SCRIBE, RELEASE. New "Rules for every agent" section (brief fields, report to GIDEON, self-assessment).
- Outside the repo: `~/.claude/agents/` dispatch.md rewritten; safo, transcriber, integrator, release, evolve added; oracle and scribe extended. Vault: `Agent Registry.md`, `Decisions.md`, new `Methodologies.md`, `Templates/Task note.md`, `Templates/Self-assessment.md`.
- Verified: `npx tsc --noEmit` exit 0; `npm test` 92/92 pass; `npm run check` 1 fail, a broken `[[Patterns]]` link in vault `Decisions.md` that was already there (Patterns.md is written by the first run log).
- Added 2026-10-31 (approved by the maintainer, uncommitted, ships in 0.9.18): v2.0 task states in `src/taskstate.ts`, `phaseFor` and a `phase` on every card in `src/agile.ts`, a status badge on Agile cards (`src/command.ts`, `src/styles.css`), tests in `tests/taskstate.test.ts` and `tests/agile.test.ts`. The badge is NOT VERIFIED in the app until 0.9.18 is installed. `taskstate.ts` states are not yet wired into Mission or the orchestrator; the board phase comes from `phaseFor`.
- Not done, needs approval: automatic vault task notes per task; retrieval into prompts. New agents are Claude agent files only, not in `ROSTER`.
- Detail: `docs/master-orchestration-v2.md`.

## Earlier: safety floor part 1 (2026-10-25, audit thread)

- **Audit:** every master-plan workstream checked against the code. Backlog and decisions: project files `audit/gideon-master-audit-2026-10-25.md`. User decisions: Langflow and PipeVoice stay out; 2D state orb before any 3D avatar; the 4h cap is wall clock; pipeline auto-merge stays on, and the approver hands to the user when unsure.
- **Session cap** (`src/sessionclock.ts`, `src/mission.ts`): wall clock from the session start (`sessionAt`), checked in every active state. Assess at 3h, handoff at 3h15 (quiet console only), warning at 3h30 if the handoff never went in, stop at 3h45 (ESC, `capped`). A capped session refuses sends; "New session (confirm)" asks the user and logs the restart in history. Old saved missions are migrated on mount. Still open: no PTY kill (MissionHost has none); pipeline and worker consoles have no cap.
- **Merge gate** (`src/approval.ts`, `src/pipeline.ts`): merges only when the approver JSON parses, says approve, confidence is not low, and every final review passed. Otherwise it goes to the human stage with reasons. Every decision writes an `approval` row (approve, human, merged, discarded; who = gideon or user) to `.paddock/gideon-outcomes.jsonl`. No test exit code is recorded by the pipeline yet, so none is checked.
- **Router** (`src/router.ts`): `classifyError`; no fallback on auth or bad-model errors; a Claude fallback is refused; full error text up to 400 chars.
- **New:** `src/taskstate.ts` (12 canonical task states, transitions, mappings from the three existing enums, `findCycle`; not wired in yet). `SECURITY.md`, `TESTING.md`. CLAUDE.md lists `npm test` and `npm run check`. package.json version 0.9.16.
- **Verified in a cloud copy merged with the voice and Qwen edits:** `npx tsc --noEmit` exit 0, `npm test` 78/78. An independent reviewer's findings are fixed. NOT RUN: vite build, tauri build, install, any runtime check of the clock or merge UI.
- **Next:** B1 (CSP and command scoping) and B5 (planner key) from the audit, then budget (C2) and evidence-gated completion (C3).

## Latest: renamed Paddock to Gideon (2026-10-25, rename thread)

- productName, window title, UI text, Cargo/npm package names, console command (`gideon`, alias `paddock`) and docs now say Gideon. Version 0.9.13. Plan: `docs/rename-gideon-plan.md`.
- Kept on purpose: identifier `com.paddock.app` (app data and WebView2 storage), `~/.paddock` backups, per-project `.paddock/` folders, env vars `PADDOCK_API` / `PADDOCK_CONSOLE_ID`.
- First Gideon install lands in `%LOCALAPPDATA%\Gideon\gideon.exe` beside the old `%LOCALAPPDATA%\Paddock`. Uninstall the old Paddock only after the board check, without deleting app data. `docs/gideon-ui/build-install.sh` is updated for the new names.
- Older entries below keep the Paddock name as it was at the time.

## Latest: master orchestration directive, phases 1-4 (2026-10-24, PC thread)

- **Assessment:** `docs/gideon-directive-assessment.md` (Section 15 deliverables, NVIDIA matrix, plan, decisions). Rerun the matrix with `node docs/nvmatrix.mjs <model ids>`.
- **Done:** router defaults in `src/types.ts` and `~/.claude/bin/nv.mjs` are now bolt-e4b / minimax-m3.1-flash / lightning (`NV_MAX_TOKENS`, `NV_THINK=0` added to nv.mjs). `AGENTS.md` has SAFO, DISPATCH (router), TRANSCRIBER, SCOUT, MNEMOSYNE, KEEPER. `scripts/check.mjs` + `npm run check` + `tests/check.test.ts` (deterministic repo and vault checks). Vault: `Gideon/Projects.md`, `Gideon/Projects/Paddock/Overview.md`, `Gideon/Agent Registry.md`, links in Home, Model Routing, Decisions.
- **Verified on the PC:** `npm test` 25/25, `npx tsc --noEmit` exit 0, each new tier answered via nv.mjs with `served=` equal to requested. `npm run check` exits 1 on one real item: fake key fixture in `docs/integrations/stage-ab.diff:408` (keep the diff out of the first commit).
- **NOT RUN:** tauri build/install of these code changes. The installed app's saved router settings were switched to the new tiers on 2026-10-24 through its Settings dialog (CDP port 9333); boards backup `%USERPROFILE%\.paddock\boards-before-router-1903.json`, 5 boards before and after.
- **Git:** private remote `owner/Codename-Gideon`, branch `main`, first commit 8943b53 pushed 2026-10-24 (repo-local identity owner). `docs/integrations/stage-ab.diff` is git-ignored (fake key fixtures).
- **Backup:** `npm run backup` writes a verified `git bundle` of all history to `%USERPROFILE%\OneDrive\Backups\Codename-Gideon` (newest 8 kept); restore with `git clone <bundle>`. Restore tested 2026-10-24. Scheduled: Windows task "Codename-Gideon weekly backup", Sundays 12:00 (created 2026-10-24 on the user's request; a manual run wrote the bundle).
- **Local models:** qwen3.5:0.8b (PASS) is the router fallback; gemma3:1b and deepseek-r1:1.5b pulled, LIMITED. Results: `docs/olmatrix.mjs`, assessment §13.
- **Weekly backup task (already created; recreate with):** `schtasks /Create /TN "Codename-Gideon weekly backup" /SC WEEKLY /D SUN /ST 12:00 /TR "cmd /c cd /d C:\Users\user\gideon && npm run backup"`
- **NVIDIA reasoning off by default** in `src/router.ts` and nv.mjs; the strong-tier code review now returns an answer (was empty).
- **SENTINEL review fixes:** check.mjs uses `git ls-files -z` (non-ASCII names were skipped), JSON errors no longer echo file contents, WARN for unscanned files; backup.mjs refuses a missing OneDrive and always bundles this repo.

## Earlier: SAFO + Internal Arguments integration (2026-10-24, cloud thread)

- **Done:** ported role rules from Department of Internal Arguments into `ROSTER` and `contract()` in `src/mission.ts`, `FOCUS.security` in `src/pipeline.ts`, and `AGENTS.md`. There is a new `reviewer` sub-agent, SENTINEL's review mode.
- **Added:** the outcomes log `<repo>/.paddock/gideon-outcomes.jsonl` (`src/outcomes.ts`, `src/outlog.ts`) and a warn-only dispatch check (SAFO ideas, no SAFO code). Also `npm test` (node --test, no new deps) and `tests/outcomes.test.ts` (16 tests).
- **Verified in a cloud copy:** `npm test` exit 0 (16/16), `npx tsc --noEmit` exit 0, `npm run build` exit 0. An independent reviewer found 1 blocking and 3 important issues; all are fixed with tests.
- **Stage C (PC, 2026-10-24):** run 3 on `pipe-test` was VERIFIED end to end. It wrote 3 dispatch rows and 1 mission row, 0 warnings, and the run log plus a vault copy. tester EXIT=0, reviewer pass, 219k tokens, 12 min. The cross-family CRITIC gave APPROVE (weak). Details: `docs/integrations/stage-c-2026-10-24.md`.
- **Prompt fixes in source, not built:** no `cd` or chaining; no `bash -c` or `echo`, and no error means exit 0; reviewer edge-case checks go into tests.
- **Defects open:** a restored console with no live Claude gets the task typed into cmd.exe; a Mission whose orchestrator died stays "working" until Stop plus a native confirmation. The TKNL OS stray mission is still "starting".
- **Status, decisions and rollback:** `docs/integrations/safo-doia-status.md`. Assessment: `docs/integrations/safo-doia-assessment.md`. Backup of the pre-change files: `.paddock/backup-integration-2026-10-24/`.
- **Do not re-investigate:**
  - SAFO board modes mutate GitHub by default.
  - `safo hooks install` rewrites `~/.claude/settings.json`.
  - DoIA's generated agents pin models and must not be installed next to `ROSTER`.
  - `ROSTER` strings must not contain `"` or `| & < > ^ %`, because they go through cmd.exe.
- **Next:**
  1. Build and install the prompt fixes, then rerun a pipe-test task and check it hits no permission prompts.
  2. Fix the two Mission defects, and stop the TKNL OS stray mission.
  3. A private GitHub repo, then the first commit.
- **SAFO audit DROPPED (2026-10-25):** safo 0.1.2 installs but crashes on import on native Windows (`fcntl`, then `os.O_DIRECTORY` in `safo/trust.py`); not patched, and the user chose no WSL. SAFO stays ideas only; the board YAML was never validated. Details in `docs/integrations/safo-doia-status.md`.

## Objective

Paddock is a Windows-native "Symvibe alternative with all the functions" (the user's goal). It is an infinite canvas of real terminals and AI agents per project. An always-on orchestrator (the Mission node) picks the model per task, manages workers and tools, and spends as few tokens as possible.

Current work: the review pipeline (spec, build, four reviews, approve, local merge) and the use of free or local models inside it.

## Verified accomplishments

All items are VERIFIED unless marked. The results come from the 2026-10-24 orchestrator brief. SCRIBE did not re-run them.

- **0.9.4:** review pipeline wired (node kind, rail, menu and palette entries, CSS). `http_post_json` takes `timeout_secs`. Ollama models appear in the spawn menu. "Use Ollama (local)" planner preset. Mission 4-hour session clock. Feasibility rule. Markdown run logs go to `<repo>/.paddock/runs` and `<vault>/Gideon/Runs`. Settings Limits (maxWorkers 4, maxRetries 2).
- **0.9.4 NVIDIA model router:** `src/router.ts`; Rust `nvidia_key` and `nvidia_post`; `paddock llm light|general|strong`; 35 calls/min budget; `llm-usage.jsonl`; free fallback `local:qwen3.5:2b`.
- **0.9.5:** Mission orchestrator GIDEON runs on `claude-opus-5-5`. The `paddock` shell CLI prints via Node (python3 is only a Store stub on this machine). Skills must be drafted in `~/.claude/skill-proposals`.
- **0.9.6:** a permission prompt sets Mission to "needs you". The session clock pauses while waiting and never types into a prompt. Mission sub-agents may run `npx tsc`, `npm test`, `npm run build`, and `git diff/status/log` without a prompt. The pipeline builder may `git add`/`commit` and run tests in its worktree.
- **0.9.7:** the pipeline also detects the builder's `@@DONE` from its 1 s tick. The turn-end event was missed once; the root cause is not found. Closing a project now saves.
- **Delegation test:** GIDEON (claude-opus-5-5) delegated to Explore and tester (claude-haiku-5-5), coder (claude-sonnet-5-5), and NVIDIA nemotron-3.5-lightning via `paddock llm`. All ran; `tsc` PASS. GIDEON's own closing table was never written (the old clock stopped it).
- **Pipeline end to end:** project `C:\Users\user\paddock-tests\pipe-test` (throwaway; it is also a 5th board in Paddock). Spec by NVIDIA super-vl, builder Sonnet, reviews by security super-vl / UX sonnet / UI lightning / code sonnet, approver super-vl. All verdicts passed, the change was approved and merged locally (commit 51993f2), `npm test` ran OK, and the worktree was removed. The UX and code reviews ran through `claude -p --model sonnet`; the exact model id was not captured (UNVERIFIED).
- **NVIDIA live latency:** lightning ~1.4–6 s; super-vl ~1–18 s; gpt-oss-20b ~40 s. deepseek-v4.1-flash and glm-5.3-flash timed out at 60 s and are disabled.
- **Data safety (from 0.9.3):** every save also writes `%USERPROFILE%\.paddock\boards-<day>.json`, keeping the last 14. `load_state` restores the newest copy if `boards.json` is missing.

## Files changed

- Code changes in 0.9.4–0.9.7 (from the orchestrator brief, not re-diffed by SCRIBE): `src/pipeline.ts`, `src/router.ts` (new), `src/mission.ts`, `src/main.ts`, `src/types.ts`, `src/styles.css`, `index.html`, `src-tauri/src/extras.rs`, `src-tauri/src/lib.rs`, `src-tauri/tauri.conf.json`.
- Runtime files: `llm-usage.jsonl`, `.paddock/runs`, `%USERPROFILE%\.paddock\`.
- This SCRIBE pass: `C:\Users\user\gideon\HANDOFF.md` (rewritten), `C:\Users\user\gideon\AGENTS.md` (one boundary line changed), `C:\Users\user\Documents\Obsidian Vault\Gideon\Handoff.md` (rewritten). No code, no `src/`, no `~/.claude` files touched.
- The repo has no commits. Everything is untracked, as in the start-of-session git status.

## Verification

- Build, typecheck, and test runs by SCRIBE: NOT RUN (docs-only task).
- The pipeline and install results above: VERIFIED by the orchestrator's brief, not re-checked here.
- Read-back of the three edited files: done after each write (see the SCRIBE report).

## Architecture and decisions

- **Stack:** Tauri 2 with a Rust core, xterm.js, vanilla TypeScript and Vite. There is no React; the user agreed to stay on Tauri.
- **Mission node:** one always-on orchestrator chat per project. It runs Claude Code on `claude-opus-5-5` (changed from Sonnet in 0.9.5). Ponytail and caveman skill text is embedded in its system prompt. A task is sent once and is acknowledged by any hook event. The node returns to "ready" after `@@DONE`. Sub-agent cards and the token meter come from transcripts. The roster is `ROSTER` in `src/mission.ts`.
- **Sub-agents:** built-in via `--agents`: Explore (haiku), quick-edit (haiku), coder (sonnet), tester (haiku), architect (opus).
- **Visible workers:** `paddock worker <agent> --model M "<brief>"`, plus `check --wait 25`, `reply`, `stop`, `done`, `ask`.
- **Free text-only models:** NVIDIA via `paddock llm light|general|strong`. These are not Claude sub-agents: no files, no tools. Never send secrets.
- **Review pipeline (design):** spec, then a builder (a visible Claude Code console in worktree `<repo>/.paddock/worktrees/pipe-<id>` on branch `paddock/pipe-<id>`), then four reviews (security, UX, UI, code), then an approver. At most 2 rounds of rework. Merge is a local `git merge --no-ff`, never pushed. Auto-merge is a checkbox, default on.
- **Verdict format:** reviewers end with `{"verdict":"pass"|"changes","issues":[...]}`. The approver uses `"approve"|"human"`.
- **Local model calls:** a direct Ollama `/api/chat` call with `num_ctx` 16384, with the spec and diff truncated to 40k chars.
- **Session clock:** 4 hours. It pauses while a permission prompt waits.
- **Claude Code over Ollama does not work here.** Claude Code's ~60k-token system prompt does not fit Ollama's default 4096 context, and the run hung. Local models only work through direct calls with a compact prompt.
- **Feasibility rule:** a task that cannot fit the 4-hour session is flagged before it starts.

## Agents and models

| Role | Model or route | Status |
|---|---|---|
| GIDEON (Mission orchestrator) | claude-opus-5-5 | VERIFIED (0.9.5, Claude Code 2.1.310) |
| Explore, tester | claude-haiku-5-5 | VERIFIED (delegation test) |
| coder, builder, UX and code reviewers | claude-sonnet-5-5 (UX/code: `claude -p --model sonnet`) | VERIFIED; exact review id UNVERIFIED |
| Spec, security and approver (pipeline test) | NVIDIA nemotron-3.5-super-vl | VERIFIED in pipe-test |
| UI reviewer (pipeline test) | NVIDIA nemotron-3.5-lightning | VERIFIED in pipe-test |
| Local | Ollama 0.40.6 at `http://localhost:11434`: qwen3.8:27b, gemma4:12b, gemma4:e2b, qwen3.5:2b, deepseek-r1:1.5b | Not reachable during the pipeline test |

The GIDEON team roster (ATLAS, FORGE, ORACLE, SHERLOCK, SENTINEL, AEGIS, SCRIBE, CRITIC, DISPATCH, VECTOR, PHOENIX) is in `C:\Users\user\gideon\AGENTS.md`. Those names are documentation. Paddock does not enforce them.

## Skills

- ponytail and caveman are always on for the Mission orchestrator (embedded in its prompt).
- Skill proposals are drafted only in `~/.claude/skill-proposals/`. Only the user approves them. Skills in `~/.claude/skills` and enabled plugins auto-load, so drafts must not live there.
- Foundation: `~/.claude/FOUNDATION.md` is imported by `~/.claude/CLAUDE.md` (user-approved). `AGENTS.md` and `CLAUDE.md` are active at the repo root.
- The skill-guard hook was handed to the separate session "Set up Opus orchestrator and sub-agents", which owns `~/.claude`. Its status is UNVERIFIED from here.

## Outstanding work

- Ollama was not reachable during the pipeline test, so local models were not offered in the pickers. Local reviewer routing is untested in practice.
- The cause of the missed turn-end event is not found. The `@@DONE` tick in 0.9.7 is a workaround, not a root cause.
- Floors, templates, WSL, role library ("Brief the agent"), structured handoffs, marquee delete, voice toggles, and launching a WSL terminal are still untested.
- The repo has no commits.
- A Graphify graph for Paddock is not built.
- The TKNL OS board was rebuilt from an old copy after a data loss. Mission history and chat sessions before 2026-10-20 are gone from the board. The Claude transcripts still exist in `~/.claude/projects`.

## Key Constraints

- **User preferences:**
  - GIDEON orchestrator on Opus (0.9.5 decision; replaces the earlier Sonnet orchestrator). Sub-agents may use any model.
  - Fewer tokens per mission.
  - Ponytail and caveman always on for the orchestrator.
  - TKNL OS palette: `#0a0a0a` / `#131313`, coral `#e8604d`, teal `#2bbcb3`, green `#6db86d`, gold `#e8b048`, red `#d94545`, blue `#5a8fd4`. Geist and JetBrains Mono.
  - Paddock opens on Home with project cards. The sidebar lists projects.
- **The user tests the Desktop installer copy.** Always replace it and remove stale ones.
- **Never commit** unless asked.
- **Merges are local and never pushed.** Auto-merge only where the user's diagram asks for it (pipeline approver).
- **Command palette is Ctrl+Shift+P,** not Ctrl+K (shells use Ctrl+K and Ctrl+P).
- **Permission rule:** the orchestrator may not type into a permission prompt. The clock pauses instead.

## Windows quirks

- Agents launch through `app_data/launch/<id>.cmd` via cmd.exe. Plain shells use the Shell setting. PowerShell 5.1 mangles `--agents` JSON, so do not pass it directly.
- `where.exe` detects CLIs. Only Claude Code is installed (no codex or gemini).
- French locale: format times manually as `HH:MM`, not with `toLocaleTimeString`.
- `window.prompt` is unreliable. Use `askText()` in `main.ts`.
- `python3` is a Store stub. Use Node for CLI output.
- Machine RAM is often at 98%. Ask the user to close AutoCAD LT or Brave before builds if free commit is under ~3 GB. Check it first with `(Get-CimInstance Win32_OperatingSystem).FreeVirtualMemory`. About 3 GB free is enough.
- PowerShell calls often hang past 120 s under memory pressure. Prefer Bash for installs and launches.
- Launch the app with `(WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9333 "$LOCALAPPDATA/Gideon/gideon.exe" >/dev/null 2>&1 &)`.

## Install wipes data (lesson, keep)

- **What happened:** running the NSIS installer from Git Bash with `"$I" /S` or `/S /UPDATE` made MSYS path conversion rewrite the flags. The installer ran its normal wizard. Its upgrade path uninstalls first and runs `RmDir /r "$APPDATA\com.paddock.app"`. That deleted `boards.json` and every backup kept in that folder (twice).
- **Rule:** install with `MSYS_NO_PATHCONV=1 "<setup.exe>" /S /UPDATE`, or from PowerShell or cmd.
- **Safe install order (used for 0.9.4–0.9.7):**
  1. Back up the boards and app data (appdata backups go to `%USERPROFILE%\.paddock\appdata-*`).
  2. `taskkill //F //IM paddock.exe`.
  3. `MSYS_NO_PATHCONV=1 "<setup.exe>" /S /UPDATE`.
  4. Check the board count (it should be 5 now, including pipe-test).
  5. Copy the installer to the Desktop and delete the older one.
- **Never keep backups only inside app data.** Backups live in `%USERPROFILE%\.paddock\`.

## Patch and editing lessons

- Do not patch with inline Python heredocs. Bash heredocs break on quotes and backticks, and non-raw Python strings turn `\n` into real newlines, so `assert a in t` search text misses.
- Write patch scripts with the Write tool and use `r'''...'''` raw strings, or edit with the Edit tool.

## CDP test helpers

- Helpers: `cdp.mjs` (`node cdp.mjs '<js expr>' [shot.png]` or `@file.js`) and `cdplog.mjs`. They connect to `http://127.0.0.1:9333`.
- Location: `C:\Users\user\AppData\Local\Temp\claude\C--Users-m-ahmed\29366b69-15b0-4050-b19c-0e0f83342a52\scratchpad\`. This is a session scratchpad and may be gone. If it is missing, rewrite the helpers. Do not assume they exist.

## What has been tried

### Installing from Git Bash with `"$I" /S` or `/S /UPDATE`
- Failed: MSYS path conversion rewrote the flags, and the wizard wiped app data. Fix: `MSYS_NO_PATHCONV=1`, or run from PowerShell or cmd.

### Patching `main.ts` with inline Python heredocs
- Failed: quoting and newline escapes broke the match. Fix: write the patch with the Write tool, or use Edit.

### Claude Code as the harness over Ollama
- Failed: the ~60k-token system prompt exceeds Ollama's default 4096 context. It never answered within 240 s on this machine (RAM 85–98% used). Local models work only through direct calls (`/api/chat`, `options.num_ctx: 16384`).

### PowerShell tool calls for installs
- Failed: `Start-Process` installs finished hours later and killed the running Paddock. Prefer Bash: `(... "$LOCALAPPDATA/Paddock/paddock.exe" >/dev/null 2>&1 &)`.

### Builds failing with `memory allocation of 21596019 bytes failed`
- Failed: the Windows commit limit was exhausted (AutoCAD LT, Brave, many cmd.exe). Close apps when asked, and check free commit first.

### Fixed bugs (do not reintroduce)
- Mission resent the task every second until it saw "busy". Fixed: the deliver branch runs only in `status === "starting"`, and any hook event acks.
- The task box lost focus on every 10 s re-render. Fixed: `render()` preserves the focused `.orchTask` and its selection.
- Inherited `CLAUDE_CODE_*` env vars broke transcripts. Fixed: they are stripped in `pty_spawn`.
- PowerShell 5.1 mangled `--agents` JSON. Fixed: agents launch through a `.cmd` file via cmd.exe.

## Next actions

1. Decide whether to delete the `pipe-test` board and `C:\Users\user\paddock-tests\pipe-test` (the user's call).
2. Investigate the missed turn-end event (`@@DONE`) for a root cause.
3. Get Ollama reachable for the pipeline (check `http://localhost:11434`) and test a local reviewer.
4. Test the untested features (floors, templates, WSL, role library, handoffs).
5. Capture the exact model id for the UX and code reviews in `claude -p`.
6. Build a Graphify graph for Paddock.
7. Decide on the first commit (only when the user asks).

## Memory pointers

- claude-mem searches worth re-running: `paddock pipeline ollama`, `paddock install wipes boards.json`, `paddock mission resend loop`.
- Memory files: `C:\Users\user\.claude\projects\C--Users-m-ahmed\memory\paddock-purpose.md` and `paddock-install-wipes-data.md`.

### 0.9.35 live tests (2026-11-06, installed)
- Fixed: Change folder could never be used, because GIDEON auto-restarts on the project page and the move refused while consoles ran. Now it stops them, repoints, recopies transcripts, and GIDEON resumes in the new folder. Real dialog run NOT RUN yet after the fix.
- Fixed: a task given while GIDEON's console was dead and its board off screen waited 90 s and failed ("did not get this task"). A pending task now wakes the console.
- Verified live on trust-test: a Bash task ran and reported (42); an AskUserQuestion task showed "GIDEON needs you in its console", posted "The orchestrator is waiting for you" in Chat and raised the bell.
- OPEN DEFECT: after the question was answered (color.txt written), the row stayed "needs you" for 60 s+. The needs-you to running step (`mission.ts` near line 410) only fires if the console is seen busy, and the turn-end check only acts on "running". Fix next.
- NOT RUN: Git tab, connector/plugin controls and file editor from the "Bring Claude desktop features" thread (in 0.9.35, uncommitted, not checked); real-mouse drag; Move to Claude app on a running console; mic; Opus takeover after a Claude limit.

### 0.9.36-0.9.37 live tests (2026-11-07, installed as 0.9.37)
- Fixed: a finished GIDEON task left its console card on "needs" with a ring, because the "Mission done" notification marks the card after `settle` cleared it; `settle` now runs after `notify` (`mission.ts`). A mission orchestrator's Stop hook no longer marks its card "needs" either (`main.ts`). Verified: card idle, no ring, after a real task.
- Fixed: connector/plugin controls refused every real name (`/^[w.@:/-]+$/` was missing its backslash, `agents.ts`).
- Verified live: Change folder end to end through the real dialogs on trust-test (boards, chat, transcripts and snapshot; GIDEON then did a task in the new folder); Git tab status, log, commit, push error on a throwaway repo; file editor edit, save and Markdown preview; plugin toggle confirm (cancelled); Code tab plan mode with Approve plan and start; Changes panel with per-file diff; All projects session list opening another project's session; real-mouse drag (moved exactly 150,60); Move to Claude app's "Stop and move" dialog on a running console (cancelled).
- Install note: a force-killed Gideon with live consoles made the NSIS update fail with rc 2. Close Gideon cleanly first (answer its quit dialog), then install.
- Not run: removing a real MCP server (classifier-blocked, needs the maintainer), the import into the Claude app on a running console, mic, Opus takeover after a real Claude limit.
- Known small issue: each new GIDEON session leaves the old console card on the board (GIDEON, GIDEON 2, GIDEON 3).

### 0.9.38 (2026-11-07, installed)
- A new GIDEON session now removes the old console card (`drop` on the mission host); leftover old GIDEON cards are cleared at startup. Verified: one GIDEON card per board (pipe-test had 3, trust-test 2, tknl-os 1 extra).
- Fixed: connector and plugin changes ran `claude` in Gideon's own folder, so removing a project-scope MCP server failed ("No MCP server named ... in .mcp.json"). They now run in the project's folder. Verified live: a dummy server added to trust-test was removed through the Agents studio; the user's real servers were untouched.
- Verified live: Code tab Split view shows a second project's Code pane beside the first (trust-test and Paddock side by side, each with its own session list).
- Closing Gideon from a script: `taskkill` without /F sometimes does nothing; posting WM_CLOSE to the "Tauri Window" works and runs the normal quit (and its dialog when consoles run).
