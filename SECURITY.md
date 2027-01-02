# Security

This file describes what Gideon protects, where its trust boundaries are, which permission rules apply today, and which gaps are known. It describes the code as it is. Open gaps are marked as open. Backlog IDs (B1, B5, B7) refer to the master audit of 2026-10-25.

## Assets

| Asset | Where it lives | Notes |
|---|---|---|
| NVIDIA API key | `GIDEON_GIDEON_NVIDIA_API_KEY` in the Windows user environment | Read only by the Rust core (`src-tauri/src/extras.rs`). Never sent to the webview. Error text has the key replaced with `[key]`. Gideon removes `GIDEON_GIDEON_NVIDIA_API_KEY` from the environment of the consoles and child commands it starts (0.9.49, 2026-11-16); before this change the key was inherited by them. Residual: a process running as the same user can still read a key stored in the user environment from the registry. |
| Planner key | `plannerKey` in board settings, saved in `boards.json` | Stored in plaintext. Open gap B5. |
| Boards and backups | `boards.json` in the app data folder (`%APPDATA%\com.paddock.app`). Install backups go to `%USERPROFILE%\.paddock`. `npm run backup` writes bundles to `OneDrive\Backups\Codename-Gideon`. | Boards hold settings, the planner key and saved terminal scrollback. |
| Repos and worktrees | The projects the user opens, and the git worktrees that pipelines and team runs create | Agents write here. Merges are local. Nothing is pushed. |
| Local API token | `api.json` in the app data folder, and `PADDOCK_API` in each console's environment | 128 random bits from the OS (`getrandom`). Whoever holds it can spawn, send to and stop consoles. All consoles share one token (gap 3 below). |
| Claude Code sign-in | Inside the `claude` CLI, under its own config folder | Gideon does not copy or store it. The AI agent setup dialog says the sign-in stays inside each CLI. |

## Trust boundaries

1. **Webview and Rust commands.** The webview is the UI. Since 0.9.18 it runs under a CSP (`src-tauri/tauri.conf.json`): scripts only from the app, `blob:` and cdn.jsdelivr.net (the voice models' ONNX runtime), network only to the IPC bridge, Hugging Face and jsdelivr, and no plugins, `<base>` or form posts. `withGlobalTauri` is `false`. The capability file grants core, notifications, and only the `ask` and `message` dialogs.
   - **File commands** (`read_text`, `write_file`, `remove_file`, `make_dir`, `list_dir`, `list_files`) are limited in Rust (`src-tauri/src/scope.rs`, `extras.rs`) to: the board folders and vault named in `boards.json` when Gideon started, the app data folder, `~/.paddock`, `~/.claude`, `~/.codex`, the temp folder, and folders or files the user chose in a Rust dialog this session (`pick_folder`, `pick_save`, `new_project_dir`). The roots are a startup snapshot, so a webview `save_state` cannot widen them; a vault path changed in Settings applies after a restart. Each path is checked as written and as resolved on disk (symlinks and junctions). Credential files are refused anywhere: `.credentials.json`, `.codex/auth.json`, `.ssh`, `.gnupg`, `.aws`, `.azure`, SSH keys, `.pem`/`.pfx`/`.p12`/`.key`, `.npmrc`, `.netrc`, `.git-credentials`, `.pgpass` and `.env*` (not `.env.example`). Windows tricks are refused: alternate data streams (`file::$DATA`) and trailing dots or spaces. `~/.claude.json` has a read-only exception that returns only its MCP server lists. A new project folder is created and granted silently only inside an already allowed folder; anywhere else, or into a folder that already has files, Rust asks the user first.
   - **`http_post_json`** reaches only local model server (`localhost:11434`) or the https host of the planner URL as it was at startup. Redirects are not followed.
   - **Placed documents and Graphify pages** are served on Gideon's own `gdoc` protocol from the same allowed folders, with a `sandbox allow-scripts` CSP header, so they run scripts with no app origin. Only files under a `graphify-out` folder answer their fetches (CORS), so a placed document cannot read other files. Web nodes showing a URL keep their own sandbox.
   - **Still unrestricted:** `run_cmd`, `run_stream`, `pty_spawn` and `pty_write` run any program, and `~/.claude` (hooks in settings) and project `.git/hooks` are writable. So a script that reaches the webview can still run commands. The CSP is what keeps foreign script out; the scoping limits damage from a bug, not from a compromised webview (gap 1 below).
   - Model text that reaches a command line (model and agent names, `gideon html`, `browse` URLs, the Open button) passes `src/guard.ts` first: `safeToken`, `safeUrl`, `insideRoot`. `nvidia_post` uses a fixed host and a path allowlist.
2. **Consoles and agents versus the local API.** The local API listens on 127.0.0.1 and needs the token in its URL path. Every console receives the URL through `PADDOCK_API`. An agent that holds it can spawn, send to and stop other consoles. Spawned consoles inherit the global auto-approve setting if it is on.
3. **Free mode sends project content to the free models.** When GIDEON runs without Claude (`src-tauri/src/freeproxy.rs`), the whole conversation, including any file a tool read, goes to local model server first and to NVIDIA Build when local model server fails or a reply does nothing. NVIDIA's free-tier data terms are UNVERIFIED. It runs on the local API's token, the key stays in the Rust core, and Claude Code's own permission prompts still apply. A route that is not `nv:` or `local:` is skipped, so it can never fall to a paid model.
   - **Hybrid mode (0.9.49, 2026-11-16).** With `haikuOnNvidia` on (the default), a Haiku turn is sent with its conversation to the NVIDIA free tier only when every tool it carries is one of Read, Grep, Glob, LS, WebFetch, WebSearch or TodoWrite. Any other tool set goes to Anthropic. This applies to every project.
4. **External content is untrusted.** This covers web nodes (iframes), rendered markdown and SVG, the Graphify viewer, model output and repository files. Markdown and SVG are sanitized with DOMPurify (`src/studios.ts`). Sanitizing does not make content safe to act on. Content from these sources does not grant permission. Model output is data. The one place a model verdict acts as approval is the pipeline merge gate, described below.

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
- **`autoMerge` defaults to off** (`src/pipeline.ts`, changed with the user's approval on 2026-12-11; the 2026-10-25 decision had kept it on). With it off, the pipeline notifies the user and waits for the merge button. A pipeline saved with `autoMerge: true` keeps it, and with it on a merge decision merges without a click.
- **Approval rows.** Every approver verdict writes an `approver` row. Every merge, hand-to-human and discard writes an `approval` row to `.paddock/gideon-outcomes.jsonl`. Rows are redacted and the log rotates to a new file at 1.5 MiB.
- **Model router.** A tier's model runs first. The fallback is one retry, and only to the free model in Settings (`routeFallback`), which must be an `nv:` or `local:` model. A Claude model is refused as a fallback. Auth and bad-model errors stop with an error and do not fall back. Transient, rate-limit and unknown errors fall back once (`src/router.ts`). A tier can be set to a Claude model. That call runs as `claude -p` on the user's Claude plan.
- **Session limit.** The 4-hour limit is measured on the wall clock from the start of the orchestrator session (`src/sessionclock.ts`). The steps are: assess at 3h, hand off at 3h15, warn at 3h30 if the handoff did not go in, and send ESC and mark the mission stopped at 3h45. The check runs in every active state (also while idle or waiting on a permission prompt), so the stop never waits. Once capped, Gideon sends nothing more to that console and refuses new tasks; 1.5 s after the ESC the console process is killed. Restarting needs the user's confirmation, starts a new session and is recorded in the mission history (`src/mission.ts`). Since 0.9.18 the same 3h45 wall-clock limit kills pipeline builders (the run goes to the human stage), orchestrator workers (failed, no retry; measured per attempt) and API workers. The clock runs only while the app is open; an overdue console is caught on the next check.

- **Command guard (engineering layer).** With the engineering layer on, each Claude console loads a second `PreToolUse` hook for Bash and PowerShell. Gideon's local server decides in Rust and denies four things: recursive delete of a root or protected path, force push (also `--force-with-lease`), `git reset --hard` and `git clean -f` (`gideon-core/src/cmdguard.rs`, same vectors as `src/cmdguard.ts`). It fails closed on a malformed request, and is left off, with one notice, when Claude Code is older than 2.1.295 or its version is unknown. It re-reads the script of `bash|sh -c`, `cmd /c` and `powershell|pwsh -Command` to a depth of 3. The notice for a guard left off appears in the activity log on every console start that is affected. It covers Claude consoles only and reads command text only, so it stops mistakes, not a hostile agent. Gaps that remain: script files, variables, aliases and subshells are not read; known false blocks, left as they are: heredoc or other text that looks like a command, `rm -rf` of any folder inside `~/.claude`, and `rm -rf *`; an unbalanced quote can hide later commands. Home folders and drive roots given as absolute paths (`/c`, `D:\`, `C:\Users\name`, `/home/name`, `/Users/name`, with or without `\*`) count as protected roots; a folder below them does not. The guard skips `then`, `do`, `else`, `{`, `(`, `!`, `time`, `timeout N` and the sudo/env/nohup wrappers, joins backslash-newline continuations and drops unquoted `#` comments. If Gideon closes while a console is still running, that console's shell calls are refused (the guard fails closed). Tested on 2026-12-12 against a live Claude Code session through a temporary server; the route inside the app is not yet tested.

## Assurance page
The page only reads `.gea/evidence`. "Verify chains" runs the project's own `scripts/gea.mjs` through `run_cmd` (20 s limit) and only on a click, so opening a project or the page never executes repo code. Use it only for projects you trust.

## Known open gaps

1. **B1, partly open.** Done in 0.9.18: CSP, `withGlobalTauri` off, file scoping, the `http_post_json` allowlist, sandboxed documents. Open: `run_cmd`, `run_stream`, `pty_spawn` and `pty_write` accept any program, so the file scope is not a boundary against a compromised webview. The pipeline's verify step still runs a model-chosen shell command. Any http planner other than local model server (for example LM Studio on another port) is refused.
2. **B5.** The planner key is stored in plaintext in board settings. The planner's HTTP engine (`src/voice.ts`) sends the key through `http_post_json` and does not use the model router, so it can reach a paid endpoint. The default planner engine is `cli`, which does not use the key. Not done.
3. **B7, partly open.** The local API token is now random (128 bits). All consoles still share one token, so any console can spawn, send to and stop any other. Per-console scopes are not built.
4. **No backlog ID (audit 14.2).** Redaction runs only on the outcomes log. Run logs, activity events, `llm-usage.jsonl` and saved scrollback are not redacted.
5. **No backlog ID (audit 15.d).** Gideon keeps no durable record of decisions made in Claude Code's permission prompts. Those answers are not in the outcomes log.
6. **B2, partly open.** A model's "approve" verdict merges without a click while `autoMerge` is on (off by default since 2026-12-11). The approver is a model.
7. **B3, mostly closed.** The session limit is a timer in the app's UI and runs only while the app is open.
8. **Open (0.9.49, 2026-11-16).** The read-only exception for `~/.claude.json` still returns MCP server env and header values to the webview. The design AEGIS proposed is a Rust `write_mcp_config` command.
9. **Open (0.9.49, 2026-11-16).** Any process running as the same user can read the NVIDIA key through `reg query HKCU\Environment`. Closing this needs the key moved out of the user environment, for example into Windows Credential Manager.
10. **Open (0.9.49, 2026-11-16).** The local API can be held by a slow pre-auth connection, which holds a thread.
11. **Open (0.9.49, 2026-11-16).** The CSP allows all of cdn.jsdelivr.net, not only the voice models' ONNX runtime.
12. **Open (2026-12-15).** The pipeline's optional gate command (Data.gate, `src/gatecmd.ts`) runs through `run_cmd` in the run's worktree, outside any agent sandbox and with Gideon's rights. The command is the user's and refuses shell syntax, but the scripts it calls (for example `package.json` scripts) live in the worktree and the builder can change them. Off by default (empty). Use it only on trusted projects; reviewers see any script change in the diff.

## Key rotation

**NVIDIA key**

1. Set the new key as `GIDEON_GIDEON_NVIDIA_API_KEY` in the Windows user environment variables.
2. Restart Gideon. A running process keeps the environment it started with.
3. Check the new key with the test button in the Model router section of Settings.
4. Revoke the old key in the NVIDIA dashboard.

**Planner key.** Until B5 is done, replace the value in Settings, then revoke the old key with its provider.

Never paste keys into prompts, chat, files, commit messages or logs. If a key was pasted anywhere, treat it as exposed and rotate it.

## Reporting

A check that did not run is reported as NOT RUN, never as passed. The claims in this file describe the code. No automated security tests exist. The only security check is the secret scan in `npm run check`. See `TESTING.md` for what the tests cover.

## Remote Control (0.9.25)

With Agents > Show in the Claude app on (the default), Claude consoles join Remote Control, so anyone signed in to the Claude account can read and drive them from claude.ai/code or the phone, with that console's permission mode. Turn the setting off to keep consoles local. It does not apply on free models.

## GEA event hooks
`gea.mjs propose` writes a proposal file and nothing else; `decide` records a human decision and runs nothing. Details and guarantees: `docs/gea/hooks.md`.
