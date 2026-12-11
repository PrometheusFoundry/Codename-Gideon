# Integration assessment — claude-code-router (CCR)

- Source: https://github.com/musistudio/claude-code-router, cloned read-only at `C:\Users\m.ahmed\ext\claude-code-router`, commit `6b6ca0c` (package.json version 3.1.6, last commit 2026-11-21), MIT. No code was installed or run.
- Decided: **INTEGRATE BY REFERENCE (do not install).** Gideon already has the one thing CCR would add (a local Anthropic-compatible proxy for Haiku and free-mode traffic). Native Claude Code settings cover the rest.
- Status: source read only (VERIFIED by file reads below). Behaviour at runtime: NOT RUN.

## What it is
v3.1.x is a rewrite: a local gateway (core, CLI, Electron, web UI) with per-agent "profiles", not the old single `config.json` router. Targets Claude Code and Codex.

## Findings (file evidence under `packages/`)
1. **Mechanism.** Env-based proxy. `core/src/agents/claude-code/environment.ts:1-63` builds `ANTHROPIC_MODEL` and `ANTHROPIC_DEFAULT_{FABLE,OPUS,SONNET,HAIKU}_MODEL` for the launched process. Profiles use a managed per-profile Claude config dir via `CLAUDE_CONFIG_DIR` (`agents/claude-code/config-home.ts:5-18`; `profiles/service.ts:988`) and copy `settings.json` into it (`agents/codex/cli-middleware-runtime.ts:6842`), so the global `~/.claude/settings.json` is not the write target by design. `grep statusLine` over all packages: no matches, so the statusLine bridge is not touched. Not exercised at runtime, so UNVERIFIED that no install path writes global files.
2. **Routing.** Rule engine, policy engine, user route scripts run in a worker (`routing/route-script-runtime.ts`, `route-script-worker.ts`), sources `builtin|custom|default|profile|rule|subagent` (`routing/contracts.ts:4`). Sub-agent traffic can be routed to other models. **Red flag, steering:** `gateway/claude-code-router-plugin.ts:768-790` injects text into the Agent/Task tool description and prompt ("the prompt parameter MUST start with `<CCR-SUBAGENT-MODEL>Provider/model</CCR-SUBAGENT-MODEL>`"), then strips the tag. That is prompt injection to make Claude choose models. It also injects a "ToolHub" system instruction (`:~800`).
3. **Orchestrator or transport?** Both. The proxy part is a transport. The sub-agent tag and ToolHub injection make the model pick routes, which AGENTS.md "Third-party tools" treats as a second orchestrator. Rejected as installed; the pure transport/rule part alone would be acceptable.
4. **Security.** Default host `127.0.0.1` (`config/default-config.ts:32,108,198`); gateway API keys (`APIKEYS`, `config/config.ts:258-268`) and config persisted in SQLite (`replacePersistedConfigSnapshot`, `:348`). Provider keys stored by the app, not environment-only, which conflicts with the Gideon rule that `NVIDIA_API_KEY` comes from the environment only. Telemetry: grep found only a Codex `--analytics-default-enabled` argument (`cli-middleware-runtime.ts:321`); other telemetry NOT RUN-checked. Large dependency surface (Electron, UI, Docker, workspaces, Node >=22). Pin would be commit `6b6ca0c`.
5. **ToS and compat.** Routing to non-Anthropic models is a user choice, not a ToS issue by itself. Risks: tool-use, MCP and `cache_control` translation differences. Prompt caching is handled in several places (`gateway/core-runtime/responses-session-affinity.ts`, `plugins/built-ins/openrouter-discount-provider-router.ts`), but cache loss on translated routes could raise cost; not measured.

## Gideon overlap
`src-tauri/src/freeproxy.rs` already translates `/v1/messages` for Haiku to the NVIDIA light model, forwards everything else to `api.anthropic.com` unchanged, no redirects, no header logging (`docs/free-mode.md:7,46`). Same capability, smaller, audited, keys in Rust only.

## Native alternative (names VERIFIED on code.claude.com/docs/en/model-config, first 100k chars read)
- `model` setting, alias `opusplan` (Opus plans, Sonnet executes).
- `CLAUDE_CODE_SUBAGENT_MODEL`, `ANTHROPIC_DEFAULT_{HAIKU,SONNET,OPUS}_MODEL` env.
- Per-agent `model:` frontmatter (already used in `~/.claude/agents/`).

## Verdict
INTEGRATE BY REFERENCE only. Do not install CCR. Use native settings and the existing `freeproxy.rs`. If a feature is wanted (route scripts), port the idea into `src/router.ts`. Revisit only if a transport-only mode with no prompt injection and env-only keys appears.
