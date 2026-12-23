# GIDEON engineering handoff

This file is the continuity point for project work. It records product state and
the next actionable work, not individual assistant conversations or provider
activity.

## Current project

- Product: GIDEON, a local-first AI engineering command center.
- Stack: Tauri 2, Rust core, TypeScript interface.
- Primary branch: main.
- Current product version: see `package.json`.

## Working principles

- Keep the operator in control of approvals and consequential actions.
- Plan work before execution and keep assignments bounded.
- Isolate parallel changes where supported.
- Verify changes with tests, review evidence, and reproducible checks.
- Preserve project decisions and unresolved work here or in focused design docs.
- Do not record private conversation transcripts, account details, credentials,
  or assistant-provider identifiers in repository documentation.

## Product capabilities

- Local-first desktop workspace and project board.
- Specialist worker orchestration and configurable model routing.
- Project memory, task continuity, and review workflows.
- Local CLI integrations and explicit human approval boundaries.

## Current status

Keep implementation status aligned with the code and tests. Do not describe
proposed features as shipped. Record active milestones in focused documents
under `docs/` and link them here when they become the current priority.

## Next actions

1. Review open issues and the latest accepted design decisions.
2. Select the next bounded product task and define acceptance criteria.
3. Implement with focused tests and isolated changes.
4. Review the diff and verification evidence.
5. Update this handoff with product outcomes and remaining work.

## Handoff format

For each completed milestone, record:

- Date and task:
- Status:
- Scope:
- Files changed:
- Decisions:
- Checks run and results:
- Known issues:
- Remaining work:
- Exact next action:

## Storage & Cleanup Report (copy into every session handoff)

- Disk free before / after:
- Storage recovered (measured):
- Build artifacts removed:
- Oversized directories left (over 5 GB each, over 10 GB total):
- Cleanup skipped on purpose, with the reason:
- Recommended maintenance:

Policy: `CLAUDE.md`, "Storage and cleanup". Measure with `npm run cleanup:report`.
