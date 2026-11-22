import { test } from "node:test";
import assert from "node:assert/strict";
import { ghArgs, ghRows } from "../src/github.ts";

test("gh rows: PRs mark open drafts, issues and commits keep their links, branches link to the repo tree", () => {
  const prs = ghRows("prs", JSON.stringify([
    { number: 4, title: "WIP", state: "OPEN", isDraft: true, author: { login: "a" }, updatedAt: "2026-11-22T00:00:00Z", url: "https://github.com/o/r/pull/4" },
    { number: 3, title: "Done", state: "MERGED", isDraft: false, author: { login: "b" }, updatedAt: "", url: "https://github.com/o/r/pull/3" },
  ]));
  assert.deepEqual(prs.map((r) => [r.id, r.tag, r.who]), [["#4", "draft", "a"], ["#3", "merged", "b"]]);
  assert.equal(ghRows("issues", '[{"number":1,"title":"Bug","state":"CLOSED","author":{"login":"c"},"url":"u"}]')[0].tag, "closed");
  assert.equal(ghRows("branches", '[{"name":"feat/x y","sha":"abc1234"}]', "https://github.com/o/r")[0].url, "https://github.com/o/r/tree/feat%2Fx%20y");
  assert.equal(ghRows("commits", '[{"sha":"abc1234","msg":"Fix","who":"d","at":"2026-11-22T00:00:00Z","url":"https://github.com/o/r/commit/abc"}]')[0].title, "Fix");
});

test("gh rows: bad or non-array output gives no rows", () => {
  assert.deepEqual(ghRows("prs", "not json"), []);
  assert.deepEqual(ghRows("issues", '{"message":"Not Found"}'), []);
});

test("gh args: lists ask for all states and the API calls use gh's repo placeholders", () => {
  assert.ok(ghArgs("prs").includes("all") && ghArgs("issues").includes("all"));
  assert.match(ghArgs("branches")[1], /^repos\/\{owner\}\/\{repo\}\/branches/);
  assert.match(ghArgs("commits")[1], /^repos\/\{owner\}\/\{repo\}\/commits/);
});
