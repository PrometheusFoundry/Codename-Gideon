# GEA event hooks (propose-only)

Hooks turn an event into a **proposal**. They never run a task, change code, deploy or call the network. A person approves or rejects a proposal; GIDEON then picks an approved one up as an ordinary task, under the normal approval tiers (`SECURITY.md`).

## Commands
```
node scripts/gea.mjs propose ci-failure --ref main --check test --url https://...   # a CI run failed
node scripts/gea.mjs propose pr-event --number 90 --action opened                     # a PR event
node scripts/gea.mjs propose garden-due                                               # scheduled gardening
node scripts/gea.mjs proposals [--json]                                               # list
node scripts/gea.mjs decide <id> approved|rejected --by <your name>                   # record the human decision
```
Proposals are files in `.gea/proposals/` (git-ignored, like evidence). Each says what it would run (`command`) and the playbook GIDEON would follow. `decide` only changes the file's status; it runs nothing.

## Guarantees (tested in `tests/geahooks.test.ts`)
- `autoRun` is always `false` and `requiresApproval` always `true`; a file that says otherwise, or carries a different command, is ignored.
- The command is fixed per event kind. Event fields (`--ref`, `--check`, ...) are cleaned, length-capped, shown in the title, and never become the command. A `--url` is kept only if it is `https://`.
- One open proposal per distinct event (the garden one per day), so a noisy CI cannot flood the list.
- The hooks module imports no process or network API.

## Wiring it up (your choice, nothing is installed for you)
- Failed CI or PR events: add one line to whatever already receives the event (a local git hook, a webhook relay on your machine, a scheduled task): `node scripts/gea.mjs propose ci-failure --ref "$REF"`.
- Gardening: a weekly scheduled task running `node scripts/gea.mjs propose garden-due`.

Status: PROPOSED feature, not wired into the app. The Assurance page does not list proposals yet; use `proposals`. GitHub Actions is off in this repo, so nothing calls these by itself until you wire it.
