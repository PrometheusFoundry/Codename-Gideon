// Tests for src/settingscheck.ts. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkSettings, repairSettings } from "../src/settingscheck.ts";
import { DEFAULT_SETTINGS, type Settings } from "../src/types.ts";

const bad = (o: object) => ({ ...DEFAULT_SETTINGS, ...o }) as Settings;

test("defaults have no problems", () => assert.deepEqual(checkSettings({ ...DEFAULT_SETTINGS }), []));
test("wrong type", () => {
  const p = checkSettings(bad({ speak: "yes" }));
  assert.equal(p[0].field, "speak"); assert.equal(p[0].fixed, DEFAULT_SETTINGS.speak);
});
test("enum outside union", () => assert.equal(repairSettings(bad({ plannerEngine: "bogus" })).plannerEngine, DEFAULT_SETTINGS.plannerEngine));
test("numeric ranges, numbers and numeric strings", () => {
  assert.equal(checkSettings(bad({ maxWorkers: -1 })).length, 1);
  assert.equal(checkSettings(bad({ maxWorkers: 9999 })).length, 1);
  assert.equal(checkSettings(bad({ maxRetries: "abc" })).length, 1);
  assert.equal(checkSettings(bad({ fontSize: "0" })).length, 1);
  assert.deepEqual(checkSettings(bad({ maxWorkers: "8", maxRetries: 0, fontSize: "14" })), []);
});
test("non-http URL", () => {
  assert.equal(checkSettings(bad({ plannerUrl: "file:///etc/passwd" })).length, 1);
  assert.equal(checkSettings(bad({ plannerUrl: "nonsense" })).length, 1);
  assert.equal(checkSettings(bad({ plannerUrl: "http://localhost:11434/v1" })).length, 0);
});
test("unknown keys kept, input not mutated, problems never carry the bad value", () => {
  const s = bad({ extra: 1, plannerKey: 5 }); const r = repairSettings(s) as any;
  assert.equal(r.extra, 1); assert.equal(r.plannerKey, ""); assert.equal((s as any).plannerKey, 5);
  assert.ok(!JSON.stringify(checkSettings(s)).includes("5,"));
});
test("shell wsl is a valid choice and is not reset", () => {
  assert.equal(checkSettings(bad({ shell: "wsl" })).length, 0);
  assert.equal((repairSettings(bad({ shell: "wsl" })) as any).shell, "wsl");
  assert.equal(checkSettings(bad({ shell: "zsh" })).length, 1);
});

import { migrateModels } from "../src/settingscheck.ts";
test("retired NVIDIA models: old default light route and gpt-oss-20b move off, a user's own choice stays", () => {
  const r = migrateModels(bad({ routeLight: "nv:nvidia/nemotron-3.5-bolt-e4b", routeGeneral: "nv:openai/gpt-oss-20b", nvidiaModels: "nvidia/nemotron-3.5-bolt-e4b, openai/gpt-oss-20b" }));
  assert.equal(r.settings.routeLight, DEFAULT_SETTINGS.routeLight);
  assert.equal(r.settings.routeGeneral, DEFAULT_SETTINGS.routeGeneral);
  assert.equal(r.settings.nvidiaModels, `nvidia/nemotron-3.5-bolt-e4b, ${DEFAULT_SETTINGS.routeLight.slice(3)}`);
  assert.deepEqual(r.changed.sort(), ["nvidiaModels", "routeGeneral", "routeLight"]);
  const mine = migrateModels(bad({ routeLight: "nv:minimaxai/minimax-m3.1-flash" }));
  assert.equal(mine.settings.routeLight, "nv:minimaxai/minimax-m3.1-flash");
  assert.deepEqual(migrateModels({ ...DEFAULT_SETTINGS }).changed, []);
});
