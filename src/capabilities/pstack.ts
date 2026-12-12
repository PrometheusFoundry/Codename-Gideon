import type { Capability, Manifest } from "./registry.ts";
// ponytail: a capability with a brief is ready; one without stays planned and cannot change behaviour. Briefs are own words, one line, no model or routing names.
// prove-it-works stays planned: mstack.verify already covers it. subtract-first stays planned: highest cost for the least value.
const c = (id: string, path: string, reuse: Capability["reuse"], description: string, roles: string[], tier: Capability["tier"], gate: number | null, brief = "", when?: RegExp, skipKinds?: string[]): Capability =>
  ({ id: `pstack.${id}`, source: "pstack", upstreamPath: `skills/${path}/SKILL.md`, localVersion: "0.1.0", reuse, description, requires: [], roles, tier, permissions: ["read"], gate, brief, enabled: true, status: brief ? "ready" : "planned", when, skipKinds });
export default {
  source: "pstack", url: "https://github.com/backnotprop/pstack", commit: "9fa04c93a927f6e2adf50803acd227bfb55d77af", licence: "MIT", copyright: "Copyright (c) 2026 Lauren Tan",
  capabilities: [
    c("tdd", "tdd", "concept", "Test first, with red then green evidence", ["coder"], "general", 4, "Before changing production code, write one test that fails for the right reason. Run it and keep the output: test name, assertion, exit code. Then make the smallest change that turns that same test green and run it again. Return both runs of one test name, failing first, passing second. If it could not be made to fail first, say why.", undefined, ["ops"]),
    c("blast-radius", "blast-radius", "concept", "State what a change can break before making it", ["coder", "reviewer"], "general", null, "Before editing, list what the change can break: every caller and importer of each function, type or setting you touch (quote the grep command), the tests that cover them, and any file or data it reads or writes. After the change, mark each item checked or not. Return the list with file:line and name anything you could not check.", /\b(refactor|rename|remove|delete|migrat\w*|replace|signature|shared|public api)\b/i),
    c("subtract-first", "principle-subtract-before-you-add", "concept", "Prefer deleting or reusing to adding", ["coder"], "light", null),
    c("interrogate", "interrogate", "concept", "Interrogate a change as a reviewer would", ["reviewer"], "general", 6, "Question the change the way a hostile reviewer would. List three or more ways it could be wrong: unstated assumptions, inputs it mishandles, cases the tests miss. Try to prove each with a command or a test and quote the result. Return the findings you proved, those you could not prove, and the checks you did not run.", /\b(interrogate|challenge|assumptions?|stress[- ]test|adversarial)\b/i),
    c("prove-it-works", "principle-prove-it-works", "concept", "A claim of done needs an observed result", ["tester"], "light", 8),
  ],
} satisfies Manifest;
