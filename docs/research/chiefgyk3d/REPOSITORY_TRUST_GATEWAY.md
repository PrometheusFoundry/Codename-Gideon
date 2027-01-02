# Repository trust gateway (AEGIS)

Status: module and command built and tested (`src/repotrust.ts`, `scripts/repotrust.mjs`, `tests/repotrust.test.ts`); NOT wired into missions. Idea source: git-bouncer (Apache-2.0), studied as reference, nothing copied.

## Read is not execute
A successful clone proves nothing. Gideon should treat two permissions separately:
- READ as data (open files with its own tools, search, summarise): allowed for almost every repository. Denied only when the file listing itself is hostile (a symlink leading outside the repository, a look-alike `.git` folder, names that collide on a case-insensitive disk), because a read could then leak local files.
- EXECUTE (install, build, run a script, open as a trusted editor workspace, start its MCP servers or agent hooks): never plain "allow". It is `needs-approval` for CLEAN and REVIEW repositories and `deny` for BLOCKED or INCOMPLETE ones.

## What it checks (`assessRepo`)
1. Origin: `checkOrigin(url)` flags plain http, credentials in the URL and owners that look like well-known names. It cannot prove an owner honest.
2. Commit: the report carries the exact commit; the approval key is commit plus a hash of the findings and unmodeled build systems. Any change makes an earlier approval invalid (`approvalStillValid`).
3. Git hooks shipped in the listing, submodules with unusual transports, symlink escapes, `.git` look-alikes, case collisions.
4. Runs when the folder opens: VS Code `folderOpen` tasks, workspace settings that launch programs, dev container `initializeCommand` (runs on the host), agent settings with hooks, auto-approved MCP servers, allow-all shell rules, API redirects, hidden text in agent instruction files.
5. MCP configuration: each server is listed; an unpinned `npx`, `@latest`, shell `-c`, curl or PowerShell launch is high, a pinned one is medium.
6. Install-time code: npm `preinstall`/`install`/`postinstall`/`prepare`, dependencies from git or URLs, `.npmrc` tricks, `.pnpmfile.cjs`, `binding.gyp`, missing lockfile.
7. Hidden code: direction-override characters (high in code, including comments; low inside a pattern that strips them), zero-width characters, decode-and-run and download-and-pipe-to-shell (high in scripts, low when only mentioned in docs, tests or comments), very long lines.
8. Secrets by kind and place (never the value).
9. Build systems it does not model (Dockerfile, Makefile, Gradle, Maven, CMake, Cargo `build.rs`, `setup.py`, .NET projects): the repository can never be CLEAN. It is REVIEW.

## Verdict (fails closed)
`blocked` on any critical, high or unknown severity; `incomplete` if any file could not be read or the listing was not complete; `review` for medium findings or unmodeled build systems; `clean` only when nothing is left. An empty findings list from an incomplete scan is never clean (test: "it fails closed").

## Safe inspection mode
`npm run repotrust -- <folder>` reads files and never follows symlinks, runs nothing and writes nothing. Exit codes: 0 clean, 3 review, 1 blocked, 2 incomplete. The six ylove repositories were checked with it (see `docs/research/ylove/SECURITY_REVIEW.md`); every finding was traced to a cause, and the false positives it first produced (defensive patterns, attack samples in tests, a pinned MCP launcher) were fixed and are covered by tests.

## Limits (honest)
Static and heuristic: new malware, runtime behaviour and obfuscation it does not recognise are invisible to it. CLEAN means "no known red flags", not "safe". It does not run a container sandbox, query advisories or look up account history.

## Not built
- Container sandbox stage, advisory and registry lookups, account-age checks (need outside services or a runtime).
- Wiring: AEGIS runs it before any outside repository is imported by a mission; execution prompts the user with the `approvalKey`.
