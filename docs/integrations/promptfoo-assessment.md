# Integration assessment - promptfoo

- Source: https://github.com/promptfoo/promptfoo at `e010c55` (shallow clone `<external-research-directory>/promptfoo`, read only), npm `promptfoo@0.127.0`, MIT (package.json).
- Decided: **ADOPT AS AN ON-DEMAND DEV TOOL (PROPOSED).** Pinned `npx`, never a dependency, never a hook. Not an orchestrator.
- Status: PROPOSED. Config written, NOT RUN (the eval spends Anthropic tokens; `npx` fetch not performed). Nothing registered in package.json.

## What it is
A CLI that runs one prompt set against many providers and scores outputs with assertions (`icontains`, `regex`, `is-json`, `javascript`, `latency`, `llm-rubric`; src/types/index.ts:691-712). It reports cost and latency per provider. It also has red-team and share features that Gideon does not need.

## Risks (source evidence)
- Telemetry is on by default (PostHog client, src/telemetry.ts:23-32); off with `PROMPTFOO_DISABLE_TELEMETRY` (src/envars.ts:60).
- Update check: `PROMPTFOO_DISABLE_UPDATE` (src/updates.ts:30,101).
- Share/upload: `PROMPTFOO_DISABLE_SHARING` (src/share.ts:842,953).
- Remote generation (red team calls promptfoo cloud): `PROMPTFOO_DISABLE_REMOTE_GENERATION` (superset) and `..._REDTEAM_REMOTE_GENERATION` (src/redteam/remoteGeneration.ts:79-94). Gideon does not use red team, but set both.
- The config `env:` block is per provider (src/types/index.ts:1379), not process-wide, so telemetry flags cannot go there. Use `--env-file` (option exists on sibling commands, src/commands/cache.ts:12; NOT confirmed on `eval`, check `--help` on first run).
- Third-party code via `npx -y`: pin the version. Treat outputs as untrusted data.
- Cost: 6 tests x 4 providers = 24 calls, plus up to 8 Sonnet rubric grades. About 32 calls, small prompts, 2 of 4 providers free (NVIDIA). Anthropic share is about 16 calls, roughly 12k tokens. Estimate only.
- NVIDIA key: read from env `GIDEON_GIDEON_NVIDIA_API_KEY` via `apiKeyEnvar` (src/providers/openai/index.ts:212). Never put it in the config.

## Provider syntax (verified in source)
- Anthropic: `anthropic:messages:<model>` (src/providers/registry.ts:599); `claude-haiku-5-5` and `claude-sonnet-5-5` are in the cost table (src/providers/anthropic/util.ts:42,60). Key from `ANTHROPIC_API_KEY`.
- NVIDIA Build: `openai:chat:<model>` with `apiBaseUrl: https://integrate.api.nvidia.com/v1` (src/providers/openai/index.ts:42) and `apiKeyEnvar: GIDEON_GIDEON_NVIDIA_API_KEY`. Model ids from `~/.claude/bin/nv.mjs` TIERS: light `nvidia/nemotron-3.5-bolt-e4b`, general `minimaxai/minimax-m3.1-flash`.
- Ollama: `ollama:chat:<model>`, base URL from `OLLAMA_BASE_URL` (default localhost:11434, src/providers/ollama.ts:27). Left commented out.
- NVIDIA cost shows as 0 or unknown (not in the cost table); treat as free.

## Wiring (proposed, not applied)
- `evals/routing/promptfooconfig.yaml`: 6 cases (summarise, classify, code fix, commit message, extract JSON, latency), 4 providers, Sonnet grades rubrics.
- `evals/routing/.env.promptfoo`: the five disable flags. No secrets.
- package.json script (PROPOSED):
  `"eval:routing": "npx -y promptfoo@0.127.0 eval -c evals/routing/promptfooconfig.yaml --env-file evals/routing/.env.promptfoo --no-cache"`
- Read the matrix with `npx -y promptfoo@0.127.0 view` only after confirming sharing is disabled; local server, no upload.
- No global settings writes. One orchestrator: promptfoo only measures, it never routes.

## Verdict
ADOPT as an on-demand dev tool. It answers the user's question (which cheap model passes per task class) with evidence. Six cases is a smoke ladder, not proof; grow cases per task class before changing `src/router.ts`. Run once by hand after the maintainer approves the token spend.
