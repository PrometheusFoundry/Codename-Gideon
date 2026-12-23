# Integration assessment — agent-scan (Snyk, formerly mcp-scan)

- Source: https://github.com/snyk/agent-scan, clone `<external-research-directory>/agent-scan` at `df474d3` (pyproject `snyk-agent-scan` 0.7.4, tag `v0.7.4-snapshot-d5f80ba-1992`), Apache-2.0 (`TERMS.md` also applies).
- Decided: **AVOID for scans; local `inspect` only if ever needed.**
- Status: assessment VERIFIED from source and docs. agent-scan was NOT run (it uploads).

## What it is
Discovers agent harnesses, MCP servers and skills across clients (`README.md:51`), connects to MCP servers to list tools, then analyses them. The 21 `SKILL.md` files are test fixtures under `tests/skills/` (including `malicious-skill`) and `tests/**`, not shipped skills.

## Red flags
- **Uploads by default.** It sends agent app details, MCP server configs and signatures, tool names and descriptions, and skill content to the Snyk Agent Scan API; secrets are redacted before sending (`README.md:291`, `docs/scanning.md:56`). Default endpoint `https://api.snyk.io` (`src/agent_scan/cli.py:542`).
- **Needs a Snyk account and `SNYK_TOKEN`** (`README.md:70-82`, free tier has a daily cap). Account creation needs user approval.
- **No offline analysis mode.** `--no-upload` exists only on the `snyk agent-scan` CLI extension and still needs `snyk auth` (`docs/cli-reference.md:482,567`). `scan` needs the API.
- The only local-only command is `inspect`: it lists discovered servers, skills and tools with no analysis (`docs/cli-reference.md:352`). It still connects to MCP servers, and stdio servers execute commands unless consent is declined. Never pass `--dangerously-run-mcp-servers`.
- `guard install` and `--control-server` add hooks and uploads. Do not use.

## Wiring
None. If the user wants it, pin `uvx snyk-agent-scan@0.7.4 inspect --no-skills` as a manual command only. No npm script, no roster agent.

## Verdict
AVOID. SkillSpector static plus `skill-guard` covers the need locally.
