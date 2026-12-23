# Integration assessment — NOCA (NVIDIA-Labs Open Computer Agent)

- Source: https://github.com/NVIDIA/NOCA (assessed at commit `ae9ed5d`, 2026-12-22), Apache-2.0.
- Decided: **REFERENCE ONLY — nothing installed, nothing vendored, no config change.** Revisit when the maintainer has a concrete computer-use task.
- Status: read-only assessment of source and docs. NOT RUN (never built or executed; needs Go 1.26.12, VMs and NVIDIA OpenShell).

## What NOCA is
An experimental research toolkit (Go CLI `noca`, Python `noca-agent`, signed per-OS controllers) for running computer-use agents (desktop, browser, shell) on isolated target VMs, inside an NVIDIA OpenShell sandbox, with tool approvals, recorded actions, a model router and a credential gateway. Benchmarked on OSWorld-style tasks. It is an agent runtime, not a library.

## Fit with Gideon
- **Not an MCP server.** NOCA consumes MCP servers (`noca mcp add/check`); it ships none, so there is nothing to register in `.mcp.json` the way `bla` and `context-mode` are.
- **Second orchestrator.** It plans and executes tasks itself, with its own router and approvals. AGENTS.md rejects a second orchestrator; GIDEON must stay the only one.
- **Heavy prerequisites.** Target VMs, OpenShell, Go toolchain, GHCR images. Gideon is a Windows desktop app on one PC; none of this is present and the cloud sandbox cannot run it.
- **Its skill is withheld.** `agent_skills/noca-cli` is a Codex/OpenAI-style skill that steers an agent to drive the `noca` CLI. Per governance, new skills need the maintainer's approval, so it is not installed.
- **Licence is fine.** Apache-2.0 allows use and reference; if code were ever copied, keep LICENSE/NOTICE. Attribution recorded in `docs/third-party/NOTICE-noca.md`.

## Ideas worth borrowing (not built)
1. **Lazy MCP tool discovery.** Agents see only server name + summary; tools are revealed by a local BM25 `search_tools`. Same goal as context-mode; relevant to VECTOR's token work.
2. **Credential references, not values** (`--header-env`, `--env-var`): registries store variable names. Matches Gideon's `GIDEON_GIDEON_NVIDIA_API_KEY` rule.
3. **Recorded actions + tool approvals per step** as an audit trail, comparable to Gideon's mission evidence log.
4. **Five scope controls** for computer-use agents (NVIDIA blog linked in their README) as a checklist if Gideon ever gains computer use.

## If the maintainer wants to try it later
Run it on a separate machine or VM, never inside the Gideon tree or `~/.claude`; pin the release; do not run its skill install; treat its output as untrusted data; keep keys in the environment only. AEGIS reviews before first use.
