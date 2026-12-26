import test from "node:test";
import assert from "node:assert/strict";
import { parseFeature, pickFeatures, contextPack } from "../src/contextpack.ts";

const md = (id: string, files: string, purpose: string) => `---\nid: ${id}\nname: ${id} feature\nfiles: ${files}\n---\n\n# ${id}\n\n## Purpose\n${purpose}\n\n## Where it lives\n- x\n`;
const F = [
  parseFeature(md("billing", "src/billing.ts, src/invoice.ts", "Invoices and payment totals for customers."), "f/billing.md")!,
  parseFeature(md("voice", "src/voice.ts", "Speech output for the assistant."), "f/voice.md")!,
];
const INV = "# Invariants\n\n1. **User data survives.** Never lose boards.json.\n2. **One orchestrator.** GIDEON only.\n";

test("parseFeature reads id, files and the first purpose line", () => {
  assert.deepEqual([F[0].id, F[0].files, F[0].purpose], ["billing", ["src/billing.ts", "src/invoice.ts"], "Invoices and payment totals for customers."]);
  assert.equal(parseFeature("no front matter"), undefined);
});
test("a named file picks its feature; keywords pick it too; no match picks none", () => {
  assert.equal(pickFeatures("Fix the rounding in src/invoice.ts", F)[0].id, "billing");
  assert.equal(pickFeatures("improve the speech output", F)[0].id, "voice");
  assert.deepEqual(pickFeatures("unrelated gardening", F), []);
});
test("the pack lists features, invariants and where each line came from", () => {
  const p = contextPack("Fix the rounding in src/invoice.ts", { features: F, invariants: INV });
  assert.match(p.text, /Feature billing feature \(from f\/billing\.md\)/);
  assert.match(p.text, /1\. User data survives/);
  assert.deepEqual(p.sources, ["f/billing.md", "docs/invariants.md"]);
  assert.ok(!p.text.includes("Feature voice"), p.text);
});
test("earlier notes and known bugs are used only when they share two keywords", () => {
  const pat = "## 2026-12-01 invoice rounding fix\nUsed integer cents for invoice rounding.\n## 2026-12-02 voice tweak\nPitch.";
  const p = contextPack("fix invoice rounding", { features: F, invariants: INV, patterns: pat, bugs: "rounding of invoice totals drifts by one cent" });
  assert.match(p.text, /Earlier notes[\s\S]*invoice rounding/);
  assert.ok(!p.text.includes("voice tweak"));
  assert.match(p.text, /Known bugs/);
  assert.equal(contextPack("fix invoice rounding", { features: F, invariants: INV, bugs: "unrelated sentence here" }).text.includes("Known bugs"), false);
});
test("the pack is cut to the cap", () => {
  const long = Array.from({ length: 40 }, (_, i) => `${i + 1}. rule number ${i + 1} ${"x".repeat(150)}`).join("\n");
  const p = contextPack("anything", { features: [], invariants: long }, 500);
  assert.ok(p.text.length <= 520);
  assert.match(p.text, /cut to fit/);
});
