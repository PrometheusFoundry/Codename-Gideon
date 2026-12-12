# Third-party notice: DoIA and SAFO

Portions of agent prompt text in src/mission.ts and src/pipeline.ts are adapted from Department of Internal Arguments (https://github.com/ChiefGyk3D/department-of-internal-arguments), v0.3.1, Copyright 2026 ChiefGyk3D, licensed under the Apache License 2.0. Changes: condensed and rewritten for Paddock.

Upstream NOTICE: "Department of Internal Arguments / Copyright 2026 ChiefGyk3D". License: Apache License, Version 2.0, http://www.apache.org/licenses/LICENSE-2.0

The `researcher` sub-agent prompt in src/mission.ts and several contract rules are adapted from the same project at commit 81ef318 (after v0.4.0). Same license; condensed and rewritten.

Scrum Around and Find Out (SAFO) (https://github.com/ChiefGyk3D/scrum-around-and-find-out), Apache-2.0, Copyright 2026 ChiefGyk3D: schema ideas for the outcomes log (no code copied). Placeholder: no SAFO text is included in Paddock.

2026-12-11 (see docs/integrations/chiefgyk3d-suite-assessment.md). Ideas re-implemented in Gideon's own code, no code or text copied, all Copyright 2026 ChiefGyk3D, Apache License 2.0:
- SAFO at commit 27ecc02: the "Done means verified" rule (contract line in src/mission.ts), the rmguard idea (src/cmdguard.ts) and the impacted-tests idea (scripts/impacted-tests.mjs).
- git-your-ship-together (https://github.com/ChiefGyk3D/git-your-ship-together) at commit b277b48: least-privilege permissions and commit-pinned actions in .github/workflows/rust.yml.
- Department of Internal Arguments at commit 7314d04 (v0.4.0+): role names in the AGENTS.md role map.
