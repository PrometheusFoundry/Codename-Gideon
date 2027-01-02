# Feature comparison

Legend: Have = already in Gideon. Built = added by this work. Idea = written down, not built. No = rejected.

| Capability | FAFO | SHIT | DoIA | Audit skill | CAH | AI-sec talk | GYST | HITMAN | Reach-Around | Gideon |
|---|---|---|---|---|---|---|---|---|---|---|
| Stuck/runaway detection | yes | partial | - | - | - | - | - | - | - | Built (Health tab) |
| Failure classes and repeat-failure flag | partial | yes | - | - | - | - | - | - | - | Built |
| Acceptance criteria and handoff checks | - | yes | - | - | - | - | - | - | - | Have |
| Fail-closed dispatch check | - | yes | - | - | - | - | - | - | - | Have (plan and handoff checks) |
| Hidden-character check on briefs | - | yes | - | - | - | yes | - | - | - | Built |
| Independent adversarial review | - | - | yes | - | - | - | - | - | - | Built (bounded, off by default) |
| Secret and personal-data scan | yes (redaction) | - | - | yes | yes | - | - | - | - | Have (secscan) |
| Security audit method | - | - | - | yes | - | - | - | - | - | Have (vendored) |
| Pinned CI actions, least privilege | - | - | - | - | - | - | yes | - | - | Have |
| Isolated two-phase runner | - | - | - | - | - | - | - | yes | - | Idea (Linux only) |
| Zero-trust cloud lab | - | - | - | - | yes | - | - | - | - | No (paid cloud) |
| Creator analytics | - | - | - | - | - | - | - | - | yes | No (unrelated) |
| Weekly upkeep of references | - | - | - | - | - | - | - | - | - | Built |
