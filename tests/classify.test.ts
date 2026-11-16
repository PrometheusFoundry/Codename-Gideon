import { test } from "node:test";
import assert from "node:assert/strict";
import { classifyTask, routeFor } from "../src/classify.ts";

test("kinds", () => {
  const t: [string, string][] = [
    ["Fix the crash when saving", "bugfix"], ["Refactor the board module", "refactor"], ["Review this diff", "review"],
    ["Update the README", "docs"], ["Research which vector db to use", "research"], ["Install the new build", "ops"],
    ["Add a dark mode toggle", "feature"], ["Change the title text", "edit"], ["What does the router do?", "question"],
  ];
  for (const [s, k] of t) assert.equal(classifyTask(s).kind, k, s);
});
test("risk triggers", () => {
  for (const s of ["rotate the api key", "fix login", "open a socket", "spawn a subprocess", "deploy it", "delete old boards", "write a migration", "add stripe payments"])
    assert.equal(classifyTask(s).risk, "high", s);
  assert.equal(classifyTask("rename a button").risk, "low");
});
test("size boundaries", () => {
  const w = (n: number) => Array(n).fill("word").join(" ");
  assert.equal(classifyTask(w(30)).size, "small");
  assert.equal(classifyTask(w(31)).size, "medium");
  assert.equal(classifyTask(w(120)).size, "medium");
  assert.equal(classifyTask(w(121)).size, "large");
  assert.equal(classifyTask("update a.ts and b.ts").size, "medium");
  assert.equal(classifyTask("overhaul everything").size, "large");
});
test("routeFor: security on risk, debugger on bugfix, light tier for tiny edits", () => {
  assert.ok(routeFor(classifyTask("delete the credentials file")).agents.includes("security"));
  assert.ok(routeFor(classifyTask("fix the crash in the parser")).agents.includes("debugger"));
  const r = routeFor(classifyTask("reword the title typo"));
  assert.equal(r.tier, "light");
  assert.ok(r.rationale.length < 200);
  assert.equal(routeFor(classifyTask("add auth to the api")).effort, "high");
});

test("classify: review fixes (token budget, release notes, add error handling)", () => {
  assert.equal(classifyTask("update the token budget display").risk, "low");
  assert.equal(classifyTask("write release notes for 0.9.41").risk, "low");
  assert.equal(classifyTask("add error handling to the parser").kind, "feature");
  assert.equal(classifyTask("rotate the API key used by the planner").risk, "high");
});

test("risk: auth words are high, author words are not", async () => {
  const { classifyTask } = await import("../src/classify.ts");
  for (const t of ["fix the auth flow", "add authentication", "check authz", "authorize the user", "rotate authorizations", "authenticate first", "authn rules", "rename authMiddleware", "leaky auth_token", "authProvider breaks", "authed users", "authorise the user", "authorisation rules"]) assert.equal(classifyTask(t).risk, "high", t);
  for (const t of ["credit the author", "the authored commits", "update authors list", "the authority of the maintainer"]) assert.equal(classifyTask(t).risk, "low", t);
});
