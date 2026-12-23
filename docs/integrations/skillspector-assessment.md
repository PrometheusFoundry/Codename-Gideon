# Integration assessment — SkillSpector (NVIDIA)

- Source: https://github.com/NVIDIA/SkillSpector, clone `<external-research-directory>/SkillSpector` at `7a9e5a5` (pyproject 2.13.9), Apache-2.0.
- Decided: **INTEGRATE BY REFERENCE — static CLI only, over the quarantine folder.** No MCP registration, no LLM mode.
- Status: PROPOSED wiring; assessment VERIFIED from source and README. Installed CLI is `skillspector v2.12.0` (older than the clone's 2.13.9). No scan was run for this assessment.

## What it is
A scanner for AI agent skills. `--no-llm` runs deterministic rules only (`README.md:588`). The installed `skill-inspector` skill already drives it as `skillspector scan "$TARGET" --no-llm --format json`.

## Findings
- LLM mode providers: openai, anthropic, nv_build, azure_openai and others (`README.md:416-424`). NVIDIA uses `NVIDIA_INFERENCE_KEY` only (`src/skillspector/providers/nv_build/provider.py:60`). It does not read Gideon's `NVIDIA_API_KEY`. Do not alias one to the other: it would send skill content to build.nvidia.com on a key Gideon scopes differently.
- Static mode still queries OSV.dev for dependency CVEs, without a key, and falls back to a built-in list when offline (`README.md:1263-1267`). Snapshots exist for fully offline use (`README.md:1274`).
- `skillspector mcp` exposes one tool, `scan_skill` (`README.md:599-625`), and needs the `[mcp]` extra. It defaults to `use_llm=true`, and the stdio transport has a known initialize hang (issue #199, `README.md:614`). Skill-guard and `skill-inspector` already cover the need, so registering it in `.mcp.json` adds a tool and tokens for no gain.
- Baselines: `skillspector baseline <path> -o FILE`, then `scan --baseline FILE` (`README.md:365-369`). Useful once proposals accumulate known false positives.

## Risks
- Version drift: installed 2.12.0 vs clone 2.13.9. Upgrade only with user approval.
- Scanning executes nothing from the target, but treat its output as untrusted data.

## Wiring (smallest safe)
`package.json` script `scan:skills`: `skillspector scan %USERPROFILE%/.claude/skill-proposals --recursive --no-llm --format json --output .skillspector-report.json`. Read-only on the skills; writes one report. No new roster agent: AEGIS owns this through the existing `skill-inspector` skill.

## Verdict
USE as is (static). AVOID MCP and LLM mode.

## Scan of the seven candidate repos (2026-12-09, static `--no-llm`, CLI 2.12.0)
Reports: `<external-scan-directory>\*.ss.json` (outside the repo). Every target came back CRITICAL / DO_NOT_INSTALL, which says more about the static rules than the code: these tools are themselves security scanners, red-team kits or Claude Code hook packs, so they contain attack strings, YARA rules and `.claude/` paths by design.

| Target | Crit | High | Med | Main rule hits | Spot-check result |
|---|---|---|---|---|---|
| skills-janitor (repo) | 0 | 14 | 37 | Agent Snooping, Prompt Injection, Privilege Escalation | Hits are its own security pattern lists; real risk is its `rm -rf` cleanup (AVOID) |
| token-optimizer/skills | max score 100 (fleet-auditor) | | | partial coverage | not used (AVOID) |
| token-optimizer/hooks | 0 | 3 | 6 | Agent Snooping, env access | `run.py:694` copies `os.environ` to child hooks plus UTF-8 vars; benign, not exfiltration |
| SkillSpector (repo and src) | 10 | 201 | 78 | Prompt Injection, YARA | Its own detector patterns and YARA rules (`static_yara.py`, `yara_rules/*.yar`) |
| agent-scan/src | 0 | 40 | 27 | Agent Snooping (reads mcp.json, `.claude/`) | Expected for an MCP config scanner; real risk is upload to api.snyk.io (AVOID) |
| squeez/src | 0 | 51 | 28 | Privilege Escalation, Agent Snooping | Reads/writes `~/.claude/settings.json` in `hosts/`; matches the setup risk in squeez-assessment.md |
| claude-code-router/packages/core | 0 | 228 | 220 | Privilege Escalation, System Prompt Leakage | Proxy that rewrites prompts; steering already rejected in its assessment |
| promptfoo/src | 6 | 225 | 139 | Prompt Injection (redteam plugins) | Criticals are red-team attack prompts (`redteam/plugins/pliny.ts`, `crescendo/prompts.ts`) |

Status: PARTIALLY VERIFIED. Static scan only (LLM mode needs `NVIDIA_INFERENCE_KEY`); criticals spot-checked, not every high finding reviewed. No finding showed hidden network exfiltration in the parts Gideon uses (promptfoo CLI with telemetry off, SkillSpector CLI).
