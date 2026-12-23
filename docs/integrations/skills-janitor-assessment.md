# Integration assessment — skills-janitor

- Source: https://github.com/khendzel/skills-janitor, clone `<external-research-directory>/skills-janitor` at `4b42f39` (tag v1.8.0), MIT.
- Decided: **AVOID.**
- Status: assessment VERIFIED from source; not run.

## What it is
Six Claude Code skills (`skills/janitor-*`) wrapping bash scripts: discover, report, security, value, fix and swipe. Its own README says Claude Code now has native `/skill-doctor` and `/doctor` that overlap (`README.md:13-14`).

## Red flags
- **Destructive.** `janitor-fix --prune` runs `rm -f` and `rm -rf` on skill paths (`scripts/fix.sh:338,359`); `janitor-swipe` deletes skill dirs (`scripts/swipe.sh:510-512`) and edits MCP config files with `.bak` backups (`README.md:114-115`). Fix defaults to dry-run unless `--apply` (`fix.sh:4,20`).
- **Is itself a set of skills** that steer Claude (`allowed-tools: Bash(bash:*)`). Installing means copying into `~/.claude/skills/`, which skill-guard blocks and the Foundation reserves for user approval.
- **Network:** `precheck.sh` and `search.sh` curl GitHub and raw URLs (`precheck.sh:94-141`).
- Installing is `git clone ... ~/.claude/skills/skills-janitor` (`README.md:55`), so never run it that way.

## Wiring
None. Gideon already has a skill inventory (`docs/skills-inventory.md`) and `skill-inspector`. Native `/doctor` handles unused-skill cleanup.

## Verdict
AVOID. No roster agent.
