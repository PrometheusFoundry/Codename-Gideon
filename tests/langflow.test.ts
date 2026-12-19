// Tests for src/langflow.ts. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { startScript, stopScript, syncProject, startProgress, pollEveryMs, START_TIMEOUT_MS, type Run } from "../src/langflow.ts";

test("startScript: quotes a home path with an apostrophe, stays off Desktop's port", () => {
  const s = startScript("C:/Users/o'neil");
  assert.ok(s.includes("o''neil"));
  assert.ok(s.includes("'7861'"));
  assert.ok(!s.includes("7860"));
});

// A fake Langflow: records calls, answers like the REST API.
function fake(state: { projects: { id: string; name: string; flows: { id: string; name: string }[] }[]; calls: string[] }): Run {
  return async (_p, args, stdin) => {
    const method = args[args.indexOf("-X") + 1], url = args[args.length - 1].replace("http://127.0.0.1:7861/api/v1", "");
    state.calls.push(`${method} ${url}`);
    const body = stdin ? JSON.parse(stdin) : undefined;
    let out: unknown = null;
    if (url === "/auto_login") out = { access_token: "t" };
    else if (url === "/projects/" && method === "GET") out = state.projects.map(({ id, name }) => ({ id, name }));
    else if (url === "/projects/") { const p = { id: `p${state.projects.length}`, name: body.name, flows: [] }; state.projects.push(p); out = p; }
    else if (url.startsWith("/projects/")) out = state.projects.find((p) => url.endsWith(p.id));
    else if (url === "/flows/") { const f = { id: "f1", name: body.name }; state.projects.find((p) => p.id === body.folder_id)!.flows.push(f); out = f; }
    else out = { id: url.split("/").pop() };
    return { code: 0, stdout: `${JSON.stringify(out)}\n200` };
  };
}
const flow = (n: number) => ({ name: "Gideon · Web", description: "d", data: { nodes: [n] } });

test("syncProject: creates once, skips when unchanged, updates only its own flow", async () => {
  const st = { projects: [{ id: "x", name: "Other", flows: [{ id: "keep", name: "Mine" }] }], calls: [] as string[] };
  const first = await syncProject(fake(st), "Web", flow(1));
  assert.equal(st.projects.length, 2);
  assert.ok(st.calls.includes("POST /flows/"));

  st.calls.length = 0;
  assert.equal(await syncProject(fake(st), "Web", flow(1), first), first);
  assert.deepEqual(st.calls, [], "no call when the map is unchanged");

  const next = await syncProject(fake(st), "Web", flow(2), first);
  assert.ok(st.calls.includes("PATCH /flows/f1"));
  assert.ok(!st.calls.some((c) => c.includes("keep")), "the user's own flows are never touched");
  assert.equal(st.projects.length, 2, "no second project");
  assert.notEqual(next.hash, first.hash);
});

test("stopScript: names this server's port only", () => {
  assert.ok(stopScript().includes("-LocalPort 7861"));
  assert.ok(!stopScript().includes("7860"));
});

test("syncProject: an error from Langflow is thrown, not swallowed", async () => {
  const run: Run = async () => ({ code: 0, stdout: "\n500" });
  await assert.rejects(syncProject(run, "Web", flow(1)), /HTTP 500/);
});

test("startProgress: counts up, then times out with the log tail", () => {
  const a = startProgress(0, 5000);
  assert.equal(a.timedOut, false);
  assert.match(a.message, /5 s/);
  const b = startProgress(0, START_TIMEOUT_MS + 1, "boom");
  assert.equal(b.timedOut, true);
  assert.match(b.message, /10 minutes.*boom/);
  assert.ok(pollEveryMs(true) < pollEveryMs(false));
});

test("api: a non-JSON 200 answer is a clear error, not a SyntaxError", async () => {
  const run: Run = async () => ({ code: 0, stdout: "<html>\n200" });
  await assert.rejects(syncProject(run, "Web", flow(1)), /not JSON/);
});

test("startScript: browser calls are limited to Langflow's own origin", () => {
  assert.match(startScript("C:/Users/x"), /LANGFLOW_CORS_ORIGINS='http:\/\/127\.0\.0\.1:\d+'/);
});
