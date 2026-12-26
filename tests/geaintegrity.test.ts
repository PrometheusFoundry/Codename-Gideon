// Phase 4 GEA tests: chain anchor, working-tree fingerprint use, native-check rules, and the gate hook.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
// @ts-ignore plain .mjs without types
import * as L from "../scripts/gealib.mjs";
// @ts-ignore plain .mjs without types
import { nativePlan, isolatedEnv, evaluateNative } from "../skills/engineering/verification/lib/nativecheck.mjs";
import { summarizeGea, type GeaRecord } from "../src/geaevidence.ts";

const mk = (n: number) => { let prev: string | null = null; const out: any[] = []; for (let i = 0; i < n; i++) { const r = L.seal({ schema: L.SCHEMA, id: `r${i}`, profile: "single", checks: [], counts: L.counts([]), verdict: "INCOMPLETE" }, prev); out.push(r); prev = r.hash; } return out; };

test("anchor: an untouched chain, and a chain that only grew, pass", () => {
  const recs = mk(3); const a = L.makeAnchor(recs.slice(0, 2));
  assert.deepEqual(L.checkAnchor(recs, a), []);
  assert.deepEqual(L.checkAnchor(recs.slice(0, 2), a), []);
});
test("anchor: deleted newest records are caught (the plain chain check cannot see this)", () => {
  const recs = mk(3); const a = L.makeAnchor(recs);
  assert.deepEqual(L.verifyChain(recs.slice(0, 2)), []);
  assert.match(L.checkAnchor(recs.slice(0, 2), a)[0], /1 record\(s\) removed/);
});
test("anchor: a whole chain rebuilt with the same length is caught", () => {
  const a = L.makeAnchor(mk(2));
  const other = [L.seal({ schema: L.SCHEMA, id: "x0", profile: "single", checks: [], counts: L.counts([]), verdict: "INCOMPLETE", note: "rewritten" }, null)];
  other.push(L.seal({ ...other[0], id: "x1", note: "again" }, other[0].hash));
  assert.match(L.checkAnchor(other, a)[0], /rewritten/);
});
test("anchor: none saved is not an error, a broken file is, and the anchor never goes down", () => {
  assert.deepEqual(L.checkAnchor(mk(2), null), []);
  assert.match(L.checkAnchor(mk(2), { schema: "x" })[0], /not valid/);
  const a = L.makeAnchor(mk(3));
  assert.equal(L.nextAnchor(mk(2), a), null);
  assert.equal(L.nextAnchor(mk(4), a).count, 4);
  assert.equal(L.nextAnchor(mk(1), null).count, 1);
});

const T0 = Date.parse("2026-12-26T18:00:00Z");
const rec = (tree?: string): GeaRecord => ({ id: "g", profile: "quick", verdict: "VERIFIED", finishedAt: "2026-12-26T18:05:00Z", git: { head: "abc", tree }, checks: [{ id: "test", status: "PASS" }] });
test("tree fingerprint: a record only counts for the exact tree when the caller passes one", () => {
  assert.equal(summarizeGea([rec("t1")], { since: T0, head: "abc", chainOk: true, tree: "t1" })?.id, "g");
  assert.equal(summarizeGea([rec("t1")], { since: T0, head: "abc", chainOk: true, tree: "t2" }), undefined);
  assert.equal(summarizeGea([rec()], { since: T0, head: "abc", chainOk: true, tree: "t1" }), undefined, "an old record with no fingerprint cannot vouch for a tree");
  assert.equal(summarizeGea([rec("t1")], { since: T0, head: "abc", chainOk: true })?.id, "g", "without a fingerprint the old rule stands");
});

test("native: not Windows, or no exe, is NOT_RUN with a reason, never PASS", () => {
  assert.equal(nativePlan({ platform: "linux", root: "/r", exists: () => true }).status, "NOT_RUN");
  const none = nativePlan({ platform: "win32", root: "C:\\r", env: {}, exists: () => false });
  assert.equal(none.status, "NOT_RUN"); assert.match(none.reason, /no built app/);
  assert.equal(nativePlan({ platform: "win32", root: "C:\\r", env: { GIDEON_NATIVE_EXE: "D:\\g.exe" }, exists: (p: string) => p === "D:\\g.exe" }).exe, "D:\\g.exe");
});
test("native: the child never sees the real data folders or any key", () => {
  const e = isolatedEnv({ APPDATA: "C:\\Users\\a\\AppData\\Roaming", LOCALAPPDATA: "C:\\Users\\a\\AppData\\Local", USERPROFILE: "C:\\Users\\a", PATH: "p", NVIDIA_API_KEY: "k", GIDEON_GIDEON_NVIDIA_API_KEY: "k", ANTHROPIC_API_KEY: "k", MY_TOKEN: "k" }, "C:\\tmp\\n", 9333);
  for (const k of ["APPDATA", "LOCALAPPDATA", "USERPROFILE", "HOME", "WEBVIEW2_USER_DATA_FOLDER"]) assert.ok(e[k].startsWith("C:\\tmp\\n"), k);
  for (const k of ["NVIDIA_API_KEY", "GIDEON_GIDEON_NVIDIA_API_KEY", "ANTHROPIC_API_KEY", "MY_TOKEN"]) assert.equal(e[k], undefined, k);
  assert.equal(e.PATH, "p"); assert.match(e.WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS, /remote-debugging-port=9333/);
});
const clean = { consoleErrors: [], pageErrors: [], failedRequests: [], domNodes: 900, longTasks: 0, loadMs: 0, heapMB: 5, navFound: ["a"], navMissing: [] };
test("native: a failed probe fails, and no probe never passes", () => {
  assert.equal(evaluateNative({ ...clean, probes: [{ name: "tauri-shell", ok: true }] }).status, "PASS");
  assert.equal(evaluateNative({ ...clean, probes: [{ name: "run_cmd-node", ok: false, detail: "denied" }] }).status, "FAIL");
  assert.equal(evaluateNative({ ...clean }).status, "FAIL");
});

test("gate hook: a failing gate leaves one proposal and runs nothing else; the CLI shows and checks the anchor", () => {
  const dir = mkdtempSync(join(tmpdir(), "gea-anchor-"));
  const env = { ...process.env, GEA_ANCHOR_DIR: dir };
  try {
    const a = spawnSync(process.execPath, ["scripts/gea.mjs", "anchor"], { encoding: "utf8", env });
    assert.equal(a.status, 0); assert.match(a.stdout, /no anchor saved yet/);
    const r = spawnSync(process.execPath, ["scripts/gea.mjs", "report", "--verify"], { encoding: "utf8", env });
    assert.match(r.stdout, /NOT CHECKED against an outside anchor|verified; anchor ok/);
    assert.deepEqual(readdirSync(dir), [], "report --verify never writes an anchor");
    const g = readFileSync("scripts/gate.mjs", "utf8");
    assert.match(g, /propose", "ci-failure"/); assert.doesNotMatch(g, /decide/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
