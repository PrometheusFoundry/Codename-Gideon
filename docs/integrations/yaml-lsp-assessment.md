# yaml-lsp (zircote) assessment for Gideon (2026-12-05)

Source: github.com/zircote/yaml-lsp. Shallow clone, HEAD `bb9e14d3f066de97f7441cb48b4a49d3db542bb5`. License: MIT (Copyright 2025 zircote).

Decision: **OPTIONAL.** Editor tooling for human YAML editing. The user installs it. Gideon does not gate on it.

## What it is
A Claude Code plugin that starts `yaml-language-server --stdio` for `.yaml` and `.yml` files. It provides validation, hover and completion through the language server. It has:
- `.claude-plugin/plugin.json` (name `yaml-lsp`, version 0.1.2).
- `.lsp.json` (server command, file types, settings with `validate`, `hover` and `completion` on).
- `hooks/hooks.json` (an empty `hooks` object).
- `commands/setup.md` (a `/setup` command that lists install steps).

## Files read
- `.claude-plugin/plugin.json`, `.lsp.json`, `hooks/hooks.json`, `commands/setup.md`
- `README.md` (install, tools table, licence)

Not read: `CLAUDE.md`, CI workflows, `tests/sample.yaml`.

## Contradictions found
- The README and plugin description say the plugin has "automated hooks for validation and formatting." `hooks/hooks.json` contains an empty `hooks` object. The plugin ships no hooks.
- The README points to a marketplace named `zircote/lsp-marketplace`. This repository has no `marketplace.json`. The marketplace repository was not cloned, so its contents are UNVERIFIED.
- `commands/setup.md` uses `brew install yq` and `export ENABLE_LSP_TOOL=1`. Both are shell and platform specific. Neither fits a Windows machine by default. `yq` is not needed for the language server.

## Risks
- Security: low to moderate. The server runs locally and reads YAML files. The install steps run third-party npm and pip packages. Install them from a normal terminal, not from a Claude Desktop session (see `CLAUDE.md`, install safety).
- Licence: MIT. Compatible.
- Fit: the language server helps an editor. It does not replace Gideon's own check. Gideon's `memory.yaml` validation is `validateMemoryYaml` in `scripts/check.mjs`. It is zero-dependency.
- Hooks: none. The plugin does not run formatters on save.

## Tools the setup block names
- `yaml-language-server`: needed by `.lsp.json`. Install: `npm install -g yaml-language-server`.
- `yamllint` and `prettier`: optional. Install: `pip install yamllint`, `npm install -g prettier`.
- `yq`: not needed for the language server. Skip it on Windows.

## Decision
- **OPTIONAL.** The user decides whether to install it. Gideon does not install any of these tools.

## Commands the user can run (not run by SCRIBE)
```
claude plugin marketplace add zircote/lsp-marketplace
claude plugin install yaml-lsp@<marketplace-name>
npm install -g yaml-language-server
```
- The marketplace command is UNVERIFIED. The marketplace repository was not read. Check its README before running the command.
- `<marketplace-name>` is a placeholder. Its real value is UNVERIFIED.
- `ENABLE_LSP_TOOL` is named in `setup.md`. Its effect is UNVERIFIED against the Claude Code documentation.

## Verification status
- Clone HEAD: VERIFIED with `git rev-parse HEAD`.
- Licence: VERIFIED by reading `LICENSE` (MIT, 2025 zircote).
- Language server run: NOT RUN.
- Plugin install: NOT RUN.
- Contradiction on hooks: VERIFIED by reading `hooks/hooks.json`.
