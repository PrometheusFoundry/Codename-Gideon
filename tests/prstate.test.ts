// Tests for src/prstate.ts. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { parsePr, ciVerdict, isPrUrl, drift, type PrLive } from "../src/prstate.ts";
import type { WorkIn } from "../src/agile.ts";

const U = "https://github.com/o/r/pull/1";
const row = (status: string, o: Partial<WorkIn> = {}): WorkIn => ({ id: "w1", title: "T", project: "p", status, agent: "Claude", model: "", url: U, at: 1, ...o });
const pr = (o: Partial<PrLive> = {}): PrLive => ({ url: U, state: "OPEN", draft: false, ci: "green", review: "", head: "abc", ...o });
const probs = (r: WorkIn, l: PrLive) => drift([r], { [U]: l }).map((d) => d.problem);

test("ciVerdict branches", () => {
  assert.equal(ciVerdict(undefined), "none"); assert.equal(ciVerdict([]), "none");
  assert.equal(ciVerdict([{ status: "COMPLETED", conclusion: "SUCCESS" }, { state: "SUCCESS" }, { status: "COMPLETED", conclusion: "SKIPPED" }, { status: "COMPLETED", conclusion: "NEUTRAL" }]), "green");
  assert.equal(ciVerdict([{ status: "IN_PROGRESS" }, { status: "COMPLETED", conclusion: "SUCCESS" }]), "pending");
  assert.equal(ciVerdict([{ state: "PENDING" }]), "pending"); assert.equal(ciVerdict([{ state: "EXPECTED" }]), "pending");
  for (const c of ["FAILURE", "ERROR", "CANCELLED", "TIMED_OUT", "ACTION_REQUIRED", "STARTUP_FAILURE"]) assert.equal(ciVerdict([{ status: "IN_PROGRESS" }, { status: "COMPLETED", conclusion: c }]), "red", c);
  assert.equal(ciVerdict([{ state: "FAILURE" }]), "red");
});

test("parsePr maps gh output and rejects bad input", () => {
  const ok = parsePr(JSON.stringify({ url: U, state: "MERGED", isDraft: false, reviewDecision: "APPROVED", headRefOid: "abc", statusCheckRollup: [{ status: "COMPLETED", conclusion: "SUCCESS" }] }));
  assert.deepEqual(ok, { url: U, state: "MERGED", draft: false, ci: "green", review: "APPROVED", head: "abc" });
  for (const bad of ["", "not json", "null", "[]", "{}", '{"state":"WEIRD"}', '{"state":5}']) assert.equal(parsePr(bad), undefined, bad);
});

test("isPrUrl is strict", () => {
  assert.ok(isPrUrl(U));
  for (const u of ["http://github.com/o/r/pull/1", "https://github.com.evil.com/o/r/pull/1", "https://github.com/o/r/pull/1?x=1", "https://github.com/o/r/pull/1#c", "https://github.com/o/r/issues/1", "https://github.com/o/r/pull/x", "https://github.com/o/r/pull/1/files", "https://evil.com/https://github.com/o/r/pull/1"]) assert.ok(!isPrUrl(u), u);
});

test("drift rules", () => {
  assert.deepEqual(probs(row("done"), pr()), ["board says done, PR still open"]);
  assert.deepEqual(probs(row("done"), pr({ state: "CLOSED" })), ["board says done, PR closed without merge"]);
  assert.deepEqual(probs(row("review"), pr({ ci: "red" })), ["CI is red"]);
  assert.deepEqual(probs(row("done"), pr({ state: "MERGED", ci: "red" })), ["CI is red"]);
  assert.deepEqual(probs(row("working"), pr({ state: "MERGED" })), ["PR merged, board not updated"]);
  assert.deepEqual(probs(row("blocked"), pr({ state: "CLOSED" })), ["PR closed, board still active"]);
  assert.deepEqual(probs(row("review"), pr()), []);
  assert.deepEqual(probs(row("done"), pr({ state: "MERGED" })), []);
  assert.deepEqual(probs(row("cancelled"), pr({ state: "CLOSED" })), []);
  assert.deepEqual(drift([row("done", { url: undefined })], { [U]: pr() }), []);
  assert.deepEqual(drift([row("done")], {}), []);
  const d = drift([row("done")], { [U]: pr() })[0]; assert.equal(d.id, "w1"); assert.equal(d.board, "done"); assert.equal(d.live, "OPEN");
});
