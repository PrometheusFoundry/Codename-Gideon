// GEA (Gideon Engineering Assurance) verification library. Pure functions: profiles, roll-up, parsers, evidence hashing.
// The CLI (scripts/gea.mjs) runs the checks; GIDEON (the orchestrator) decides acceptance from the evidence. No agent accepts its own work.
import { createHash } from "node:crypto";

export const SCHEMA = "gea.evidence/1";

/** Statuses. Only PASS counts as passed. NOT_APPLICABLE is a rule-based skip (for example no tests impacted by a docs-only change). */
export const STATUSES = ["PASS", "FAIL", "NOT_RUN", "BLOCKED", "NOT_APPLICABLE"];

/** Check catalogue. `impl:false` means the check is named by the spec but has no implementation yet; it reports NOT_RUN, never PASS. */
export const CHECKS = {
  typecheck: { desc: "tsc --noEmit", impl: true },
  lint: { desc: "oxlint src scripts tests (errors fail, warnings are a backlog); architecture rules join in Phase C", impl: true },
  test: { desc: "unit tests (impacted tests in quick, all tests otherwise)", impl: true },
  "rust-test": { desc: "cargo test -p gideon-core", impl: true },
  build: { desc: "vite build", impl: true },
  security: { desc: "repo scan: secrets, invalid JSON, nested repos (scripts/check.mjs repo)", impl: true },
  runtime: { desc: "serve dist/, drive it over CDP with a stubbed native layer: errors, nav, DOM, load, heap vs budget (needs dist/ and a Chrome or Edge)", impl: true },
  native: { desc: "real built app on Windows: starts it with a throwaway data folder, drives it over DevTools, makes one real native call (needs a built gideon.exe)", impl: true },
  regression: { desc: "full test suite, no impact filter", impl: true },
  performance: { desc: "LLM latency regression (scripts/perf.mjs --check)", impl: true },
  arch: { desc: "architecture rules: no import cycles, tested core modules free of DOM and Tauri, forbidden patterns (gideon-verify arch)", impl: true },
  "feature-map": { desc: "feature map is valid and covers every source module (gideon-verify map check)", impl: true },
  audit: { desc: "npm audit --omit=dev (needs network)", impl: true },
};

/** Profile = ordered required checks plus optional checks. An optional check that did not run is shown, and does not block. */
export const PROFILES = {
  quick: { required: ["typecheck", "lint", "arch", "test"], optional: [] },
  standard: { required: ["typecheck", "lint", "regression", "build", "rust-test", "security", "arch", "feature-map"], optional: [] },
  deep: { required: ["typecheck", "lint", "regression", "build", "rust-test", "security", "arch", "feature-map"], optional: ["performance", "runtime", "native"] },
  release: { required: ["typecheck", "lint", "regression", "build", "rust-test", "security", "arch", "feature-map", "audit"], optional: ["performance", "runtime", "native"], needsApproval: true },
};

export function resolveProfile(name) {
  const p = PROFILES[name];
  if (!p) throw new Error(`unknown profile "${name}"; use ${Object.keys(PROFILES).join(", ")}`);
  return { name, ...p, optional: p.optional ?? [], needsApproval: !!p.needsApproval };
}

/**
 * Roll the check results up into one verdict.
 *   FAILED      a check failed (required or optional)
 *   INCOMPLETE  a required check is NOT_RUN or BLOCKED (never reads as passed)
 *   VERIFIED    every required check passed or was not applicable, and at least one passed
 *   AWAITING_APPROVAL  as VERIFIED, but the profile needs the maintainer's approval (release)
 * Exit codes for the CLI: VERIFIED 0, FAILED 1, INCOMPLETE 3, AWAITING_APPROVAL 4.
 */
export function rollUp(profile, checks) {
  const byId = new Map(checks.map((c) => [c.id, c]));
  const reasons = [];
  let failed = false, incomplete = false, passed = 0;
  for (const id of profile.required) {
    const c = byId.get(id);
    if (!c) { incomplete = true; reasons.push(`${id}: not run`); continue; }
    if (c.status === "FAIL") { failed = true; reasons.push(`${id}: failed`); }
    else if (c.status === "NOT_RUN" || c.status === "BLOCKED") { incomplete = true; reasons.push(`${id}: ${c.status.toLowerCase().replace("_", " ")}${c.reason ? ` (${c.reason})` : ""}`); }
    else if (c.status === "PASS") passed++;
  }
  for (const id of profile.optional) { const c = byId.get(id); if (c && c.status === "FAIL") { failed = true; reasons.push(`${id}: failed`); } }
  let verdict = failed ? "FAILED" : incomplete ? "INCOMPLETE" : passed === 0 ? "INCOMPLETE" : profile.needsApproval ? "AWAITING_APPROVAL" : "VERIFIED";
  if (verdict === "INCOMPLETE" && !reasons.length) reasons.push("no required check passed");
  return { verdict, reasons };
}
export const EXIT = { VERIFIED: 0, FAILED: 1, INCOMPLETE: 3, AWAITING_APPROVAL: 4 };

export const counts = (checks) => Object.fromEntries(STATUSES.map((s) => [s, checks.filter((c) => c.status === s).length]));

// ---------- output parsers ----------
/** node --test summary: "ℹ tests 471 / ℹ pass 471 / ℹ fail 0 / ℹ skipped 0" -> counts or null when no summary was printed. */
export function parseNodeTest(out) {
  const n = (k) => { const m = new RegExp(`^\\W*${k} (\\d+)\\s*$`, "im").exec(out); return m ? +m[1] : null; };
  const tests = n("tests"), pass = n("pass"), fail = n("fail"), skipped = n("skipped");
  if (tests === null || pass === null || fail === null) return null;
  return { tests, pass, fail, skipped: skipped ?? 0 };
}
/** Failing test files from node --test output ("✖ tests\\x.test.ts" lines). */
export function parseNodeTestFailures(out) {
  return [...new Set([...out.matchAll(/^\W*✖ (tests[\\/][\w.-]+\.test\.ts)/gm)].map((m) => m[1].replace(/\\/g, "/")))];
}
/** Names of failing test cases ("✖ name (1.2ms)"), without the file-level lines and the "failing tests:" heading. */
export function parseFailedTests(out) {
  return [...new Set([...out.matchAll(/^\W*✖ (.+?) \([\d.]+ms\)\s*$/gm)].map((m) => m[1]).filter((n) => !/^tests[\\/]/.test(n) && n !== "failing tests:"))];
}
/** tsc errors: "src/a.ts(3,5): error TS2322: msg" -> [{file,line,col,code,message}]. */
export function parseTsc(out) {
  return [...out.matchAll(/^(.+?)\((\d+),(\d+)\): error (TS\d+): (.*)$/gm)].map((m) => ({ file: m[1].replace(/\\/g, "/"), line: +m[2], col: +m[3], code: m[4], message: m[5].trim() }));
}
/** check.mjs lines: "FAIL area: message (path)". */
export function parseCheckFindings(out) {
  return [...out.matchAll(/^(FAIL|WARN) (\w+): (.*) \((.*)\)$/gm)].map((m) => ({ level: m[1], area: m[2], message: m[3], path: m[4] }));
}
/** cargo test: "test result: ok. 12 passed; 0 failed; 1 ignored" summed over binaries. */
export function parseCargoTest(out) {
  let passed = 0, failed = 0, ignored = 0, seen = false;
  for (const m of out.matchAll(/test result: \w+\. (\d+) passed; (\d+) failed; (\d+) ignored/g)) { seen = true; passed += +m[1]; failed += +m[2]; ignored += +m[3]; }
  return seen ? { passed, failed, ignored } : null;
}
export const looksOffline = (out) => /ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ETIMEDOUT|network request|audit endpoint returned an error/i.test(out);

/** Keep the last lines of output and mask anything that looks like a key, so evidence files never carry a secret. */
export function tail(out, lines = 40) {
  const t = String(out ?? "").split(/\r?\n/).slice(-lines).join("\n");
  return t.replace(/nvapi-[A-Za-z0-9_-]{20,}|sk-ant-[A-Za-z0-9_-]{20,}|ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}/g, "[REDACTED]");
}

// ---------- evidence record: canonical JSON, content hash, hash chain ----------
const canon = (v) => Array.isArray(v) ? `[${v.map(canon).join(",")}]` : v && typeof v === "object" ? `{${Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canon(v[k])}`).join(",")}}` : JSON.stringify(v);
export const sha256 = (s) => createHash("sha256").update(s).digest("hex");
/** Hash of a record without its own `hash` field. It covers `prev`, so records form a chain. */
export function hashRecord(rec) { const { hash, ...rest } = rec; return sha256(canon(rest)); }
export function seal(rec, prev) { const r = { ...rec, prev: prev ?? null }; return { ...r, hash: hashRecord(r) }; }
/** Re-checks one record: schema, hash, and that its counts and verdict follow from its checks. A hand-edited file fails here. */
export function verifyRecord(rec) {
  const errs = [];
  if (!rec || rec.schema !== SCHEMA) return ["not a GEA evidence record"];
  if (rec.hash !== hashRecord(rec)) errs.push("hash mismatch: the record was edited after it was written");
  try {
    // Profiles change over time; a record is checked against the definition it was run with.
    const profile = rec.profile === "single" ? null : rec.profileDef ?? resolveProfile(rec.profile);
    if (profile) { const r = rollUp(profile, rec.checks); if (r.verdict !== rec.verdict) errs.push(`verdict ${rec.verdict} does not follow from the checks (${r.verdict})`); }
  } catch (e) { errs.push(String(e.message)); }
  if (JSON.stringify(counts(rec.checks)) !== JSON.stringify(rec.counts)) errs.push("counts do not match the checks");
  return errs;
}
/** Checks a list of records, oldest first: each must verify, and each `prev` must be the hash of the one before. */
export function verifyChain(recs) {
  const errs = [];
  recs.forEach((r, i) => {
    for (const e of verifyRecord(r)) errs.push(`${r.id ?? i}: ${e}`);
    if (i > 0 && r.prev !== recs[i - 1].hash) errs.push(`${r.id ?? i}: chain broken (prev does not match the record before it)`);
  });
  return errs;
}

// ---------- chain anchor (Phase 4) ----------
// A hash chain proves the records agree with each other. It cannot show that the newest ones were deleted, or that the whole chain was
// rewritten. An anchor is the chain's length and head hash, saved OUTSIDE the repository (see anchorPath in gea.mjs). It never goes down:
// fewer records than the anchor, or a different hash at the anchored position, is reported as tampering.
// Limit: whoever can write both places can still change both. This guards against edits made inside the repo and against accidents.
export const ANCHOR_SCHEMA = "gea.anchor/1";
export function makeAnchor(recs, now = new Date()) {
  const last = recs.at(-1);
  return { schema: ANCHOR_SCHEMA, count: recs.length, head: last?.hash ?? null, headId: last?.id ?? null, savedAt: now.toISOString() };
}
/** Problems found when comparing the records with a saved anchor. `anchor` null (none saved yet) is not a problem, the caller says "not checked". */
export function checkAnchor(recs, anchor) {
  if (!anchor) return [];
  if (anchor.schema !== ANCHOR_SCHEMA || !Number.isInteger(anchor.count) || anchor.count < 0) return ["anchor file is not valid"];
  if (anchor.count === 0) return [];
  if (recs.length < anchor.count) return [`${anchor.count - recs.length} record(s) removed: the anchor saw ${anchor.count}, the folder has ${recs.length}`];
  if (recs[anchor.count - 1].hash !== anchor.head) return [`chain rewritten: record ${anchor.count} no longer has the hash the anchor saved (${anchor.headId ?? "?"})`];
  return [];
}
/** The anchor to save after a run: only ever moves forward. Returns null when the chain is shorter than the saved anchor (do not lower it). */
export function nextAnchor(recs, saved, now = new Date()) {
  if (saved && Number.isInteger(saved.count) && recs.length < saved.count) return null;
  return makeAnchor(recs, now);
}
