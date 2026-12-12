import type { Capability, Manifest } from "./registry.ts";
// ponytail: Phase C registers metadata only. Every capability is planned with no brief until Phase D, so none can change behaviour.
const S = "marketplace/plugins/astack/skills/";
const c = (id: string, path: string, reuse: Capability["reuse"], description: string, roles: string[], tier: Capability["tier"], gate: number | null, permissions = ["read"]): Capability =>
  ({ id: `astack.${id}`, source: "astack", upstreamPath: path, localVersion: "0.1.0", reuse, description, requires: [], roles, tier, permissions, gate, brief: "", enabled: true, status: "planned" });
export default {
  source: "astack", url: "https://github.com/vahaah/astack", commit: "e4c4553701ac6d4499b11221c360086b7e0bfbb6", licence: "MIT", copyright: "Copyright (c) 2026 Alex Vakhitov",
  capabilities: [
    c("risk-rungs", "docs/runbooks/formal-models.md", "concept", "Risk-based proof levels R0 to R3 with fail-closed paths", [], "light", null),
    c("merge-guard", "src/astack/hook/handlers/merge-guard.ts", "concept", "Block a merge unless the user granted it", [], "light", 10, ["exec"]),
    c("destructive-guard", "src/astack/hook/handlers/destructive.ts", "concept", "Block commands that discard work", [], "light", null, ["exec"]),
    c("diagnosing-bugs", `${S}diagnosing-bugs/SKILL.md`, "concept", "Reproduce, isolate, then fix", ["debugger"], "general", null),
    c("code-review", `${S}code-review/SKILL.md`, "concept", "Code review flow", ["reviewer"], "general", 6),
    c("session-pickup", `${S}mode/playbooks/session-pickup.md`, "concept", "Pick up a handed-off session", ["docs"], "light", null),
  ],
} satisfies Manifest;
