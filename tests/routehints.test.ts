import { test } from "node:test";
import assert from "node:assert/strict";
import { routeHints, hintBlock } from "../src/agentstats.ts";
import type { OutcomeIn } from "../src/agile.ts";

let t = 0;
const task = (role: string, model: string, verdict: string): OutcomeIn[] => {
  const id = `t${++t}`, base = { at: t, mission: id, task: id, project: "p" };
  return [{ ...base, kind: "run", role, model, verdict: "done" }, { ...base, kind: "mission", role: "orchestrator", model: "opus", verdict }];
};
const many = (n: number, role: string, model: string, verdict: string) => Array.from({ length: n }, () => task(role, model, verdict)).flat();
const defs = { "quick-edit": "haiku", coder: "sonnet" };

test("a weak default on haiku suggests sonnet; too few judged tasks say nothing", () => {
  assert.match(routeHints(many(5, "quick-edit", "haiku", "failed"), defs)["quick-edit"], /0 of 5 .*haiku.*try sonnet/);
  assert.deepEqual(routeHints(many(4, "quick-edit", "haiku", "failed"), defs), {});
});
test("haiku doing as well as the sonnet default is suggested as the cheaper choice; a sonnet failure never suggests opus", () => {
  const rows = [...many(5, "coder", "sonnet", "verified"), ...many(5, "coder", "claude-haiku-5-5", "verified")];
  assert.match(routeHints(rows, defs).coder, /haiku.*cheaper/);
  assert.deepEqual(routeHints(many(6, "coder", "sonnet", "failed"), defs), {});
});
test("sonnet with a bad record of its own is not suggested; another role's record and free-model runs do not count", () => {
  const rows = [...many(5, "quick-edit", "haiku", "failed"), ...many(5, "quick-edit", "sonnet", "failed")];
  assert.deepEqual(routeHints(rows, defs), {});
  assert.deepEqual(routeHints([...many(5, "coder", "sonnet", "failed"), ...many(5, "quick-edit", "haiku", "verified")], defs), {});
  assert.deepEqual(routeHints(many(5, "quick-edit", "free", "failed"), defs), {});
  assert.equal(hintBlock({}), "");
});
