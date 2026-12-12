import type { Capability, Manifest } from "./registry.ts";
// ponytail: Phase C registers metadata only. Every capability is planned with no brief until Phase D, so none can change behaviour.
const c = (id: string, path: string, reuse: Capability["reuse"], description: string, roles: string[], tier: Capability["tier"], gate: number | null): Capability =>
  ({ id: `pstack.${id}`, source: "pstack", upstreamPath: `skills/${path}/SKILL.md`, localVersion: "0.1.0", reuse, description, requires: [], roles, tier, permissions: ["read"], gate, brief: "", enabled: true, status: "planned" });
export default {
  source: "pstack", url: "https://github.com/backnotprop/pstack", commit: "9fa04c93a927f6e2adf50803acd227bfb55d77af", licence: "MIT", copyright: "Copyright (c) 2026 Lauren Tan",
  capabilities: [
    c("tdd", "tdd", "concept", "Test first, with red then green evidence", ["coder", "tester"], "general", 4),
    c("blast-radius", "blast-radius", "concept", "State what a change can break before making it", ["coder", "reviewer"], "general", null),
    c("subtract-first", "principle-subtract-before-you-add", "concept", "Prefer deleting or reusing to adding", ["coder"], "light", null),
    c("interrogate", "interrogate", "concept", "Interrogate a change as a reviewer would", ["reviewer"], "general", 6),
    c("prove-it-works", "principle-prove-it-works", "concept", "A claim of done needs an observed result", ["tester"], "light", 8),
  ],
} satisfies Manifest;
