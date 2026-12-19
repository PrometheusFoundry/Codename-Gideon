# NOTICE — context-mode

Gideon references the `context-mode` MCP server by reference (no code vendored into this repo). It is registered project-scoped in `.mcp.json` and pulled on demand via `npx -y context-mode@2.2.22 mcp --agent claude-code`. Its Claude Code plugin hooks and skills are deliberately NOT installed; see `docs/integrations/context-mode-assessment.md`.

- Project: Context Mode, npm package `context-mode`
- Author: Mert Koseoglu
- Source: https://github.com/mksglu/context-mode (reviewed at commit `7bafae0`)
- npm: https://www.npmjs.com/package/context-mode (pinned `2.2.22`)
- Licence: Elastic License 2.0 (ELv2), source-available. Full text: https://github.com/mksglu/context-mode/blob/main/LICENSE

Summary, not a substitute for the licence text: you may use, copy, modify and redistribute the software, but you may not provide it to third parties as a hosted or managed service, remove or obscure licence notices, or circumvent any licence-key function. Gideon does none of these. If a Gideon build ever bundles context-mode, ship the full ELv2 text with it.
