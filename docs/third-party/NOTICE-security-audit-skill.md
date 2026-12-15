# NOTICE — security-audit-skill

Gideon vendors the `security-audit` skill into `.claude/skills/security-audit/` as a project skill for AEGIS. See `docs/integrations/security-audit-skill-assessment.md`.

- Project: security-audit-skill
- Source: https://github.com/ChiefGyk3D/security-audit-skill @ commit `b76cf16b6b6b9d386f37ca15dbc8b4d292c9a7f6` (2026-12-09)
- Licence: MIT — Copyright (c) 2025-2026 Cloudflare, Inc.

## Changes made in Gideon

- Not vendored: `delegate/` (starts external agent harnesses, a second orchestrator), `DELEGATION.md`, all `*.test.*` files, `diff-review/examples/` and `unit-review/examples/` (CI samples), and the repo's `bench/`.
- `SKILL.md`: narrower `description`, a "Gideon local rules" block, and the delegation paragraph points to the Agent tool.
- `UNIT-REVIEW.md`: one note that `DELEGATION.md` and `delegate/` are not vendored.
- All other files are unchanged.

## MIT License

MIT License

Copyright (c) 2025-2026 Cloudflare, Inc.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
