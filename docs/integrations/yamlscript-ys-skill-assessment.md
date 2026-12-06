# YAMLScript ys-skill assessment for Gideon (2026-12-05)

Source: github.com/yaml/yamlscript, marketplace `yamlscript`, plugin `ys-skill`. Shallow clone, HEAD `7344eb8be6d4e9f8822fd5446aef70452ee47206`. License: MIT. The licence file is named `License`, not `LICENSE`. Copyright 2022-2026 Ingy döt Net.

Decision: **INSTALLED (at the user's request), for writing YAMLScript only.** Status for memory.yaml validation: **NOT ADOPTED.**

## Status
- Installed by the user in his own words: `/plugin marketplace add yaml/yamlscript` and `/plugin install ys-skill@yamlscript`.
- The coordinator reports the install succeeded: ys-skill 0.1.13, scope user, enabled, verified with `claude plugin list`. SCRIBE did not run the install and did not re-verify it.

## What it is
A Claude Code plugin with one skill, `yamlscript`. It teaches writing, converting and reviewing YAMLScript (`.ys`) code. It converts Clojure to YAMLScript. The skill body is about 1616 lines.

## Files read
- `.claude-plugin/marketplace.json`
- `ai/claude/ys-skill/.claude-plugin/plugin.json`
- `ai/claude/ReadMe.md` (install section)
- `ai/claude/ys-skill/skills/yamlscript/SKILL.md` (setup block and a search for install and network lines)
- `ai/claude/ys-skill/skills/yamlscript/ys-lint.ys` (header and usage)

Not read in full: the rest of `SKILL.md`, the blog and documentation trees.

## Contradictions found
- Version mismatch: `plugin.json` says 0.1.13. `marketplace.json` says 0.1.6. The installed version is 0.1.13 (per the coordinator).
- The licence file is named `License`, not `LICENSE`. Its content is MIT.

## Risk: unpinned remote installer in the skill setup block
- `SKILL.md` setup runs `source <(curl -sL https://in-1.cc) --local ys YAMLSCRIPT-VERSION=0.3.7 PREFIX=/tmp/ys-skill`.
- The `ys` version is pinned to 0.3.7. The installer script itself is fetched from an unpinned remote URL and sourced into a shell.
- The setup block also clones the YAMLScript source into `/tmp/ys-skill/yamlscript`.
- `/tmp` does not suit Windows.
- Rule for Gideon: agents must not run this setup block without asking the user first. Gideon's safety rules forbid running unreviewed remote code.

## Fit for memory.yaml: NOT ADOPTED
- `ys-lint.ys` lints `.ys` files only. Its usage line names `FILE ...` for `.ys` files.
- It needs the `ys` runtime. It does not validate plain YAML files.
- Gideon's `memory.yaml` validation stays in `scripts/check.mjs` (`validateMemoryYaml`). It is zero-dependency.

## Risks
- Security: moderate, because of the remote installer above.
- Licence: MIT. Compatible.
- Context cost: the skill body is about 1616 lines. It loads only when triggered.

## Decision
- Writing YAMLScript: **INSTALLED** at the user's request.
- memory.yaml validation: **NOT ADOPTED.**
- Use of the setup block: requires the user's approval each time.

## Commands (already run by the user, per the coordinator)
```
claude plugin marketplace add yaml/yamlscript
claude plugin install ys-skill@yamlscript
```

## Verification status
- Clone HEAD: VERIFIED with `git rev-parse HEAD`.
- Licence content: VERIFIED by reading the `License` file.
- Version mismatch: VERIFIED by reading both manifests.
- Install success: REPORTED by the coordinator (`claude plugin list`). NOT re-verified by SCRIBE.
- Setup block run: NOT RUN.
