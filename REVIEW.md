# Review rules

Read by Claude Code Review on GitHub (from the default branch) and by Gideon's reviewer agents. Local `/code-review` reads `CLAUDE.md`, not this file.

## Severity
- **Blocking**: wrong results, lost or corrupted user data (`boards.json`, memory files, the vault), a leaked secret, or a change that blocks rollback (installer, data format, migration).
- **Important**: a real bug on a path users hit, a missing test for new behaviour, a broken invariant from `docs/invariants.md`.
- **Minor / Nit**: style and naming. At most five nits per review.
- **Pre-existing**: also on the base commit in code the diff does not touch. Report it, never fail the review on it.

## Rules
- Every behaviour claim needs a `path:line` or a command and its result.
- Comment on a pattern once, listing every place it occurs, not once per line.
- On a re-review, look only at what changed since the last round and do not reopen closed findings.
- Skip generated and vendored files: `dist/`, `src-tauri/target/`, `src-tauri/gen/`, `package-lock.json`, `Cargo.lock`, `node_modules/`.
- New Tauri commands (`#[tauri::command]`) need a capability check and a test or a stated reason there is none.
- Anything that reads or writes `%APPDATA%\com.paddock.app` must keep a backup path and must not change the saved format without a migration.
- `GIDEON_GIDEON_NVIDIA_API_KEY` and other keys come from the environment only: never logged, written to files or put in prompts.
- A change to `CLAUDE.md`, `AGENTS.md`, `REVIEW.md`, `.claude/` or `.github/` is a change to the rules: it needs the maintainer's approval.

## Promoting a comment to a rule
Add a rule here only after the same comment appeared on at least two PRs, through a PR the maintainer approves. Delete rules that no recent review needed.
