# Integration assessment — context-mode (mksglu/context-mode)

- Source: https://github.com/mksglu/context-mode, commit `7bafae0` (2026-12-19), npm `context-mode@2.2.22` (dist-tag `latest`; `plugins/claude-code/{server,hook,cli}.mjs` are byte-identical to the npm tarball, checked with `cmp`). Author Mert Koseoglu. Licence **Elastic License 2.0 (ELv2)**, source-available, not OSI open source.
- Decided: **INTEGRATE BY REFERENCE — MCP server only, hooks and skills withheld.** Registered project-scoped in `.mcp.json` as `npx -y context-mode@2.2.22 mcp --agent claude-code`. Same pattern as `bla`. Roster unchanged at 17; not a roster member.
- Status: static review of the repo, plus a live test of the hooks and the MCP server in a throwaway HOME on a cloud box (Node 24.24). NOT tested inside the Gideon app on the local machine (no live mission run, Windows untested).

## What it is
A "context window saver" for 11 coding agents. Nine MCP tools (`ctx_execute`, `ctx_batch`, `ctx_index`, `ctx_search`, `ctx_resume`, `ctx_stats`, `ctx_doctor`, `ctx_upgrade`, `ctx_purge`). The agent runs a command or script through `ctx_execute`; only what the code prints comes back, while the full output is indexed in a per-project SQLite/FTS5 database under `~/.context-mode/projects/<hash>/context.db` and searched with `ctx_search`. A Claude Code plugin form adds 5 hook events (PreToolUse, PostToolUse, PostToolUseFailure, SessionStart, UserPromptSubmit) that redirect big-output tools to `ctx_*` and record session events for `ctx_resume`.

## Why MCP server only
- **The hooks are the second-orchestrator part.** PreToolUse can `deny` a tool call and tell the model which `ctx_*` tool to use instead (tested: native `WebFetch` is denied with a redirect to `ctx_index` + `ctx_search`; `Bash`/`Read` pass through when the output is small). SessionStart injects an instruction ("call ctx_resume"). That steers Claude by injecting instructions, which AGENTS.md §Third-party rejects. It would also run a Node process on every tool call of every Gideon console and sub-agent, overlap `src/cmdguard.ts` and the evidence/outcome logging, and the plugin installer writes to the user's Claude settings. Not installed: no `claude plugin install`, no `context-mode setup`, no `ctx_upgrade`.
- **The MCP server alone is passive.** The agent only uses it when it chooses to. Verified: starting it with `npx`-style `cli.mjs mcp` touched only `$HOME/.context-mode` (144 KB after the test); it created no `~/.claude` files.
- Skills (`ctx-doctor`, `ctx-stats`, `ctx-upgrade`) not installed; new skills need the maintainer's approval and `ctx-upgrade` is the installer.

## Tested (cloud sandbox, 2026-12-19)
| Test | Result |
|---|---|
| Hooks with Node 22 | Refuse to run: "needs Node 24.15.0 or newer" (engines field is enforced). |
| Hooks on SessionStart / UserPromptSubmit / PreToolUse (Bash `curl`, Bash `git status`, Read) | Silent pass-through, except SessionStart adds one line of context. |
| Hook on PreToolUse `WebFetch` | `permissionDecision: deny` with redirect text. |
| `tools/list` over stdio | 9 tools, 7,476 B of tool schemas, about 1.9K tokens if all are loaded into a session. |
| `ctx_execute` shell count over a 3,000-line file | Returned `429` (4 B) instead of the file. |
| `ctx_index` + `ctx_search` on a 3,000-line, 177 KB log | Indexed in 53 chunks; one query returned about 2.5 KB. |
| `ctx_stats` after 3 calls | "209.9 KB became 2.5 KB (98.8% kept out)", about 53K tokens kept out. Our own synthetic log; the vendor's median is 99.4% on its bench. |
| `ctx_doctor` | Works; D3 fails only because no host config was written (expected); the version check reads npm. |
| `npx`-style launch (`cli.mjs mcp --agent claude-code` from the unpacked npm tarball) | Same 9 tools, `ctx_execute` ran JavaScript. |

## Security and privacy
- Network: the README lists 4 call sites: URL fetch for `ctx_index` (blocks private and link-local addresses, re-checks redirects), npm dist-tag read in `doctor`, `npm i -g` / `gh issue create` on `upgrade` / debug report, and the agent's own install command. Claimed zero telemetry. I read the source for `https://` hosts: only `contextmode.ai` doc links appear. Not independently packet-captured.
- **`ctx_execute` and `ctx_batch` run code on the host as the user**, with the user's files, network and environment. Anything the MCP server inherits, including `NVIDIA_API_KEY` if the parent has it, is visible to that code. In Claude Code the Bash deny/ask rules also apply to these two tools, but **Gideon's warn-only `cmdguard` hook watches Bash only and will not see `ctx_execute`.** So the rule below is a convention, not a sandbox.
- `ctx_upgrade` installs and uninstalls (writes outside the repo); `ctx_purge` deletes indexed data. Agents must not call either. `ctx_doctor` contacts npm.
- Never run `npx @context-mode/cli`: it signs into the paid hosted "Context Mode Gateway", which routes requests through the vendor's server. Upstream's own install.md says the same.
- The index lives outside Gideon (`~/.context-mode`, one `context.db` per project). It can hold indexed secrets from files the agent chose to index. Gideon backups do not cover it and the vault does not read it.
- Source is a large bundled build (`server.mjs` 2.2 MB, minified); I did not audit it line by line. Pinned exact version, so a later compromise of `latest` cannot reach us.

## Licence (ELv2)
Free to use, copy and modify for our own use, including at work. Not allowed: offering it to others as a hosted/managed service, removing licence notices, or circumventing licence-key features. Gideon uses it by reference only, vendors nothing, so those limits do not bite. If Gideon is ever distributed with it bundled, keep `docs/third-party/NOTICE-context-mode.md` and the ELv2 text with it. Note it is not MIT/Apache like the other adopted tools.

## Fit and token impact
- Fits Gideon's single-orchestrator rule only in the MCP-only form above. Overlaps `squeez` (hook output compression, assessed and not installed) and the `ctx_resume` session memory overlaps Gideon's own `memory.yaml` and second brain: **do not use `ctx_resume`/`ctx_search` as memory**, the vault and `memory.yaml` stay the single source of truth.
- Cost: about 1.9K tokens of tool schemas per session that loads the server (less if Claude Code defers MCP tool schemas), against savings of tens of thousands of tokens when a big log, test run or `git log` is reduced to a count or a search. It pays only for outputs over about 10 KB. For small outputs plain Bash is cheaper.
- Requires **Node 24.15+** on the machine that runs Claude (not verified on the local machine; `ctx_doctor` D2 checks it). If the local machine has an older Node the MCP entry shows as failed and nothing else is affected.

## How it is wired
- `.mcp.json` — `context-mode` entry, pinned `2.2.22`.
- `docs/third-party/NOTICE-context-mode.md` — attribution and licence summary.
- `CLAUDE.md` Extra tools and `AGENTS.md` decision line — usage rule: use `ctx_execute`/`ctx_batch` only for read-only analysis of large output (logs, test runs, `git log`, big files); never for writes, installs, `git`, deletes or secrets; never call `ctx_upgrade` or `ctx_purge`; do not use it as memory.
- Suggested, needs the maintainer: add `mcp__context-mode__ctx_upgrade` and `mcp__context-mode__ctx_purge` to the permissions deny list in `~/.claude/settings.json` (not done; the tooling here cannot write `.claude/` and the governance rule requires approval).

## Revert
Delete the `context-mode` entry from `.mcp.json`. To remove stored data, delete `~/.context-mode` yourself after checking nothing there is wanted. Do not run any uninstaller.
