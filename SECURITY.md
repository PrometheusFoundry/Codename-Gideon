# Security

This file describes what Gideon protects, where its trust boundaries are, which permission rules apply today, and which gaps are known. It describes the code as it is. Open gaps are marked as open. Backlog IDs (B1, B5, B7) refer to the master audit of 2026-10-25.

## Assets

| Asset | Where it lives | Notes |
|---|---|---|
| NVIDIA API key | `NVIDIA_API_KEY` in the Windows user environment | Read only by the Rust core (`src-tauri/src/extras.rs`). Never sent to the webview. Error text has the key replaced with `[key]`. |
| Planner key | `plannerKey` in board settings, saved in `boards.json` | Stored in plaintext. Open gap B5. |
| Boards and backups | `boards.json` in the app data folder (`%APPDATA%\com.paddock.app`). Install backups go to `%USERPROFILE%\.paddock`. `npm run backup` writes bundles to `OneDrive\Backups\Codename-Gideon`. | Boards hold settings, the planner key and saved terminal scrollback. |
| Repos and worktrees | The projects the user opens, and the git worktrees that pipelines and team runs create | Agents write here. Merges are local. Nothing is pushed. |
| Local API token | `api.json` in the app data folder, and `PADDOCK_API` in each console's environment | Whoever holds it can spawn, send to and stop consoles. Open gap B7. |
| Claude Code sign-in | Inside the `claude` CLI, under its own config folder | Gideon does not copy or store it. The AI agent setup dialog says the sign-in stays inside each CLI. |

## Trust boundaries

1. **Webview and Rust commands.** The webview is the UI. `withGlobalTauri` is `true` and the CSP is `null` (`src-tauri/tauri.conf.json`), so page script can call Rust commands directly. The capability file (`src-tauri/capabilities/default.json`) grants only core, dialog and notification permissions. It does not restrict Gideon's own commands. Several of them accept arbitrary paths, programs or URLs: `run_cmd`, `run_stream`, `pty_spawn`, `read_text`, `write_file`, `remove_file`, `make_dir`, `list_dir`, `list_files` and `http_post_json`. `nvidia_post` is the narrowest: it uses a fixed host and a path allowlist.
2. **Consoles and agents versus the local API.** The local API listens on 127.0.0.1 and needs the token in its URL path. Every console receives the URL through `PADDOCK_API`. An agent that holds it can spawn, send to and stop other consoles. Spawned consoles inherit the global auto-approve setting if it is on.
3. **External content is untrusted.** This covers web nodes (iframes), rendered markdown and SVG, the Graphify viewer, model output and repository files. Markdown and SVG are sanitized with DOMPurify (`src/studios.ts`). Sanitizing does not make content safe to act on. Content from these sources does not grant permission. Model output is data. The one place a model verdict acts as approval is the pipeline merge gate, described below.

## Permission tiers

The five tiers come from the GIDEON master plan: 1 read approved docs and permitted files, 2 analyze, plan and propose changes, 3 modify project files and run approved tests, 4 install dependencies, change configuration or reach external services, 5 delete important data, expose secrets, publish externally or other consequential actions. The table records what the code does for each.

| Tier | What Gideon does today |
|---|---|
| 1 | Allowed. Claude Code reads files without a prompt; Gideon adds no extra limit. |
| 2 | Allowed. Planning and proposals are model text; nothing runs from them without a tier 3+ step. |
| 3 | Mission consoles start Claude Code with `--permission-mode acceptEdits` by default. The user can pick `auto` or `default` instead. Pipeline builders run with `acceptEdits` and an `--allowedTools` list: `git add`, `git commit`, `git status`, `git diff`, `git log`, `npm test`, `npm run build` and `npx tsc`. The mission orchestrator pre-approves its checks in the same way: `npx tsc`, `npm test`, `npm run build`, `git diff`, `git status`, `git log` and the `gideon` CLI. |
| 4 | Not separated from tier 5. Claude Code's own permission prompts decide. Gideon shows "needs you" when it sees the prompt text, and it never types an answer into the prompt. |
| 5 | Not separated from tier 4. The audit lists installing dependencies, publishing and deleting as the actions at these tiers. Gideon does not distinguish them. |

**Global auto-approve.** This is off by default. When the user turns it on (after a confirmation), consoles started from then on get the CLI's own flag: `--dangerously-skip-permissions` for Claude Code, `--full-auto` for Codex and `--yolo` for Gemini CLI. Consoles already running are not changed.

## Approval rules in code

- **Pipeline merge gate.** `mergeDecision` in `src/approval.ts` returns "merge" only when the approver says `approve` with confidence that is not low, and every review in the final round says `pass`. Anything else goes to a human, with the reasons.
- **No test gate yet.** The pipeline records no test or gate exit code, so `mergeDecision` does not check one (`src/pipeline.ts`).
- **`autoMerge` defaults to on** (`src/pipeline.ts`). With it on, a merge decision merges without a click. With it off, the pipeline notifies the user and waits for the merge button. The decision recorded on 2026-10-25 keeps the default on.
- **Approval rows.** Every approver verdict writes an `approver` row. Every merge, hand-to-human and discard writes an `approval` row to `.paddock/gideon-outcomes.jsonl`. Rows are redacted and the log rotates to a new file at 1.5 MiB.
- **Model router.** A tier's model runs first. The fallback is one retry, and only to the free model in Settings (`routeFallback`), which must be an `nv:` or `local:` model. A Claude model is refused as a fallback. Auth and bad-model errors stop with an error and do not fall back. Transient, rate-limit and unknown errors fall back once (`src/router.ts`). A tier can be set to a Claude model. That call runs as `claude -p` on the user's Claude plan.
- **Session limit.** The 4-hour limit is measured on the wall clock from the start of the orchestrator session (`src/sessionclock.ts`). The steps are: assess at 3h, hand off at 3h15, warn at 3h30 if the handoff did not go in, and send ESC and mark the mission stopped at 3h45. The check runs in every active state (also while idle or waiting on a permission prompt), so the stop never waits. Once capped, Gideon sends nothing more to that console and refuses new tasks; restarting needs the user's confirmation, starts a new session and is recorded in the mission history (`src/mission.ts`).

## Known open gaps

1. **B1.** The CSP is `null` and `withGlobalTauri` is `true`. The custom commands listed above take unscoped input, so a script that reaches the webview can run programs, read and write files, and post data to a URL. Planned fix: a real CSP, command scopes limited to project roots and app data, a host allowlist for `http_post_json`, and a move off `withGlobalTauri`. Not done.
2. **B5.** The planner key is stored in plaintext in board settings. The planner's HTTP engine (`src/voice.ts`) sends the key through `http_post_json` and does not use the model router, so it can reach a paid endpoint. The default planner engine is `cli`, which does not use the key. Not done.
3. **B7.** The local API token is 16 hex characters from a standard hash seeded with the time (`src-tauri/src/extras.rs`). It is not generated by a CSPRNG. All consoles share one token, so any console can spawn, send to and stop any other. Per-console scopes are not built. Not done.
4. **No backlog ID (audit 14.2).** Redaction runs only on the outcomes log. Run logs, activity events, `llm-usage.jsonl` and saved scrollback are not redacted.
5. **No backlog ID (audit 15.d).** Gideon keeps no durable record of decisions made in Claude Code's permission prompts. Those answers are not in the outcomes log.
6. **B2, partly open.** A model's "approve" verdict merges without a click while `autoMerge` is on. The approver is a model.
7. **B3, partly open.** The session limit is a timer in the app's UI. It runs only while the app is open (an overdue session is caught on the next tick or the next send), and it sends ESC without killing the console, so the user can still type into it by hand. Pipeline and worker consoles have no limit.

## Key rotation

**NVIDIA key**

1. Set the new key as `NVIDIA_API_KEY` in the Windows user environment variables.
2. Restart Gideon. A running process keeps the environment it started with.
3. Check the new key with the test button in the Model router section of Settings.
4. Revoke the old key in the NVIDIA dashboard.

**Planner key.** Until B5 is done, replace the value in Settings, then revoke the old key with its provider.

Never paste keys into prompts, chat, files, commit messages or logs. If a key was pasted anywhere, treat it as exposed and rotate it.

## Reporting

A check that did not run is reported as NOT RUN, never as passed. The claims in this file describe the code. No automated security tests exist. The only security check is the secret scan in `npm run check`. See `TESTING.md` for what the tests cover.
