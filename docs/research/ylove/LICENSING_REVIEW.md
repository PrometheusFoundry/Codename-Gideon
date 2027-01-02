# ylove repositories: licensing review

Read from each repository's `LICENSE` file at the reviewed commit (see REPOSITORY_INVENTORY.md). Not legal advice.

| Repository | Licence | Copied into Gideon? | Notes |
|---|---|---|---|
| git-bouncer | Apache-2.0 | No | Ideas only (read vs execute, fail-closed verdict, exact-commit approval). Gideon's code is written from scratch |
| agent-union | Apache-2.0 | No | Ideas only (frozen limits, work orders, grievances, resume) |
| agent-roundtable | Apache-2.0 | No | Ideas only (contract, dissent, tripwire). Repository also has a NOTICE file |
| agent-im | Apache-2.0 | No | Ideas only (fixed prompts, caps) |
| lawglass | Apache-2.0 | No | Ideas only (citation check, conflict handling). Its NOTICE and model lock file were not reused |
| expo-advanced-protection | MIT | No | Reference only for a future mobile app |

Rules followed
- No upstream source, text, prompt or data file was copied, so no licence text or NOTICE entry is required in Gideon. Each module header says the idea came from a studied reference and that nothing was copied.
- If code is ever copied from an Apache-2.0 project, keep its licence text, state the changes, and carry forward its NOTICE content. For MIT keep the copyright line. Decide per file, and record it in `docs/third-party/`.
- Clones stay out of the repository (`external/` is ignored), so no third-party files ship with Gideon.
- Nothing is pushed to any upstream repository.
