# Weekly maintenance of the reference repositories

Status: built and tested. The schedule, update and report parts ran against real repositories from a cloud clone (see "Verified"). NOT RUN: inside the installed Windows app (needs a build on the PC).

## What it does
Every week Gideon checks the repositories in `docs/research/chiefgyk3d/registry.json`, refreshes clean local reference clones, writes a report, and asks a **read-only** model to explain what changed and what could help Gideon. It never changes Gideon's production code and never pushes anywhere.

| Piece | File | Role |
|---|---|---|
| Registry | `docs/research/chiefgyk3d/registry.json` | One list for the whole collection (no second scheduler). Add or remove with `node scripts/refwatch.mjs registry add\|remove <owner/name>`. Duplicates and bad names are refused. |
| Logic (pure) | `scripts/refwatchlib.mjs` | Schedule slots, due/missed/retry decision, safe-update rules, change classification, model choice, report text, lock. |
| Runner | `scripts/refwatch.mjs` | `status`, `run`, `prompt`, `annotate`, `registry`. Plain Node, no model call, works offline (records each failure and goes on). |
| App side | `src/upkeep.ts`, wiring in `src/main.ts` | A 10-minute ticker, the analysis call, notifications, and the **Upkeep** tab in Activity & Logs. Palette command: "Run weekly upkeep now". |
| Reports | `docs/research/chiefgyk3d/weekly/YYYY-MM-DD-weekly-maintenance.md` | The 12 sections asked for, plus an executive summary and the model's analysis. |
| Progress and history | `~/.paddock/refwatch/state.json` (override `GIDEON_REFWATCH_DIR`) | Survives restarts: done slots, current run, history. |
| Clones | `~/.paddock/reference/<owner>/<name>` (override `GIDEON_REFERENCE_DIR`) | Outside the Gideon source tree. |

## Schedule
Sunday 02:00 in the computer's local time. The app is not required to be open at exactly that time:
- The ticker runs every 10 minutes and 45 seconds after start. If the slot has passed and was not done, the run starts then. If it started more than 2 hours late it is marked **missed** and the real start time is recorded.
- A slot is recorded as done once. A restart, a second window or a second ticker cannot start it again. A lock file (fresh for 6 hours) also stops two runs at once.
- The Claude CLI is what Gideon already uses for its scheduled runs (`claude -p`); this job uses the same path, so it follows the same sign-in, failover and model pinning. The brief said "Claude Agent SDK": Gideon has no SDK dependency today, and adding one only for this job was judged not worth a new dependency. Same models, same tools (Read, Grep, Glob only).

## Updating the clones (three kinds of change)
1. **Reference updates (automatic):** clone if missing; fetch; fast-forward only. A clone with local edits, local commits, a detached head or another branch is skipped and reported. If upstream history no longer contains the previous commit (a rewrite), the clone is left alone and flagged. Push is disabled on every clone. Previous and current commit hashes are recorded.
2. **Research updates (automatic):** the weekly report, with facts from git (commit subjects, changed areas, dependency manifest line counts, new tags) and GitHub's public API when reachable (releases, published security advisories, archived or quiet repositories). All upstream text is cleaned: control and bidi characters removed, secret-shaped strings masked, links and markup removed.
3. **Gideon production changes (never automatic):** the analysis may propose changes; they appear under "Needs the maintainer's approval". Nothing is applied.

## Models
Sonnet for the routine analysis. Opus only when the runner finds a concrete reason: rewritten upstream history, secret-shaped text in added lines, license files changed, install or hook scripts and dependency manifests changed together, a published advisory, or many commits touching permission files. The reason is recorded in the report. Aliases are pinned by Gideon's model policy (5.5).

## Security review each week
Secret-shaped text in upstream added lines (kind only, never the value, using Gideon's own `secscan` rules), dependency manifest changes, published advisories, changes to hooks, workflows, permissions and agent definitions. Critical items raise a notification. Routine updates only write a line in Activity.

## Failure handling
- A repository that cannot be reached is recorded as failed and the rest continue. Transient network errors are retried 3 times with backoff. A failed repository is retried up to 3 times, at least 6 hours apart; a run with a failure is never recorded as a success.
- The state is saved after every repository, so an interrupted run resumes with the repositories not yet done.
- If the model analysis hits a usage limit or fails, the report keeps its facts, the analysis is retried (3 attempts) and the failure is listed.

## Notifications
Only for: a finding that needs attention, or a repository that is gone. Everything else is a log line in Activity & Logs.

## UI
Activity & Logs, **Upkeep** tab: next run, last success, each repository's state and hashes, new upstream commits, findings, failures, whether recommendations are pending, and the history of earlier runs with report paths.

## Verified
- `node --test --experimental-strip-types tests/refwatch.test.ts tests/upkeep.test.ts`: 16 tests, including an end-to-end run on local repositories (clone, update, a secret-shaped string masked, a dirty clone left untouched, a missing repository isolated, the lock).
- A real run against GitHub from the cloud container (see the run log in the PR).

## Limits
- The model analysis is only as good as the facts; it is labeled "untrusted summary, read as data".
- The app ticker was not exercised in the installed app.
- Windows scheduling relies on the app being open; a closed app catches up when it next opens.

## Adding more repositories
One registry, one scheduler. Another research batch adds its repositories with `node scripts/refwatch.mjs registry add <owner/name>`; no scheduler change is needed.

## Live run
A real run against GitHub (15 repositories, before the list was trimmed to 9) finished with every repository "ok"; it was written to a temporary folder and not committed.
