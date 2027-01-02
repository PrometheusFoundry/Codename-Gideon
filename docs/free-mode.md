# Free mode: Gideon without Claude

Decision (the maintainer, 2026-10-31): Opus is the main model, Qwen on this local machine is second, NVIDIA is third. When Claude returns, the same session goes back to Opus.

## How it works

- `src-tauri/src/freeproxy.rs` turns Anthropic `/v1/messages` calls into local model server or NVIDIA chat calls, on the local API's port and token. Consoles keep their tools, hooks, permission prompts and sub-agents, because they are still Claude Code.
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
| Real Opus resuming a mixed session | VERIFIED: it read the session, including the free models' tool calls, and answered |
| Saved "Free models only" after a restart | VERIFIED after a fix: 7 turns, 0 on Claude. Before the fix the panel said free while real Opus ran |
| Qwen error or missing model moves to NVIDIA | VERIFIED |
| NVIDIA broken: Qwen's reply stands | VERIFIED on one text reply |
| Qwen crashing for real (llama-server terminated, with other work on the local machine) | VERIFIED: each request moved to NVIDIA and the mission finished |
| Qwen repeating itself moves to NVIDIA | Unit test only |

## Limits of qwen3.5:0.8b

Results before a fix on 2026-10-31 (Claude Code's hook text was reaching it as the user's words) are not a fair measure, so these are the runs after it.

| Test | qwen3.5:0.8b | qwen3.5:2b |
|---|---|---|
| One-line bug through the real CLI, 5 runs | 5 of 5, about 21 s | 3 of 5, 2 timed out at 150 s |
| Three small tasks with a bare tool loop, 6 runs | 3 of 6 | 3 of 6, about 3 times slower |

the maintainer's order keeps 0.8b: the larger model did not do better. `qwen3.5:2b` stays installed, unused.

It handles one small, clear step. A full mission run fixed the bug, then repeated the same Write and Bash calls for minutes without finishing, so a call already made twice now moves that request to NVIDIA. Treat its reports as unchecked until Claude returns: the status panel labels them so. Real work in free mode is mostly NVIDIA's.

Claude Code still sends about 30k tokens per NVIDIA call, and NVIDIA's free tier answers 429 to bursts, so expect 1 to 2 minutes for a small fix and slow going in parallel.

## Hybrid: Haiku on NVIDIA

Setting "Run Haiku agents on the free NVIDIA light model" (`haikuOnNvidia`, default on). With free mode off and the Light route an `nv:` model, `claude` processes Gideon starts get only `ANTHROPIC_BASE_URL` pointed at the local proxy; the CLI keeps sending its own login. In `freeproxy.rs` a `POST /v1/messages` for a Haiku model is translated to the Light NVIDIA model exactly as in free mode, and logged to `llm-usage.jsonl` like any NVIDIA call. If NVIDIA fails, or for any other call (Sonnet, Opus, `count_tokens`, anything else), the request is forwarded unchanged to the fixed host `https://api.anthropic.com` and the answer streams back. Request headers are copied except Host, Content-Length, Connection and hop-by-hop ones; no header value is logged or stored; redirects are not followed. Local Qwen is not used in hybrid. Processes already running keep the environment they started with.
