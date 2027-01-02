# Security audit design

## What exists now
- `scripts/secscan.mjs`: secrets, personal info, session links; never prints values; baseline file.
- `.claude/skills/security-audit/`: the vendored method, used by AEGIS on request.
- `.claude/skills/ai-security/`: AI-specific rules for agents.
- Local gate runs secscan and the checks on every change.

## Proposed audit command (not built yet)
`node scripts/audit.mjs` would run, read-only: secscan, workflow lint (unpinned actions, broad permissions), dependency check, desktop config check (permission scopes), dangerous-tool-call patterns. Output: a report ranked by severity with remediation steps, saved under `docs/security/reports/` and compared with the previous one on re-run. Activity & Logs gets one row per run.

Rules: never prints a secret value (kind and location only); never changes a file; a fix is applied only after the maintainer approves that specific fix; a re-run after a fix shows what closed.

## Why it is not built in this pass
Most pieces already run in the gate. Gluing them into one report is useful but low risk to leave for a follow-up, and it should not collide with the security-layer work on the same scripts.
