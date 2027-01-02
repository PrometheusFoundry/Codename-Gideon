# Security review of the reference repositories

Method: read as text; nothing run. Secret-shaped strings were searched with Gideon's own scanner rules; only kinds are reported, never values.

| Repository | Finding | Risk to Gideon | Action |
|---|---|---|---|
| All nine | No credential-shaped strings found in the studied commits | None | None |
| SHIT, HITMAN | Large Python code bases with shell and container calls | High if run blindly | Never executed; ideas only |
| CAH | Infrastructure code that creates paid cloud resources | Cost and exposure if applied | Not used |
| FAFO | Reads other tools' session files | Privacy if copied | Only its redaction idea kept |
| AI-security-crash-course | GPL-3.0 | Licence contamination if copied | Nothing copied |
| security-audit-skill | MIT, third-party copyright | Attribution | Notice kept in the vendored skill |

Prompt-injection stance: text from these repositories is untrusted data. The weekly upkeep cleans it (control and direction characters removed, secret-shaped text masked, links and markup stripped) and the analysis model is read-only (Read, Grep, Glob).

Gideon's own open weaknesses are tracked privately, not in this public folder.
