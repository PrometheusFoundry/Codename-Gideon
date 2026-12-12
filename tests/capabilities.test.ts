import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { validate, active, type Capability, type Manifest } from "../src/capabilities/registry.ts";
import { candidates, riskLevel, selectCapabilities, hint, engineeringHint, MANIFESTS } from "../src/capabilities/select.ts";
import { evaluateGates, gatesVerdict, type GateFacts } from "../src/capabilities/gates.ts";
import { classifyTask } from "../src/classify.ts";
import { DEFAULT_SETTINGS } from "../src/types.ts";
import mstack from "../src/capabilities/mstack.ts";
import pstack from "../src/capabilities/pstack.ts";
import gstack from "../src/capabilities/gstack.ts";
import astack from "../src/capabilities/astack.ts";
import { checkPlan, checkHandoff } from "../src/capabilities/checks.ts";

const text = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
// mission.ts imports Tauri and the DOM, so the roster is read as text, like tests/mission-contract.test.ts.
const roster = [...text("../src/mission.ts").slice(text("../src/mission.ts").indexOf("export const ROSTER")).matchAll(/^  "?([A-Za-z-]+)"?: \{$/gm)].map((m) => m[1]).slice(0, 10);
const REAL = [mstack, pstack, gstack, astack];

const cap = (o: Partial<Capability> = {}): Capability => ({ id: "x.one", source: "x", upstreamPath: "a/b.md", localVersion: "0.1.0", reuse: "concept", description: "d", requires: [], roles: ["coder"], tier: "general", permissions: ["read"], gate: null, brief: "Do the thing.", enabled: true, status: "ready", ...o });
const man = (caps: Capability[], o: Partial<Manifest> = {}): Manifest => ({ source: "x", url: "https://example.com/x", commit: "a".repeat(40), licence: "MIT", copyright: "c", capabilities: caps, ...o });

test("roster has the ten runtime roles", () => assert.deepEqual(roster.sort(), ["Explore", "architect", "coder", "debugger", "docs", "quick-edit", "researcher", "reviewer", "security", "tester"].sort()));

test("the four real manifests validate", () => assert.deepEqual(validate(REAL, roster), []));
test("only mstack capabilities with a brief are ready; the rest are planned with no brief", () => {
  const all = REAL.flatMap((m) => m.capabilities);
  assert.ok(all.length >= 15);
  assert.ok(all.every((c) => (c.status === "ready") === (c.source === "mstack" && !!c.brief)));
  assert.deepEqual(active(REAL, []).map((c) => c.id).sort(), ["mstack.brainstorm-spec", "mstack.code-review", "mstack.diagnose", "mstack.handoff-check", "mstack.plan-check", "mstack.receive-review", "mstack.verify"]);
});
test("every ready brief is one plain line within 1200 characters, under 500 for the five task briefs, with no model, routing or git-write words", () => {
  for (const c of active(REAL, [])) {
    assert.ok(c.brief.length <= 1200 && !/[\r\n]/.test(c.brief), c.id);
    if (c.roles.length) assert.ok(c.brief.length < 500, `${c.id} ${c.brief.length}`);
    assert.ok(!/\b(opus|sonnet|haiku|nvidia|qwen|budget|approv\w*|commit|push|merge|spawn|delegate)\b/i.test(c.brief), c.id);
  }
});
test("validate reports a bad commit, unknown role, duplicate id and a ready capability with no brief", () => {
  const p = validate([man([cap({ roles: ["wizard"] }), cap({ brief: "" })], { commit: "abc" })], roster);
  for (const s of ["commit", "wizard", "duplicate", "brief"]) assert.ok(p.some((x) => x.includes(s)), s);
});
test("validate rejects a brief over 1200 characters and an id from another source", () => {
  const p = validate([man([cap({ brief: "x".repeat(1201) }), cap({ id: "y.two" })])], roster);
  assert.ok(p.some((x) => x.includes("1200")) && p.some((x) => x.includes("y.two")));
});
test("no manifest imports another manifest or anything but the registry type", () => {
  for (const n of readdirSync(new URL("../src/capabilities/", import.meta.url)).filter((f) => /^[mpga]stack\.ts$/.test(f))) {
    const imports = [...text(`../src/capabilities/${n}`).matchAll(/^import .*$/gm)].map((m) => m[0]);
    assert.ok(imports.every((l) => /^import type .* from "\.\/registry\.ts"/.test(l)), `${n}: ${imports.join(";")}`);
  }
});
test("active drops planned, disabled and user-disabled capabilities", () => {
  const m = man([cap({ id: "x.a" }), cap({ id: "x.b", status: "planned" }), cap({ id: "x.c", enabled: false }), cap({ id: "x.d" })]);
  assert.deepEqual(active([m], ["x.d"]).map((c) => c.id), ["x.a"]);
});

test("risk levels: docs 0, small fix 1, feature 2, risk words or paths 3", () => {
  assert.equal(riskLevel(classifyTask("update the readme")), 0);
  assert.equal(riskLevel(classifyTask("fix the typo in the title"), ["src/ui.ts"]), 1);
  assert.equal(riskLevel(classifyTask("add an export button to the report page"), ["src/a.ts", "src/b.ts"]), 2);
  assert.equal(riskLevel(classifyTask("fix the login password check")), 3);
  for (const f of ["src-tauri/src/lib.rs", ".github/workflows/ci.yml", "src/budget.ts", "src/approval.ts", "src/settings.ts", "scripts/installer.ps1", "config/.env", "src/guard.ts"]) assert.equal(riskLevel(classifyTask("tweak the label"), [f]), 3, f);
});
test("a docs-only file list is 0 even for a code-sounding task; unknown file types fall higher", () => {
  assert.equal(riskLevel(classifyTask("update the notes"), ["docs/a.md"]), 0);
  assert.ok(riskLevel(classifyTask("fix the typo in the title"), ["src/ui.zzz"]) > riskLevel(classifyTask("fix the typo in the title"), ["src/ui.ts"]));
});

test("risk: task text with merge/push/rebase/force is 3; package and rust files are risk paths", () => {
  for (const t of ["merge the branch", "please push it", "rebase onto main", "force the update"]) assert.equal(riskLevel(classifyTask(t), [], t), 3, t);
  assert.notEqual(riskLevel(classifyTask("fix the typo in the title"), ["src/ui.ts"], "fix the typo in the title"), 3);
  for (const f of ["package.json", "package-lock.json", "src-tauri/Cargo.toml", "Cargo.lock", "core/src/x.rs"]) assert.equal(riskLevel(classifyTask("tweak the label"), [f]), 3, f);
  const t = classifyTask("merge the branch");
  assert.equal(engineeringHint("merge the branch"), hint(t, 3, active(MANIFESTS, [])));
});
test("risk: whole segments and stems only; docs are 0; .env, secrets and .github always 3", () => {
  for (const f of ["src/hooks/a.ts", "src/hook.ts", "src/settingscheck.ts"]) assert.equal(riskLevel(classifyTask("tweak the label"), [f]), 3, f);
  assert.notEqual(riskLevel(classifyTask("tweak the label"), ["src/whooks.ts"]), 3);
  assert.equal(riskLevel(classifyTask("tweak the label"), ["docs/settings.md"]), 0);
  for (const f of [".env.local", "config/secrets.md", ".github/README.md"]) assert.equal(riskLevel(classifyTask("tweak the label"), [f]), 3, f);
});

const ready = (n: number, o: Partial<Capability> = {}) => Array.from({ length: n }, (_, i) => cap({ id: `x.c${i}`, brief: `brief ${i}`, ...o }));
test("at most three capabilities with a brief are selected, none at R0, none without a brief", () => {
  const t = classifyTask("add an export button to the report page");
  assert.equal(selectCapabilities(t, 2, ready(6)).length, 3);
  assert.deepEqual(selectCapabilities(t, 0, ready(6)), []);
  assert.deepEqual(selectCapabilities(t, 2, ready(2, { brief: "" })), []);
  assert.deepEqual(selectCapabilities(t, 2, ready(2, { roles: ["docs"] })), []); // a docs-only role is not routed on a feature task
});
test("hint is empty when nothing is selected and one line otherwise", () => {
  const t = classifyTask("add an export button to the report page");
  assert.equal(hint(t, 2, []), "");
  const h = hint(t, 2, [cap({ brief: "line one\nline two" })]);
  assert.ok(h.startsWith(" | ") && !h.includes("\n") && h.includes("x.one"));
  assert.equal(engineeringHint("update the readme"), ""); // R0 docs: no brief
});

const evidence = { tests: "pass", review: "pass", codeChanged: true } as const;
const good: GateFacts = { requirementsApproved: true, planApproved: true, branch: "feat/x", isWorktree: true, evidence, securityVerdict: "pass", fullTestAfterLastEdit: true, verdict: "verified", cleanTree: true, merging: false };
const res = (level: 0 | 1 | 2 | 3, f: Partial<GateFacts> = {}) => evaluateGates(level, { ...good, ...f });
const by = (g: ReturnType<typeof res>, n: number) => g.find((x) => x.n === n)!;

test("all ten gates are always evaluated, each with evidence text", () => {
  for (const l of [0, 1, 2, 3] as const) { const g = res(l); assert.deepEqual(g.map((x) => x.n), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]); assert.ok(g.every((x) => x.evidence.length > 0)); }
});
test("mandatory sets per level; the rest read NOT APPLICABLE", () => {
  const mand = (g: ReturnType<typeof res>) => g.filter((x) => x.result !== "NOT APPLICABLE").map((x) => x.n);
  assert.deepEqual(mand(res(0)), [3, 8]);
  assert.deepEqual(mand(res(1)), [3, 4, 7, 8]);
  assert.deepEqual(mand(res(2)), [1, 2, 3, 4, 6, 7, 8, 9]);
  assert.deepEqual(mand(res(2, { riskPathChanged: true })), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.deepEqual(mand(res(3)), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
});
test("missing evidence on a mandatory gate is BLOCKED, never PASS", () => {
  const g = evaluateGates(3, { merging: false });
  for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9]) assert.equal(by(g, n).result, "BLOCKED", `gate ${n}`);
  assert.equal(gatesVerdict(g), false);
});
test("failing facts give FAIL: tests, review, security, stale full test, main branch, failed verdict", () => {
  assert.equal(by(res(3, { evidence: { ...evidence, tests: "fail" } }), 4).result, "FAIL");
  assert.equal(by(res(3, { evidence: { ...evidence, review: "fail" } }), 6).result, "FAIL");
  assert.equal(by(res(3, { securityVerdict: "fail" }), 5).result, "FAIL");
  assert.equal(by(res(3, { fullTestAfterLastEdit: false }), 7).result, "FAIL");
  assert.equal(by(res(3, { branch: "main" }), 3).result, "FAIL");
  assert.equal(by(res(3, { verdict: "failed" }), 8).result, "FAIL");
  assert.equal(by(res(3, { verdict: "unverified" }), 8).result, "BLOCKED");
});
test("review is not needed when no code changed", () => assert.equal(by(res(2, { evidence: { tests: "pass", review: "none", codeChanged: false } }), 6).result, "PASS"));
test("gate 3: main or master in any form fails; detached HEAD blocks; feature names pass", () => {
  for (const b of ["origin/main", "refs/heads/master", "MAIN", "Master"]) assert.equal(by(res(1, { branch: b }), 3).result, "FAIL", b);
  assert.equal(by(res(1, { branch: "HEAD" }), 3).result, "BLOCKED");
  assert.equal(by(res(1, { branch: "feat/main-menu" }), 3).result, "PASS");
});
test("gate 6: no review passes only when codeChanged is false", () => {
  const ev = (codeChanged?: boolean) => ({ tests: "pass", review: "none", ...(codeChanged === undefined ? {} : { codeChanged }) }) as any;
  assert.equal(by(res(2, { evidence: ev(false) }), 6).result, "PASS");
  assert.equal(by(res(2, { evidence: ev(true) }), 6).result, "BLOCKED");
  assert.equal(by(res(2, { evidence: ev() }), 6).result, "BLOCKED");
});

test("gate 9 passes only when mandatory gates 1-8 pass and the tree is clean", () => {
  assert.equal(by(res(3), 9).result, "PASS");
  assert.equal(by(res(3, { cleanTree: false }), 9).result, "FAIL");
  assert.equal(by(res(3, { cleanTree: undefined }), 9).result, "BLOCKED");
  assert.equal(by(res(3, { evidence: { ...evidence, tests: "fail" } }), 9).result, "FAIL");
  assert.equal(by(res(3, { planApproved: false }), 9).result, "BLOCKED");
});
test("gate 10 is mandatory whenever merging, at every level, and needs the user's click", () => {
  for (const l of [0, 1, 2, 3] as const) {
    assert.equal(by(res(l, { merging: false }), 10).result, "NOT APPLICABLE");
    assert.equal(by(res(l, { merging: true }), 10).result, "BLOCKED");
    assert.equal(by(res(l, { merging: true, mergeApprovedByUser: true }), 10).result, "PASS");
  }
  assert.equal(gatesVerdict(res(3, { merging: true })), false);
  assert.equal(gatesVerdict(res(3, { merging: true, mergeApprovedByUser: true })), true);
  assert.equal(gatesVerdict(res(3)), true);
});

test("the engineering layer is off by default and the pipeline no longer auto-merges by default", () => {
  assert.equal(DEFAULT_SETTINGS.engineeringLayer, false);
  assert.ok(/\?\?= \{ request: "", models: \{ \.\.\.DEFAULT_MODELS \}, autoMerge: false/.test(text("../src/pipeline.ts")));
  assert.ok(!text("../SECURITY.md").includes("`autoMerge` defaults to on"));
});
test("mission appends the hint only when the layer is on", () => {
  const m = text("../src/mission.ts");
  assert.ok(m.includes("host.engineering?.() ? engineeringHint("));
});

test("a review task at R0 still gets its checklist; a docs task gets nothing", () => {
  const cap = { ...gstack.capabilities[0], id: "gstack.synthetic", roles: ["reviewer", "docs"], brief: "check", status: "ready" as const };
  const pick = (t: string) => { const k = classifyTask(t); return selectCapabilities(k, riskLevel(k), [cap]).length; };
  assert.equal(pick("review the canvas layout"), 1);
  assert.equal(pick("docs for the canvas layout"), 0);
});

const picked = (t: string, files?: string[]) => { const k = classifyTask(t); return selectCapabilities(k, riskLevel(k, files, t), candidates(t)).map((c) => c.id.replace("mstack.", "")); };
test("realistic tasks select the expected mstack briefs, at most three", () => {
  assert.deepEqual(picked("add an export button to the report page"), ["verify"]);
  assert.deepEqual(picked("fix the crash when saving a board"), ["diagnose", "verify"]);
  assert.deepEqual(picked("review the canvas layout code"), ["code-review"]);
  assert.ok(picked("fix the review findings in the export button").includes("receive-review")); // only when the task mentions a review
  assert.deepEqual(picked("add a new export pipeline with " + "many steps ".repeat(70)), ["brainstorm-spec", "verify"]);
  for (const t of ["update the readme", "add an export button to the report page", "refactor the board loader", "fix the login password check"]) assert.ok(picked(t).length <= 3, t);
});
test("R0 docs tasks get no mstack brief", () => {
  assert.deepEqual(picked("update the readme"), []);
  assert.deepEqual(picked("tweak the label", ["docs/a.md"]), []);
  assert.equal(engineeringHint("update the readme"), "");
});
test("with the layer off the dispatch text is unchanged: mission only appends the hint behind the setting", () => {
  const m = text("../src/mission.ts");
  assert.ok(m.includes('Routing hint: ${routeFor(classifyTask(c.task || c.pending)).rationale}${host.engineering?.() ? engineeringHint(c.task || c.pending) : ""}`'));
  assert.equal(DEFAULT_SETTINGS.engineeringLayer, false);
});

const PLAN = (w: object[]) => JSON.stringify({ summary: "s", workers: w });
const W = (o: object = {}) => ({ id: "w1", title: "t", task: "do it", acceptance: ["AC-1 works"], verify: "npm test", depends_on: [], ...o });
test("checkPlan passes a complete plan, also with text around the JSON", () => {
  assert.deepEqual(checkPlan(PLAN([W(), W({ id: "w2", depends_on: ["w1"] })])), []);
  assert.deepEqual(checkPlan("Here is the plan:\n" + PLAN([W()]) + "\nDone."), []);
});
test("checkPlan reports bad JSON, empty workers, missing fields, duplicate ids, unknown, self and cyclic dependencies", () => {
  assert.ok(checkPlan("no plan here")[0].includes("no JSON"));
  assert.ok(checkPlan("{ nope }")[0].includes("not valid JSON"));
  assert.deepEqual(checkPlan(PLAN([])), ["plan has no workers"]);
  const p = checkPlan(PLAN([W({ acceptance: [], verify: " " }), W({ task: "", title: "" }), W({ depends_on: ["w1", "zzz"] })])).join("|");
  for (const s of ["no acceptance criteria", "no verify step", "no task or title", "duplicate id", "unknown worker zzz"]) assert.ok(p.includes(s), s);
  assert.ok(checkPlan(PLAN([W({ depends_on: ["w1"] })]))[0].includes("itself"));
  assert.ok(checkPlan(PLAN([W({ depends_on: ["w2"] }), W({ id: "w2", depends_on: ["w1"] })])).some((x) => x.includes("cycle")));
});
const HAND = "Goal: add the export button. Done: the button and its click handler in src/report.ts. Left: the test for the empty report and the docs line. Gotchas: the report page loads lazily.";
test("checkHandoff passes a full brief and reports empty, short, missing parts, placeholders and secrets without echoing them", () => {
  assert.deepEqual(checkHandoff(HAND), []);
  assert.deepEqual(checkHandoff("  "), ["handoff is empty"]);
  assert.ok(checkHandoff("fix it").some((x) => x.includes("too short")));
  assert.ok(checkHandoff("x".repeat(100)).length >= 3);
  assert.ok(checkHandoff(HAND + " Next: <path> TBD").some((x) => x.includes("placeholder")));
  const bad = checkHandoff(HAND + "\nkey is " + "sk-ant-" + "a".repeat(20));
  assert.ok(bad.some((x) => x.includes("line 2")) && !bad.join().includes("sk-ant"));
});
test("checkHandoff is wired into main.ts only behind the engineeringLayer setting, as a warning", () => {
  const m = text("../src/main.ts");
  assert.ok(m.includes('if (settings().engineeringLayer) for (const p of handoffProblems(brief)) logEvent(`Handoff check: ${p}`, fromId, "warn");'));
});
