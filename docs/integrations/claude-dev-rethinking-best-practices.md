# "Rethinking Claude Code best practices" in Gideon (2026-12-21)

Source: claude.dev blog, Lydia Hallie, 16 Dec 2026, https://claude.dev/blog/rethinking-claude-code-best-practices/ . Thesis: best practice moved from prompting to setup, and every place you step out of the loop must be covered by the model, the harness or the environment. Four parts: Steering, Approving, Checking, Orchestrating.

Read status: parts 1 to 3 were read (part 3 and the tail of part 2 from a model summary of the second half of the page). Part 4 (orchestrating, "Give Claude a bigger task") and the end of "Claude reviews every PR" were NOT in the fetched text, so they are not assessed here. An earlier post set is in `claude-dev-blog-practices.md`; only what is new is below.

## Adopted
| Practice | Where |
|---|---|
| Keep CLAUDE.md to what Claude cannot see in the code; give the reason for a rule | `CLAUDE.md`: dropped the "Key files" sentence, added the reason for the Bash-over-PowerShell rule and for the shared-tree git rule |
| A rule that must hold is a deny rule, hook or CI check, not a sentence | `docs/proposed-claude-files/settings.json` deny list: force push, `--hard`, `checkout --`, `stash drop`, `clean`, `restore`, `gh pr merge`, `gh api *merge*`, `npm publish`, root `.env` reads. Each maps to an existing Gideon rule (the maintainer merges, never rewrite or discard other threads' work) |
| Stop hook so the workflow cannot finish on a red check; exit 2 feeds the failure back | `docs/proposed-claude-files/hooks/on-stop.sh` runs `scripts/gate.mjs --fast`. Opt-in (remote documentation workflows or `GIDEON_STOP_GATE=1`) so interactive work stay fast. `scripts/gate.mjs` already plays the role of the article's `scripts/check.sh` |

## Staged, not live
`.claude/settings.json` and the hook change permissions for every development process started in the repository, and remote tools cannot write `.claude/`, so they wait in `docs/proposed-claude-files/` with copy commands in its README. the maintainer copies them after reading. Caveats from the article: Bash rules match command text only (`git checkout .` is not caught), and a repo settings file can be edited by the maintainer unless `Edit(/.claude/settings*.json)` is also denied. That Edit deny is deliberately not included, because it would also block legitimate rule changes by the maintainer's own workflows.

## Already in Gideon
- `verify` skill, REVIEW.md with severity, nit cap and file:line evidence, steward rules, invariants, human-required paths (previous post set).
- Fast local gate instead of CI (`npm run gate`), because GitHub Actions has no paid minutes.
- Auto mode and branch rule "never merge": the maintainer merges PRs himself.

## Skipped, and why
- **Sandbox (`/sandbox`)**: native Windows has no sandbox. Revisit if Gideon work moves to WSL2 or remote documentation workflows.
- **Cloud environment, network secrets, `claude --cloud`**: Gideon builds on the maintainer's PC (Tauri, MSIX paths); remote documentation workflows here are for docs and small patches.
- **`autoMode` config in `~/.claude/settings.json`**: it is a user-level file outside the repo; suggested snippet for the maintainer to review with `claude auto-mode critique`: environment = `github.com/ahmedibnmubeen-ops`; soft_deny = pushing to `main`, installing Gideon builds without a backup; keep `"$defaults"` first in each list.
- **Acceptance tests locked by `Edit(/tests/acceptance/**)`**: applies per task, nothing to add repo-wide.
- **CI on every PR, CODEOWNERS, branch protection, `/autofix-pr`, Claude PR review**: Actions billing is off and Code Review is a paid admin setting.
- **`/doctor prompt-audit`**: interactive; the maintainer runs it in the repo after the next model switch.
