import type { Capability, Manifest } from "./registry.ts";
// ponytail: Phase C registers metadata only. Every capability is planned with no brief until Phase D, so none can change behaviour.
const c = (id: string, path: string, reuse: Capability["reuse"], description: string, roles: string[], tier: Capability["tier"], gate: number | null, permissions = ["read"]): Capability =>
  ({ id: `gstack.${id}`, source: "gstack", upstreamPath: path, localVersion: "0.1.0", reuse, description, requires: [], roles, tier, permissions, gate, brief: "", enabled: true, status: "planned" });
export default {
  source: "gstack", url: "https://github.com/garrytan/gstack", commit: "c5ac3d0d4d1ccd24a6eaded0444a679b89c989c5", licence: "MIT", copyright: "Copyright (c) 2026 Garry Tan",
  capabilities: [
    c("plan-eng-review", "plan-eng-review/SKILL.md", "concept", "Architecture and product review of a plan", ["architect"], "strong", 2),
    c("code-review", "review/SKILL.md", "concept", "Code review checklists", ["reviewer"], "general", 6),
    c("security-review", "review/specialists/security.md", "adapted", "Security review checklist", ["security"], "strong", 5),
    c("design-review", "design-review/SKILL.md", "concept", "UI and UX review", ["reviewer"], "general", null),
    c("qa-taxonomy", "qa/references/issue-taxonomy.md", "adapted", "Browser QA issue taxonomy, applied with the browser tools the user already has", ["tester"], "general", null),
    c("destructive-guard", "careful/bin/check-careful.sh", "concept", "Destructive-command rule families, reimplemented in the native guard", [], "light", null, ["exec"]),
    c("release-review", "ship/SKILL.md", "concept", "Release readiness review", ["docs", "tester"], "general", 9),
  ],
} satisfies Manifest;
