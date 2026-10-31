# Free mode: Gideon without Claude

Decision (the maintainer, 2026-10-31): Opus is the main model, Qwen on this PC is second, NVIDIA is third. When Claude returns, the same session goes back to Opus.

## How it works

- `src-tauri/src/freeproxy.rs` turns Anthropic `/v1/messages` calls into local Ollama or NVIDIA chat calls, on the local API's port and token. Consoles keep their tools, hooks, permission prompts and sub-agents, because they are still Claude Code.
- `src/router.ts` decides. `claudeDown` reads Claude Code's own failure lines, `failover` turns free mode on, and `free_mode` makes every `claude` started from then on use the translator. Settings: "Free models only", and failover on or off.
- `src/mission.ts` restarts GIDEON on the same session with the task. The transcript carries over both ways. Other running consoles stay as they are until restarted; new ones follow the mode.
- The way back: `claude_probe`, one tiny Haiku call at 5, 10 and 20 minutes, then every 30. When it answers, GIDEON moves at the next quiet moment, never mid-turn or into a prompt, and is told to check the free models' work against files and tests. A finished mission is resumed once for that.
- Each request tries Qwen, then the NVIDIA model for its tier (haiku light, sonnet general, opus and fable strong). Any Qwen error, a timeout after 120 s, or a reply that ignores its tools moves that request to NVIDIA. With NVIDIA out, Qwen's reply stands. The bell shows each model in use.
- Qwen gets a short prompt (6 tools, about 2,000 to 3,000 tokens, 8192 context, then 4096 if the load crashes), so it has no sub-agents, skills or GIDEON contract.

## What was tested (dev copy, identifier `com.gideon.devtest`, 2026-10-31)

| Check | Result |
|---|---|
| Fake Claude refuses: GIDEON moves to free models | VERIFIED, about 35 s (from the 4th retry) |
| Real expired CLI login: "Login expired" moves GIDEON | VERIFIED |
| NVIDIA nemotron lightning: fix a bug, run the test | VERIFIED, 7 calls, about 2 s each, 30k-token prompts |
| Claude returns: same session resumes and reviews | VERIFIED with a stand-in (minimax behind the fake URL): it found the wrong diagnosis and fixed it |
| Real Opus resuming a mixed session | NOT RUN, the CLI login is expired |
| Qwen error or missing model moves to NVIDIA | VERIFIED |
| NVIDIA broken: Qwen's reply stands | VERIFIED on one text reply |
| Qwen out of memory on a real load | NOT RUN (same path as any Ollama error; the retry at 4096 has no live test) |

## Limits of qwen3.5:0.8b

Fast (about 1 s per call) but it cannot be trusted with work. On a one-line bug: 3 runs printed a command as text and changed nothing; a mission run diagnosed the wrong function and changed nothing; another mission run read the file, ran shell commands and ended as done with the test still failing. Because of that, a report from a free model is labelled as unchecked. Reporting done with a failing test is not caught until Claude returns.

Claude Code still sends about 30k tokens per NVIDIA call, and NVIDIA's free tier answers 429 to bursts, so expect 1 to 2 minutes for a small fix and slow going in parallel.
