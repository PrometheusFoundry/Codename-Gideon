# Repository inventory

Nine public repositories by one author were read as source, not only as README. Clones are read-only reference copies outside the Gideon tree (`GIDEON_REFERENCE_DIR`, default `~/.paddock/reference/<owner>/<name>`); each has its push URL disabled. Nothing was executed from them.

| Repository | Commit studied | License | What it really is (verified in code) |
|---|---|---|---|
| FAFO | 064a474 | Apache-2.0 | Read-only observer of coding-agent sessions and runners. Pure rule file for attention states (stuck, waiting, runaway, orphan, zombie, dead, quota, pace), allowlist-first redaction, atomic owner-only snapshot. Not a task-lifecycle tracer. Linux-oriented. |
| Strategic-Herding-of-IT-Tasks (SHIT) | d448cfe | Apache-2.0 | About 70k lines of standard-library Python: brief and handoff templates, SQLite queue, human-only approval, fail-closed dispatch check, context-rot advisor, denial circuit breaker, leases, audit chain. POSIX only. |
| department-of-internal-arguments (DoIA) | ed2fefa | Apache-2.0 | Prompt library (13 roles, 31 packs), adversarial-reviewer rules, a review verdict with HELD semantics. Not a debate engine. |
| security-audit-skill | b76cf16 | MIT | Security-audit method. Already vendored in Gideon (`.claude/skills/security-audit/`) with local rules. |
| Clouds-Against-Humanity (CAH) | aa7dbc8 | Apache-2.0 | Teaching environment for zero-trust access on a paid cloud provider (infrastructure as code). Linux, paid. |
| AI-security-crash-course | 4a6b6ce | GPL-3.0 | A talk kit: six documents and a slide deck. No code, no exercises. Nothing copied. |
| git-your-ship-together (GYST) | 4c693fc | Apache-2.0 | Reusable CI workflows shaped for Python and a secrets manager. |
| HITMAN | ce88e35 | Apache-2.0 | Remote isolated runner: rootless containers, two-phase install/run, profile linter, strict archive extractor. Linux over SSH. |
| Reach-Around | 9734f34 | Apache-2.0 | Creator analytics link page and media kit plus an edge worker. Alpha. Unrelated to Gideon's job. |

README claims were compared with code for each. Where a README promised more than the code did, this document follows the code.
