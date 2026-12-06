// Acceptance tests for the Gideon outcomes log and dispatch check (Stage B), written before the code.
// Run: node --test --experimental-strip-types tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildRow, checkDispatch, needsRotate, MAX_LOG_BYTES } from "../src/outcomes.ts";

const roster = { coder: { model: "sonnet" }, tester: { model: "haiku" }, architect: { model: "opus" } };

test("dispatch with explicit model has no warnings", () => {
  const r = checkDispatch({ subagent_type: "coder", model: "sonnet" }, roster);
  assert.equal(r.role, "coder"); assert.equal(r.model, "sonnet"); assert.equal(r.persona, "FORGE");
  assert.deepEqual(r.warnings, []);
});

test("roster default used but flagged when model not passed", () => {
  const r = checkDispatch({ subagent_type: "tester" }, roster);
  assert.equal(r.model, "haiku"); assert.deepEqual(r.warnings, ["model-not-passed"]);
});

test("unknown agent without model inherits and is flagged", () => {
  const r = checkDispatch({ subagent_type: "mystery" }, roster);
  assert.equal(r.model, "inherit"); assert.ok(r.warnings.includes("no-explicit-model"));
});

test("missing subagent_type is general-purpose", () => {
  assert.equal(checkDispatch({ model: "haiku" }, roster).role, "general-purpose");
});

test("inherit and expensive models are flagged", () => {
  assert.ok(checkDispatch({ subagent_type: "coder", model: "inherit" }, roster).warnings.includes("inherit-model"));
  assert.ok(checkDispatch({ subagent_type: "architect", model: "opus" }, roster).warnings.includes("expensive-model"));
  assert.ok(checkDispatch({ subagent_type: "coder", model: "claude-fable-5-1" }, roster).warnings.includes("expensive-model"));
});

test("malformed hook input never throws", () => {
  for (const bad of [undefined, null, 42, "x", [], { subagent_type: 7, model: {} }]) {
    const r = checkDispatch(bad as never, roster);
    assert.equal(typeof r.role, "string"); assert.ok(Array.isArray(r.warnings));
  }
});

test("valid row serialises to one sorted-key JSON line", () => {
  const r = buildRow({ kind: "review", role: "security", model: "nv:x", verdict: "pass", findings: { blocking: 0, important: 1, minor: 2 } }, new Date("2026-10-24T00:00:00Z"));
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.ok(!r.line.includes("\n"));
  const o = JSON.parse(r.line);
  assert.equal(o.v, 1); assert.equal(o.ts, "2026-10-24T00:00:00.000Z");
  assert.deepEqual(Object.keys(o), [...Object.keys(o)].sort());
});

test("unknown keys and bad kinds are rejected", () => {
  assert.equal(buildRow({ kind: "review", role: "a", model: "b", prompt: "hi" } as never).ok, false);
  assert.equal(buildRow({ kind: "nope", role: "a", model: "b" } as never).ok, false);
  assert.equal(buildRow({ kind: "review", role: "a", model: "b", findings: { blocking: -1, important: 0, minor: 0 } }).ok, false);
});

test("secrets are redacted before writing", () => {
  const secrets = ["nvapi-AbCdEfGh12345678", "sk-ant-api03-abcdefghijk", "ghp_abcdefghijklmnopqrstuvwxyz0123", "github_pat_11AAAAAAAAAAAAAAAAAAAAAA", "NVIDIA_API_KEY=whatever"]; // fake fixtures, check:allow-secret
  for (const s of secrets) {
    const r = buildRow({ kind: "mission", role: "gideon", model: "opus", note: `leak ${s} end` });
    assert.ok(r.ok);
    if (!r.ok) continue;
    assert.ok(!r.line.includes(s), `leaked ${s}`);
    assert.ok(r.line.includes("[redacted]"));
  }
});

test("note is capped, ASCII-only, without control chars", () => {
  const r = buildRow({ kind: "mission", role: "gideon", model: "opus", note: "é\u0000\u001b[31m" + "x".repeat(900) });
  assert.ok(r.ok);
  if (!r.ok) return;
  const o = JSON.parse(r.line);
  assert.ok(o.note.length <= 500);
  assert.match(o.note, /^[\x20-\x7e]*$/);
});

test("rotation threshold stays below read_text's 2 MB limit", () => {
  assert.ok(MAX_LOG_BYTES < 2 * 1024 * 1024);
  assert.equal(needsRotate(MAX_LOG_BYTES - 10, 5), false);
  assert.equal(needsRotate(MAX_LOG_BYTES - 10, 20), true);
});

// --- review-fix tests: secret redaction order and widened patterns ---
test("secrets are redacted even when control chars or non-ASCII are spliced in", () => {
  const secrets = [
    "nvapi-ab\u0001cdefghijk",
    "ghp_" + "a".repeat(19) + "\u0000a",
    "sk-proj-" + "Ab1_".repeat(5),
    "Bearer abcdefghijklmnop",
    "AKIAABCDEFGHIJKLMNOP",
    "NVIDIA_API_KEY = x",
  ];
  for (const s of secrets) {
    const r = buildRow({ kind: "dispatch", role: "coder", model: "sonnet", note: `before ${s} after` });
    assert.ok(r.ok);
    if (!r.ok) continue;
    const raw = s.replace(/[\x00-\x1f]/g, "");
    const body = raw.replace(/^(Bearer |NVIDIA_API_KEY = )/, "");
    assert.ok(r.line.includes("[redacted]"), s);
    assert.ok(!r.line.includes(body), s);
  }
});

// --- makeAppender (pure IO factory) ---
import { makeAppender } from "../src/outcomes.ts";

function fakeIo(initial: Record<string, string> = {}, readErr?: string) {
  const files = new Map(Object.entries(initial));
  return {
    files,
    read: async (p: string) => {
      if (readErr) throw new Error(readErr);
      if (!files.has(p)) throw new Error("No such file or directory (os error 2)");
      return files.get(p)!;
    },
    write: async (p: string, t: string) => { files.set(p, t); },
  };
}
const row = (i: number) => ({ kind: "dispatch", role: "coder", model: "sonnet", note: `row-${i}` });
const allNotes = (files: Map<string, string>) =>
  [...files].filter(([p]) => p.endsWith(".jsonl")).flatMap(([, t]) => t.split("\n").filter(Boolean).map((l) => JSON.parse(l).note as string));

test("3 rotations keep every row across uniquely named archives", async () => {
  const io = fakeIo();
  const fixed = new Date("2026-01-02T03:04:05.678Z");
  const append = makeAppender(io, () => fixed, 300);
  for (let i = 0; i < 12; i++) await append("/r", row(i));
  const archives = [...io.files.keys()].filter((p) => /gideon-outcomes-2026-01-02T03-04-05-678Z(-\d+)?\.jsonl$/.test(p));
  assert.ok(archives.length >= 3, `archives: ${archives.length}`);
  assert.equal(new Set(archives).size, archives.length);
  const notes = allNotes(io.files);
  assert.equal(notes.length, 12);
  assert.deepEqual([...notes].sort(), Array.from({ length: 12 }, (_, i) => `row-${i}`).sort());
  assert.equal(io.files.get("/r/.paddock/.gitignore"), "*\n");
});

test("a non-ENOENT read error leaves the log unchanged and does not throw", async () => {
  const io = fakeIo({ "/r/.paddock/gideon-outcomes.jsonl": "keep\n" }, "Access is denied. (os error 5)");
  const append = makeAppender(io);
  await append("/r", row(1));
  assert.equal(io.files.get("/r/.paddock/gideon-outcomes.jsonl"), "keep\n");
  assert.equal([...io.files.keys()].length, 2);
});

test("50 concurrent appends all land, in order", async () => {
  const io = fakeIo();
  const append = makeAppender(io);
  await Promise.all(Array.from({ length: 50 }, (_, i) => append("/r", row(i))));
  assert.deepEqual(allNotes(io.files), Array.from({ length: 50 }, (_, i) => `row-${i}`));
});

test("a rejected row writes nothing", async () => {
  const io = fakeIo();
  await makeAppender(io)("/r", { ...row(1), bogus: 1 });
  assert.equal(io.files.size, 0);
});

// --- tamper-evident chain ---
import { verifyChain, lineHash } from "../src/outcomes.ts";
const LOG = "/r/.paddock/gideon-outcomes.jsonl";
const legacy = '{"v":1,"kind":"dispatch","role":"coder","model":"sonnet","note":"old"}';

test("appended rows chain via prev; legacy prefix is accepted; edits, deletions and reordering are caught", async () => {
  const io = fakeIo({ [LOG]: legacy + "\n" });
  const append = makeAppender(io);
  for (let i = 0; i < 4; i++) await append("/r", row(i));
  const text = io.files.get(LOG)!, lines = text.trim().split("\n");
  assert.equal(JSON.parse(lines[1]).prev, await lineHash(lines[0]));
  assert.equal(JSON.parse(lines[0]).prev, undefined);
  assert.deepEqual(await verifyChain(text), { ok: true });
  assert.deepEqual(await verifyChain(lines.map((l, i) => (i === 2 ? l.replace("row-1", "row-X") : l)).join("\n")), { ok: false, firstBadLine: 4 });
  assert.deepEqual(await verifyChain([lines[0], lines[1], lines[3], lines[4]].join("\n")), { ok: false, firstBadLine: 3 });
  assert.deepEqual(await verifyChain([lines[0], lines[2], lines[1], lines[3], lines[4]].join("\n")), { ok: false, firstBadLine: 2 });
  assert.deepEqual(await verifyChain([lines[0], lines[1], legacy].join("\n")), { ok: false, firstBadLine: 3 }, "unchained line after the chain started");
  assert.deepEqual(await verifyChain("not json"), { ok: false, firstBadLine: 1 });
  assert.deepEqual(await verifyChain(""), { ok: true });
});

test("rotation keeps the chain going into the new file", async () => {
  const io = fakeIo();
  const append = makeAppender(io, () => new Date("2026-01-02T03:04:05.678Z"), 400);
  for (let i = 0; i < 8; i++) await append("/r", row(i));
  const files = [...io.files].filter(([p]) => p.endsWith(".jsonl"));
  assert.ok(files.length >= 2);
  for (const [, t] of files) assert.equal((await verifyChain(t)).ok, true);
  const first = JSON.parse(io.files.get(LOG)!.split("\n")[0]).prev as string;
  const lasts = await Promise.all(files.filter(([p]) => p !== LOG).map(([, t]) => lineHash(t.trim().split("\n").at(-1)!)));
  assert.ok(lasts.includes(first), "new file's first row links to an archive's last row");
});
