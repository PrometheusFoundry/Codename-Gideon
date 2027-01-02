# Integration roadmap

Order chosen by value and fit (FAFO, SHIT, DoIA, audit skill, CAH, AI-security talk, GYST, HITMAN, Reach-Around).

| # | Item | Status | PR |
|---|---|---|---|
| 1 | Run health: attention flags, failure classes, bottlenecks, Health tab | Done, merged | 171 |
| 2 | AI-security knowledge pack, skill, hidden-character check | Done, merged | 172 |
| 3 | Bounded internal review (challenge, rebuttal, held on doubt) | Done, merged. Not wired into missions: needs the maintainer's OK and a setting | 173 |
| 4 | Weekly upkeep of reference repositories | Done, merged | 177 |
| 5 | One repository audit script (secscan, workflow pin and permission lint, dependency check, compare with last report, approval before fixes) | Deferred, see SECURITY_AUDIT_DESIGN.md | - |
| 6 | Two-phase isolated runner | Deferred: needs Linux containers | - |
| 7 | Zero-trust lab, creator analytics | Rejected | - |

Next step that needs the maintainer: decide whether internal review may be wired into missions (setting `internalReview`, default off).
