// Tests for src/nav.ts: the one list behind the sidebar, the palette and the number keys. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { NAV, SETTINGS, navForDigit, digitFor, ownsKeys, shellWidth, dockWidth, DOCK_MIN, DOCK_MAX, DOCK_DEFAULT, SHELL_MIN, SHELL_MAX, SHELL_DEFAULT } from "../src/nav.ts";

const el = (tagName: string, inside = "", editable = false) => ({ tagName, isContentEditable: editable, closest: (s: string) => (inside && s.split(",").some((x) => x.trim() === inside) ? {} : null) });

test("nav: ids are unique, Boards is in the list, Settings stays apart", () => {
  const ids = NAV.map((n) => n.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(ids.includes("boards"));
  assert.ok(!ids.includes("settings"));
  assert.equal(SETTINGS.id, "settings");
  for (const n of NAV) assert.ok(n.label && n.hint, n.id);
});

test("nav: Processes sits right after Tasks in the Work group", () => {
  const i = NAV.findIndex((n) => n.id === "tasks");
  assert.equal(NAV[i + 1].id, "processes");
  assert.equal(NAV[i + 1].group, "Work");
});

test("nav: number keys 1-9 follow sidebar order; 0 and the tenth item have none", () => {
  assert.equal(navForDigit("Digit1")?.id, NAV[0].id);
  assert.equal(navForDigit("Numpad2")?.id, NAV[1].id);
  assert.equal(navForDigit("Digit9")?.id, NAV[8].id);
  assert.equal(navForDigit("Digit0"), undefined);
  assert.equal(navForDigit("KeyA"), undefined);
  assert.equal(digitFor(NAV[0].id), "1");
  assert.equal(digitFor(NAV[9].id), "");
  assert.equal(digitFor("settings"), "");
});

test("nav: text fields, terminals, editors and dialogs keep their keys; buttons do not", () => {
  assert.equal(ownsKeys(null), false);
  assert.equal(ownsKeys(el("BUTTON")), false);
  assert.equal(ownsKeys(el("A")), false);
  assert.equal(ownsKeys(el("INPUT")), true);
  assert.equal(ownsKeys(el("TEXTAREA")), true);
  assert.equal(ownsKeys(el("DIV", "", true)), true);
  assert.equal(ownsKeys(el("DIV", ".xterm")), true);
  assert.equal(ownsKeys(el("BUTTON", "dialog")), true);
});

test("nav: sidebar width clamps, and a hard drag left snaps to the icon rail", () => {
  assert.deepEqual(shellWidth(10_000), { w: SHELL_MAX, rail: false });
  assert.deepEqual(shellWidth(SHELL_MIN - 10), { w: SHELL_MIN, rail: false });
  assert.deepEqual(shellWidth(260.4), { w: 260, rail: false });
  assert.equal(shellWidth(80).rail, true);
  assert.deepEqual(shellWidth(NaN), { w: SHELL_DEFAULT, rail: false });
});

test("nav: dock width clamps to 300-560 px; a bad value gives the default", () => {
  assert.equal(dockWidth(10), DOCK_MIN);
  assert.equal(dockWidth(10_000), DOCK_MAX);
  assert.equal(dockWidth(412.4), 412);
  assert.equal(dockWidth(NaN), DOCK_DEFAULT);
});
