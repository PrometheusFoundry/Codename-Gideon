# NOTICE — bla (Blind LLM Agents)

Gideon references the `bla-agents` MCP server by reference (no code vendored into this repo). The server is registered project-scoped in `.mcp.json` and pulled on demand via `npx -y bla-agents@3.7.0 mcp`; the `npm run harden` script runs its CLI the same way. The bundled `blind-llm-agents` skill and the Claude Code plugin are deliberately NOT installed — see `docs/integrations/bla-assessment.md`.

- Project: bla / BLA (Blind LLM Agents), npm package `bla-agents`
- Author: BLA Contributors (https://bla.tools)
- Source: https://github.com/qybaihe/bla
- npm: https://www.npmjs.com/package/bla-agents (pinned `3.7.0`)
- Licence: MIT

## MIT License

Copyright (c) 2026 BLA Contributors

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
