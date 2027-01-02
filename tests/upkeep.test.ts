import test from "node:test";
import assert from "node:assert/strict";
import { describeUpkeep, parseStatus, runCycle, shouldRun, type Upkeep, type UpkeepIo } from "../src/upkeep.ts";

const ST = (o: Partial<Upkeep> = {}): Upkeep => ({ state: "not-due", slot: "2027-01-03", scheduledFor: "2027-01-03T07:00:00.000Z", next: "2027-01-10T07:00:00.000Z", lastSuccessAt: null, repoCount: 2, referenceDir: "/ref", registryOk: true, registryProblems: [], current: null, analysisPending: null, history: [], ...o });
test("shouldRun: due, missed, retry or pending analysis; never while running or with a broken registry", () => {
  assert.equal(shouldRun(ST(), false), false);
  for (const s of ["due", "missed", "retry"] as const) assert.equal(shouldRun(ST({ state: s }), false), true, s);
  assert.equal(shouldRun(ST({ state: "due" }), true), false, "busy");
  assert.equal(shouldRun(ST({ state: "running" }), false), false);
  assert.equal(shouldRun(ST({ state: "due", registryOk: false }), false), false);
  assert.equal(shouldRun(ST({ analysisPending: { slot: "x", attempts: 1 } }), false), true);
  assert.equal(shouldRun(ST({ analysisPending: { slot: "x", attempts: 3 } }), false), false, "gives up after 3 attempts");
  assert.equal(shouldRun(null, false), false);
  assert.equal(parseStatus("nope"), null);
});
test("describeUpkeep shows next run, last success, counts, failures and history", () => {
  const st = ST({ state: "missed", current: { slot: "2027-01-03", finishedAt: null, missed: true, repos: [{ name: "a/b", status: "ok", commits: 4, critical: 1, prev: "aaaa", cur: "bbbb", error: null }, { name: "a/c", status: "failed", commits: 0, critical: 0, prev: null, cur: null, error: "repository not found upstream" }] }, history: [{ slot: "2026-12-27", startedAt: "x", finishedAt: "y", repos: 2, failed: 0, skipped: 0, commits: 3, critical: 0, report: "docs/r.md" }] });
  const t = describeUpkeep(st).map((l) => l.text).join("\n");
  assert.match(t, /Next weekly upkeep/); assert.match(t, /missed and will run/); assert.match(t, /Last successful upkeep: never/);
  assert.match(t, /4 new upstream commits, 1 security finding, 1 failed/); assert.match(t, /a\/c: failed.*not found/); assert.match(t, /Run 2026-12-27/);
  assert.match(describeUpkeep(null)[0].text, /not available/);
});

function fake(script: Record<string, { code?: number; stdout?: string }>, claudeOut: string | Error = "analysis text") {
  const calls: string[] = [], logs: string[] = [], notes: string[] = [], models: string[] = [];
  const io: UpkeepIo = {
    exec: async (_p, args, stdin) => { const k = args[1]; calls.push(args.slice(1).join(" ") + (stdin ? ` <stdin:${stdin.length}>` : "")); const r = script[k] ?? { code: 0, stdout: "" }; return { code: r.code ?? 0, stdout: r.stdout ?? "", stderr: "" }; },
    claude: async (_cwd, model) => { models.push(model); if (claudeOut instanceof Error) throw claudeOut; return claudeOut; },
    log: (t) => logs.push(t), notify: (t, b, a) => notes.push(`${t}|${b}|${a}`),
  };
  return { io, calls, logs, notes, models };
}
const fin = (o: Partial<Upkeep>) => JSON.stringify(ST({ current: { slot: "s", finishedAt: "t", missed: false, repos: [{ name: "a/b", status: "ok", commits: 2, critical: 0, prev: "a", cur: "b", error: null }] }, ...o }));
test("runCycle: not due means nothing runs", async () => {
  const f = fake({ status: { stdout: JSON.stringify(ST()) } });
  await runCycle(f.io, "/p");
  assert.deepEqual(f.calls, ["status --json"]);
});
test("runCycle: due runs the check, then a Sonnet analysis, then stores it; routine results do not notify", async () => {
  const f = fake({ status: { stdout: JSON.stringify(ST({ state: "due" })) }, prompt: { stdout: JSON.stringify({ pending: true, model: "sonnet", reason: "routine update", prompt: "p", refDir: "/ref" }) } });
  f.io.exec = ((orig) => async (p: string, a: string[], s?: string, t?: number) => { const r = await orig(p, a, s, t); if (a[1] === "status" && f.calls.filter((c) => c.startsWith("status")).length > 1) return { code: 0, stdout: fin({}), stderr: "" }; return r; })(f.io.exec);
  await runCycle(f.io, "/p");
  assert.ok(f.calls.some((c) => c === "run"), f.calls.join(" | ")); assert.ok(f.calls.some((c) => c.startsWith("annotate --stdin --model sonnet")));
  assert.match(f.models[0], /sonnet/); assert.equal(f.notes.length, 0);
});
test("runCycle: findings notify; an unavailable repository notifies; Opus only when the script asks", async () => {
  const st = ST({ state: "due" }), done = ST({ current: { slot: "s", finishedAt: "t", missed: false, repos: [{ name: "a/b", status: "ok", commits: 2, critical: 2, prev: "a", cur: "b", error: null }, { name: "a/c", status: "failed", commits: 0, critical: 0, prev: null, cur: null, error: "repository not found upstream" }] } });
  let n = 0;
  const f = fake({ prompt: { stdout: JSON.stringify({ pending: true, model: "opus", reason: "upstream history was rewritten", prompt: "p", refDir: "/ref" }) } });
  f.io.exec = async (_p, a) => { f.calls.push(a.slice(1).join(" ")); if (a[1] === "status") return { code: 0, stdout: JSON.stringify(n++ === 0 ? st : done), stderr: "" }; if (a[1] === "prompt") return { code: 0, stdout: JSON.stringify({ pending: true, model: "opus", reason: "upstream history was rewritten", prompt: "p", refDir: "/ref" }), stderr: "" }; return { code: a[1] === "run" ? 1 : 0, stdout: "", stderr: "" }; };
  await runCycle(f.io, "/p");
  assert.equal(f.notes.length, 2); assert.match(f.notes[0], /findings need attention.*true/); assert.match(f.notes[1], /unavailable/);
  assert.match(f.models[0], /opus/);
});
test("runCycle: a model failure is recorded for retry and never reported as stored", async () => {
  const f = fake({ status: { stdout: JSON.stringify(ST({ state: "due" })) }, prompt: { stdout: JSON.stringify({ pending: true, model: "sonnet", prompt: "p", refDir: "/ref" }) } }, new Error("usage limit reached"));
  await runCycle(f.io, "/p");
  assert.ok(f.calls.some((c) => c.startsWith("annotate --stdin --fail")));
  assert.ok(f.logs.some((l) => /tried again/.test(l)));
});
test("runCycle: a run that refuses to start (another run in progress) is logged, and no analysis follows", async () => {
  const f = fake({ status: { stdout: JSON.stringify(ST({ state: "due" })) }, run: { code: 2 } });
  await runCycle(f.io, "/p");
  assert.ok(f.logs.some((l) => /did not start/.test(l))); assert.ok(!f.calls.some((c) => c.startsWith("prompt")));
});
test("runCycle: an unreadable model name from the script is never used", async () => {
  const f = fake({ status: { stdout: JSON.stringify(ST({ state: "due" })) }, prompt: { stdout: JSON.stringify({ pending: true, model: "sonnet; rm -rf /", prompt: "p", refDir: "/ref" }) } });
  await runCycle(f.io, "/p");
  assert.equal(f.models.length, 0);
});
