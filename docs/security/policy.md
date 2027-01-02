# Security and publication policy

This repo is public. The goal is to make Gideon hard to leak, hard to compromise and hard to reverse engineer. It cannot be made impossible to reverse engineer, and nothing here claims that.

## Layers
| Layer | Tool | When | Blocks? |
|---|---|---|---|
| Secrets, personal info, private paths, session links | `scripts/secscan.mjs` (`npm run secscan`) | pre-commit (staged), pre-push (range), `npm run gate` (tree) | yes |
| Secret history scan | TruffleHog, installed separately (AGPL-3.0, never copied into this repo), always `--no-verification` | pre-push range, `npm run secscan:history` | yes; missing tool is a failure with `--strict` |
| Vulnerability review | `security-audit` skill (Cloudflare method), AEGIS | on request, per risky change; full audits need approval of cost | findings go to a person |
| Anti-REA hardening | BLA (`docs/integrations/bla-assessment.md`) | release only, `--dry-run` first, never applied without approval | human approval |

Release gate: `npm run release:gate` runs strict history and tree scans, the local gate, a source-map/debug-database check on build output, and a SHA-256 inventory saved to `.security-reports/` (git-ignored). It blocks on any failure and never hardens, installs or publishes. Exit 0 is not an approval.

## Rules
- Reports show the kind of finding, the file and the line or commit. Never the value. Do not commit scan reports that hold sensitive detail.
- A finding is never silently dismissed. A reviewed false positive goes in `docs/security/secscan-baseline.json` with a reason, or carries `secscan:allow` on that line, so it shows in the PR.
- A credential that was ever pushed is treated as leaked: rotate it, even after deleting it.
- Hooks are opt-in: `npm run hooks:install` once per clone. `git commit --no-verify` skips them, so the gate and review still matter.
- Nothing is sent to a third party for scanning. TruffleHog runs with verification off.
- No automatic publishing, merging, or history rewriting.
- BLA hardens build outputs only. It cannot make public source private. Anything proprietary must not be published.

## Install TruffleHog (Windows, once)
Download the Windows release from the TruffleHog GitHub releases page, unzip `trufflehog.exe` into a folder on PATH, then check `trufflehog --version`.

## Recovery
- Hardened artifact broke something: restore from the bla backup (`restore: true`) or rebuild; originals are kept outside the project.
- A secret is found in history: rotate first, then ask the maintainer before any history rewrite.
