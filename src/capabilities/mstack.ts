import type { Capability, Manifest } from "./registry.ts";
// ponytail: Phase C registers metadata only. Every capability is planned with no brief until Phase D, so none can change behaviour.
const P = "plugins/";
const c = (id: string, path: string, reuse: Capability["reuse"], description: string, roles: string[], tier: Capability["tier"], gate: number | null): Capability =>
  ({ id: `mstack.${id}`, source: "mstack", upstreamPath: P + path, localVersion: "0.1.0", reuse, description, requires: [], roles, tier, permissions: ["read"], gate, brief: "", enabled: true, status: "planned" });
export default {
  source: "mstack", url: "https://github.com/mubeda/mstack", commit: "843dd94eed26a1bbc7785105d6dec8b6ddf8c598", licence: "Apache-2.0", copyright: "Copyright 2026 mubeda",
  capabilities: [
    c("brainstorm-spec", "mstack-brainstorm/skills/mstack-brainstorm/SKILL.md", "concept", "Brainstorm and write a spec with numbered acceptance criteria", ["architect"], "general", 1),
    c("plan-check", "mstack-plan/skills/mstack-plan/scripts/check-plan.mjs", "adapted", "Deterministic plan format check, reimplemented in TypeScript", [], "light", 2),
    c("diagnose", "mstack-diagnose/skills/mstack-diagnose/SKILL.md", "concept", "Root-cause diagnosis before any fix", ["debugger"], "general", null),
    c("verify", "mstack-verify/skills/mstack-verify/SKILL.md", "concept", "PASS, ISSUES or BLOCKED per criterion, never edits", ["tester"], "general", 8),
    c("receive-review", "mstack-receive-review/skills/mstack-receive-review/SKILL.md", "concept", "Treat review findings as claims to verify", ["coder"], "general", 6),
    c("code-review", "mstack-code-review/skills/mstack-code-review/SKILL.md", "concept", "Code review checklist", ["reviewer"], "general", 6),
    c("handoff-check", "mstack-handoff/skills/mstack-handoff/scripts/check-handoff.mjs", "adapted", "Deterministic handoff completeness check, reimplemented in TypeScript", [], "light", null),
  ],
} satisfies Manifest;
