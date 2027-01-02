# ylove repositories: inventory

Studied 2027-01-02 as read-only reference material. Clones live in `external/research/ylove/` (ignored by git, never pushed upstream). Nothing from them was run, installed or copied. The single list of all monitored repositories is `docs/research/registry.json`.

| Repository | Commit reviewed | Licence | What it is | Stack | Runtime dependencies | Trust check (`npm run repotrust`) |
|---|---|---|---|---|---|---|
| git-bouncer 1.2.0 | `a82ea11ab042187e181a1b78889bf296cb4b15c9` | Apache-2.0 | Checks a repository in a throwaway container before it is cloned to the machine | Node, no npm dependencies | none | REVIEW: a Dockerfile (running it runs its commands) |
| agent-union 0.1.0 | `6c6d9edf11636622ca037727aea5ae01922077ec` | Apache-2.0 | Working agreement, shop steward hooks, grievances and strikes for coding agents | Node, no npm dependencies | none | CLEAN |
| agent-roundtable 2.1.3 | `41e579b3b5f119ef22831b7a20783381e6cd3601` | Apache-2.0 | MCP server: agents debate at a table, agree a contract, then build with budgets | Node 22, TypeScript | MCP SDK, dotenv, undici, yaml | REVIEW: a pinned MCP launcher, a Dockerfile, test strings with hidden characters |
| agent-im 1.0.0 | `51a23f03d977516d61d20109c564d790b5c2223d` | Apache-2.0 | Buddy-list chat window for trying many models through one router | Node 24, React | express, react, ajv, others | CLEAN |
| lawglass 2.0.0 | `d704c22d19128cfd1fc5d08742a9ba217de71e41` | Apache-2.0 | Explains a bill in plain language, every point cited to a section or line | Node 22, TypeScript | provider SDKs, local embedding library, vector-store client | REVIEW: test and eval strings with hidden characters (attack samples) |
| expo-advanced-protection 1.0.0 | `a6c6aba646caaacb7b1dfbbbc56061c463285f41` | MIT | Reports whether Android Advanced Protection is on, live, for Expo and React Native apps | TypeScript, Kotlin | none | REVIEW: a Gradle build (the scanner does not model what Gradle runs) |

How the trust check was run: `node scripts/repotrust.mjs external/research/ylove/<name>`. It reads files as data only. "REVIEW" means a person should look; it is not an accusation. Every item above was traced to its cause (see SECURITY_REVIEW.md).

Notes
- The six clones are shallow (one commit). Weekly updates fetch and fast-forward clean clones only (`npm run research:update`).
- Repository facts above come from each repository's own files at the commit shown. Anything not read is not claimed.
