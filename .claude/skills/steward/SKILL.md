---
name: steward
description: Repository rules for PR Steward and the /ship watch when they fix Gideon PRs.
user-invocable: false
disable-model-invocation: true
---

# Steward rules for Gideon

- Before pushing a fix, run `npx tsc --noEmit` and `npm test`. Push only if both pass.
- Never hand-edit `package-lock.json` or `Cargo.lock`: regenerate with `npm install` or `cargo update -p <crate>`.
- Never touch `CLAUDE.md`, `AGENTS.md`, `REVIEW.md`, `.claude/`, `.github/`, `src-tauri/tauri.conf.json` or `src-tauri/capabilities/`: leave a comment for the maintainer instead.
- A test that fails once and passes on re-run with no change: re-run it once, then report it as flaky. Never skip, disable or delete a test.
- Leave API design and UX comments to the author; fix only bugs, failing checks and merge conflicts.
- At most three pushes for one issue. After the third, stop and report what was tried, because a fourth round on the same approach is usually the wrong approach.
- Never merge, approve or force-push.
