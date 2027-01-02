---
name: verify
description: Verify a Gideon change end to end before review or /ship - type-check, tests, repo checks, frontend build, and what was not checked in the running app.
---

# Verify a Gideon change

Run from the repository root, each as a plain command (no `cd`, no chaining), and record the exit status of each.

1. `npx tsc --noEmit` - expect exit 0.
2. `npm test` - expect 0 fail. Note the pass count; compare with the last run in `TESTING.md`.
3. `node scripts/check.mjs repo` - repo checks (required docs, JSON, secret patterns). Vault checks need the Windows vault path; skip them off the local machine and say NOT RUN.
4. `npx vite build` - only if the change touches `src/`, `index.html` or styles.
5. `cargo test --lib -j 1` in `src-tauri/` - only if the change touches Rust.
6. If a test failed, re-run only that file (`node --test --experimental-strip-types tests/<name>.test.ts`) while fixing; run the full suite once at the end.

## Report
- One line per step: command, exit status, pass/fail counts.
- Then "Not checked in the running app:" with the behaviours that only a build + install would show. Never write that something works in the app unless it was seen there.
- If a step is flaky (passes on re-run with no change), say so and name the test, because people stop trusting verification that flakes.

Building the installer and installing are not part of this skill: follow Install safety in `CLAUDE.md`.
