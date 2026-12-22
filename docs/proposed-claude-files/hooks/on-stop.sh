#!/usr/bin/env bash
# Stop hook: Claude may not finish while the fast gate (type-check + tests) fails.
# Exit 0 = passed, exit 2 = failed (stderr goes back to Claude), anything else is a broken hook.
# Opt-in: runs only in cloud sessions or when GIDEON_STOP_GATE=1, so interactive turns stay fast.
if [ "${CLAUDE_CODE_REMOTE:-}" != "true" ] && [ "${GIDEON_STOP_GATE:-}" != "1" ]; then exit 0; fi
cd "${CLAUDE_PROJECT_DIR:-.}" || exit 2
if node scripts/gate.mjs --fast >&2; then exit 0; fi
echo "Gate failed: fix the failing step above, then stop again."
exit 2
