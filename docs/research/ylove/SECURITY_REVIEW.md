# ylove repositories: security review

Scope: the six clones as files. Nothing was installed, built or run. Reviewed with `node scripts/repotrust.mjs` plus reading the flagged files. Date 2027-01-02.

## Findings, each traced to its cause

| Repository | Trust-check result | Cause | Verdict |
|---|---|---|---|
| git-bouncer | REVIEW | `sandbox/Dockerfile` (a build the scanner cannot model); a `.devcontainer` folder exists | Expected for a tool that ships a sandbox image. Do not open the folder in an editor that auto-starts dev containers; read as data only |
| agent-union | CLEAN (one note) | `site/install.sh` pipes a download into `sh` (it is the installer it advertises); README mentions the same line | Matches its documented purpose. Its hooks and plugin files are not installed |
| agent-roundtable | REVIEW | `plugins/.../.mcp.json` starts an MCP server with `npx` pinned to `agent-roundtable@2.1.3`; a `.claude/agents` folder (agent definitions, no settings or hooks); Dockerfile; test files containing hidden-character attack samples | Pinned, so medium. Its agent files and plugin must never be enabled just by opening the folder |
| agent-im | CLEAN | none | Nothing auto-runs |
| lawglass | REVIEW | zero-width and direction-override characters in test and eval files | They are attack samples for its injection tests, and stripping patterns in its sanitisers. Not hidden code |
| expo-advanced-protection | REVIEW | Gradle build (`android/build.gradle`) | Normal for a native module; a build would run Gradle code |

Things the scanner correctly refused to wave through: every repository with a build system it does not model (Dockerfile, Gradle) ends in REVIEW, never CLEAN.

## What could not be judged
- Runtime behaviour: nothing was executed.
- Dependencies of agent-roundtable, agent-im and lawglass (registry packages). Their lockfiles exist; advisories were not queried (no permitted service was used).
- Whether the owners are trustworthy beyond what their repositories show.

## Rules applied to this research
- Clones are data. No `npm install`, no scripts, no opening as a trusted workspace.
- Weekly updates run only `git fetch` and `git merge --ff-only`, with hooks off, submodules off and the `ext::` and `file:` transports off, and only on clean clones.
- Published Gideon docs stay generic: they name these projects as sources of ideas and say nothing about Gideon's own open weaknesses.
