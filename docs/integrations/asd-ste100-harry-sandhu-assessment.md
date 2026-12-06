# ASD-STE100 skill (harry-sandhu) assessment for Gideon (2026-12-05)

Source: github.com/harry-sandhu/ASD-STE100. Shallow clone, HEAD `62a6f8fe2cfe838eabac78bea779771ef9e340cb`. License: MIT (Copyright 2026 harry-sandhu).

Decision: **REFERENCE ONLY.** Gideon reads it for ideas. Gideon does not install it.

## What it is
A skill-only repository. It has no plugin manifest and no code. It contains:
- `SKILL.md`: the skill definition.
- `reference/rules.md`: which rules come from the standard and which are added by the skill.
- `reference/examples.md` and `reference/strict-mode.md`: examples and a stricter mode.

The skill aims at human-facing explanations. The README describes a default of about 80% STE. It overlaps with the danyuchn skill, which targets agent-facing text.

## Files read
- `README.md` (what is here, install section, limitations)
- `SKILL.md` (front matter and the first 25 lines, plus a search for install or network lines)
- `reference/rules.md` (first 20 lines, plus a search for attribution lines)

Not read in full: `reference/examples.md`, `reference/strict-mode.md`.

## Facts checked
- No plugin manifest exists in the repository.
- No code file exists. The repository has no scripts.
- The skill text contains no install, curl, npm or pip instructions.
- `reference/rules.md` says the official ASD text is not reproduced. It cites a 2004 Communicator article as a secondary source.

## Risks
- Security: low. The repository is text only.
- Licence: MIT. Compatible with Gideon's use.
- Install text: the README clone command uses an `<owner>` placeholder. The user must fill it in before use.
- Overlap: the danyuchn skill covers the same ground with a linter. Two skills would duplicate guidance.
- Accuracy: the README states the skill is not a guarantee of correct output.

## Ideas Gideon takes from it (reference only)
- Accuracy wins over simplicity. A rewrite must keep the technical meaning.
- Keep technical names exact. Do not rename identifiers for style.
- Do not invent specifics when rewriting.

## Decision
- **REFERENCE ONLY.** No install, no code copied, no skill activated.
- Gideon keeps the danyuchn skill as the structural reference (see `docs/integrations/asd-ste100-skill-assessment.md`).

## Commands
None. Gideon does not install this skill. A user who wants it would copy the folder by hand after filling the `<owner>` placeholder. That copy is the user's action.

## Verification status
- Clone HEAD: VERIFIED with `git rev-parse HEAD`.
- Licence: VERIFIED by reading `LICENSE`.
- Full read of `reference/examples.md` and `reference/strict-mode.md`: NOT RUN (not read).
- Contradictions with the brief: none found for the MIT licence and the absence of code.
