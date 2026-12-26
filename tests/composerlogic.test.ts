import { test } from "node:test";
import assert from "node:assert/strict";
import { agentEntries, firstPickable, menuKey, modelEntries, rank, type MenuState } from "../src/composerlogic.ts";
import { listModels } from "../src/modelavail.ts";
import type { AgentItem } from "../src/mentions.ts";

const agents: AgentItem[] = [
  { id: "atlas", name: "ATLAS", title: "Systems Architect", usage: "High-level design, dependency mapping", model: "opus", available: true },
  { id: "forge", name: "FORGE", title: "Implementer", usage: "Feature coding, configuration", model: "sonnet", available: true },
  { id: "bughunter", name: "BUGHUNTER", title: "Read-only helper", usage: "Vulnerability classes", model: "", available: true, readOnly: true, helper: true },
  { id: "sentinel", name: "SENTINEL", title: "QA Engineer", usage: "Tests", model: "sonnet", available: false, reason: "paused" },
];
const models = listModels({ claude: { ok: true }, nvidia: { keySet: false }, ollama: { tags: [] }, antigravity: { ok: false, error: "not ready" } });
const all = [...agentEntries(agents), ...modelEntries(models)];

test("agent entries carry role, model and the read-only warning", () => {
  const b = agentEntries(agents).find((e) => e.key === "bughunter")!;
  assert.ok(b.badges.includes("read-only") && b.badges.includes("helper"));
  assert.match(agentEntries(agents)[0].sub, /Systems Architect/);
});
test("search by name, by role and by capability", () => {
  assert.equal(rank(all, "atl", "all")[0].key, "atlas");
  assert.equal(rank(all, "architect", "agents")[0].key, "atlas");
  assert.equal(rank(all, "dependency", "agents")[0].key, "atlas");
});
test("search finds a model by what people type", () => {
  assert.equal(rank(all, "son 5.6", "models")[0].title, "Claude Sonnet 5.6");
  assert.equal(rank(all, "opus", "models")[0].key.includes("opus"), true);
  assert.equal(rank(all, "zzz", "all").length, 0);
});
test("tabs filter by kind", () => {
  assert.ok(rank(all, "", "agents").every((e) => e.kind === "agent"));
  assert.ok(rank(all, "", "models").every((e) => e.kind === "model"));
});
test("unavailable entries sort last and are disabled, with a reason", () => {
  const l = rank(all, "", "all");
  const firstDisabled = l.findIndex((e) => e.disabled);
  assert.ok(l.slice(firstDisabled).every((e) => e.disabled));
  assert.equal(l.find((e) => e.key === "sentinel")!.disabled, true);
  assert.ok(models.filter((m) => m.provider === "nvidia").every((m) => !m.available));
  assert.equal(firstPickable(l), 0);
});

const S = (o: Partial<MenuState> = {}): MenuState => ({ open: true, tab: "all", index: 0, ...o });
const small = rank(all, "", "agents"); // atlas, forge, bughunter, then disabled sentinel
test("arrows move through pickable entries and wrap, skipping disabled ones", () => {
  const pick = small.filter((e) => !e.disabled).length;
  let s = S();
  for (let i = 0; i < pick - 1; i++) s = menuKey(s, "ArrowDown", small).state;
  assert.equal(small[s.index].disabled, false);
  s = menuKey(s, "ArrowDown", small).state;
  assert.equal(s.index, 0); // wrapped, did not land on the disabled sentinel
  assert.equal(menuKey(S(), "ArrowUp", small).state.index, pick - 1);
});
test("Enter and Tab pick; Escape closes; unknown keys are not consumed", () => {
  assert.deepEqual(menuKey(S({ index: 1 }), "Enter", small).action, { type: "pick", index: 1 });
  assert.deepEqual(menuKey(S(), "Tab", small).action, { type: "pick", index: 0 });
  const esc = menuKey(S(), "Escape", small);
  assert.equal(esc.state.open, false);
  assert.equal(esc.action.type, "close");
  assert.equal(menuKey(S(), "a", small).consumed, false);
  assert.equal(menuKey(S(), "Backspace", small).consumed, false);
});
test("Enter never picks a disabled entry", () => {
  const dis = small.findIndex((e) => e.disabled);
  const r = menuKey(S({ index: dis }), "Enter", small);
  assert.equal(r.action.type, "none");
  assert.equal(r.consumed, true);
  assert.equal(menuKey(S(), "Enter", []).action.type, "none");
});
test("plain arrows left and right stay with the caret; Alt+arrows switch tabs", () => {
  assert.equal(menuKey(S(), "ArrowRight", small).consumed, false);
  assert.equal(menuKey(S(), "ArrowRight", small, true).state.tab, "agents");
  assert.equal(menuKey(S({ tab: "all" }), "ArrowLeft", small, true).state.tab, "models");
});
test("a closed menu consumes nothing", () => {
  assert.equal(menuKey(S({ open: false }), "Enter", small).consumed, false);
});
test("an agent is not found through its configured model name", () => {
  const a = agentEntries([{ id: "forge", name: "FORGE", title: "Implementer", usage: "Feature coding", model: "claude-sonnet-5-6", available: true }]);
  assert.equal(rank([...a, ...modelEntries(models)], "claude son", "all").some((e) => e.kind === "agent"), false);
});
test("with nothing matched the menu leaves Enter and Tab to the text", () => {
  assert.equal(menuKey(S(), "Enter", []).consumed, false);
  assert.equal(menuKey(S(), "Tab", []).consumed, false);
});
