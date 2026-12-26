// Writes the frozen TS-vs-Rust parity fixture for the outcomes appender (buildRow, lineHash, makeAppender in src/outcomes.ts).
// Run: node --experimental-strip-types tests/parity/gen-outcomes-append.ts   (npm run parity:gen:task)
import { buildRow, lineHash, makeAppender } from "../../src/outcomes.ts";
import { writeFixture, wellFormed } from "./util.ts";

const NOW = "2026-12-06T10:00:00.000Z";
// Obviously fake secrets (below the repo checker's limits, long enough for SECRETS).
const nv = "nvapi-" + "abcdefgh12345678", ant = "sk-ant-" + "abcdefgh1234", gh = "ghp_" + "a1b2c3d4e5f6a7b8c9d0e1f2", sk = "sk-" + "aaaaaaaaaaaaaaaaaaaa", bearer = "Bearer " + "abcdefghij1234567890", akia = "AKIA" + "ABCDEFGHIJKLMNOP", env = "NVIDIA_API_KEY=" + "fakevalue123";
const ok = { kind: "dispatch", role: "coder", model: "sonnet" };

// Row inputs go through JSON first, like the invoke transport (undefined drops out).
const rowsIn: [string, unknown][] = [
  ["minimal", ok], ["every field", { kind: "review", mission: "m-1", persona: "SENTINEL", role: "tester", model: "nv:x", verdict: "changes", findings: { blocking: 1, important: 2, minor: 3 }, review_rounds: 2, gate_exit: 0, who: "gideon", reasons: ["a", "b"], tokens: 1234.5, warnings: ["model-not-passed", "expensive-model"], note: "n" }],
  ["approval approve", { kind: "approval", role: "approver", model: "m", verdict: "approve", who: "user", reasons: ["fine"] }],
  ["approval human", { kind: "approval", role: "approver", model: "m", verdict: "human" }], ["approval merged", { kind: "approval", role: "a", model: "m", verdict: "merged" }], ["approval discarded", { kind: "approval", role: "a", model: "m", verdict: "discarded" }],
  ["approval bad verdict", { kind: "approval", role: "a", model: "m", verdict: "maybe" }], ["approval no verdict", { kind: "approval", role: "a", model: "m" }], ["approval verdict number", { kind: "approval", role: "a", model: "m", verdict: 1 }],
  ["each kind", { kind: "mission", role: "o", model: "m" }], ["approver kind", { kind: "approver", role: "approver", model: "m", verdict: "approve" }],
  ["bad kind", { kind: "nope", role: "a", model: "b" }], ["kind number", { kind: 1, role: "a", model: "b" }], ["no kind", { role: "a", model: "b" }],
  ["empty role", { kind: "dispatch", role: "", model: "b" }], ["role number", { kind: "dispatch", role: 5, model: "b" }], ["no role", { kind: "dispatch", model: "b" }],
  ["empty model", { kind: "dispatch", role: "a", model: "" }], ["no model", { kind: "dispatch", role: "a" }],
  ["unknown key", { ...ok, prompt: "hi" }], ["unknown key first", { zzz: 1, ...ok }], ["prev key not allowed", { ...ok, prev: "x" }], ["v key not allowed", { ...ok, v: 1 }],
  ["not an object: null", null], ["not an object: array", [ok]], ["not an object: string", "row"], ["not an object: number", 3],
  ["emoji and Urdu are stripped", { ...ok, role: "کوڈر 😀 coder", model: "m😀x", note: "اردو 😀 text ✓ ok", mission: "é-ü", persona: "ÅB" }],
  ["control chars and CRLF", { ...ok, note: "a\r\nb\tc\u0000d\u007fe\u001bf g h\u0085i", role: "co\nder" }],
  ["secrets are redacted", { ...ok, note: `${nv} ${ant} ${gh} ${sk} ${bearer} ${akia} ${env} tail`, role: nv, model: sk, mission: ant, persona: gh, verdict: akia, warnings: [nv, bearer], reasons: [env, sk] }],
  ["secret split by stripped chars", { ...ok, note: "nv\u0000api-abcdefgh12345678 and sk-aaaa😀aaaaaaaaaaaaaaaaaaaa" }],
  ["bearer then text", { ...ok, note: "Authorization: Bearer abcdefghijklmnop done" }],
  ["long strings truncate", { ...ok, role: "r".repeat(300), model: "m".repeat(300), mission: "x".repeat(300), persona: "p".repeat(300), verdict: "v".repeat(300), note: "n".repeat(900), warnings: ["w".repeat(300)], reasons: ["z".repeat(500)] }],
  ["truncation inside a redaction", { ...ok, note: "a".repeat(495) + nv }],
  ["note string checks", { ...ok, note: 5 }], ["note null", { ...ok, note: null }], ["mission array", { ...ok, mission: ["a"] }], ["persona object", { ...ok, persona: {} }], ["verdict bool", { ...ok, verdict: true }],
  ["findings zero", { ...ok, findings: { blocking: 0, important: 0, minor: 0 } }], ["findings 3.0", { ...ok, findings: { blocking: 3.0, important: 1, minor: 0 } }], ["findings extra keys dropped", { ...ok, findings: { blocking: 1, important: 1, minor: 1, other: 9 } }],
  ["findings negative", { ...ok, findings: { blocking: -1, important: 0, minor: 0 } }], ["findings fraction", { ...ok, findings: { blocking: 1.5, important: 0, minor: 0 } }], ["findings missing key", { ...ok, findings: { blocking: 1, important: 0 } }],
  ["findings string", { ...ok, findings: "none" }], ["findings null", { ...ok, findings: null }], ["findings array", { ...ok, findings: [1, 2, 3] }], ["findings string numbers", { ...ok, findings: { blocking: "1", important: 0, minor: 0 } }], ["findings big", { ...ok, findings: { blocking: 9007199254740991, important: 0, minor: 0 } }],
  ["review_rounds 0", { ...ok, review_rounds: 0 }], ["review_rounds 7", { ...ok, review_rounds: 7 }], ["review_rounds negative", { ...ok, review_rounds: -1 }], ["review_rounds fraction", { ...ok, review_rounds: 1.5 }], ["review_rounds string", { ...ok, review_rounds: "2" }], ["review_rounds null", { ...ok, review_rounds: null }],
  ["gate_exit 0", { ...ok, gate_exit: 0 }], ["gate_exit null", { ...ok, gate_exit: null }], ["gate_exit negative", { ...ok, gate_exit: -1 }], ["gate_exit 1.5", { ...ok, gate_exit: 1.5 }], ["gate_exit string", { ...ok, gate_exit: "1" }], ["gate_exit 255", { ...ok, gate_exit: 255 }],
  ["tokens 0", { ...ok, tokens: 0 }], ["tokens int", { ...ok, tokens: 4242 }], ["tokens float", { ...ok, tokens: 0.1 }], ["tokens big", { ...ok, tokens: 1e21 }], ["tokens 123456789012345680000", { ...ok, tokens: 123456789012345680000 }], ["tokens tiny", { ...ok, tokens: 1e-7 }], ["tokens negative", { ...ok, tokens: -1 }], ["tokens string", { ...ok, tokens: "5" }], ["tokens null", { ...ok, tokens: null }],
  ["who gideon", { ...ok, who: "gideon" }], ["who user", { ...ok, who: "user" }], ["who other", { ...ok, who: "admin" }], ["who null", { ...ok, who: null }],
  ["warnings empty", { ...ok, warnings: [] }], ["warnings number item", { ...ok, warnings: ["a", 1] }], ["warnings string", { ...ok, warnings: "a" }], ["warnings null", { ...ok, warnings: null }], ["reasons empty", { ...ok, reasons: [] }], ["reasons object", { ...ok, reasons: {} }],
  ["reasons first then warnings bad", { ...ok, reasons: ["a"], warnings: [1] }],
  ["run row with every new field", { kind: "run", mission: "m-1", role: "coder", persona: "FORGE", model: "sonnet", verdict: "pass", task: "task-7", gea: "gea-20261226T181000-ab12", escalation: "haiku>sonnet", secs: 42, cost: 0.0123, score: 6, tokens: 900 }],
  ["new fields zero", { ...ok, secs: 0, cost: 0, score: 0 }], ["secs negative", { ...ok, secs: -1 }], ["secs fraction", { ...ok, secs: 1.5 }], ["secs string", { ...ok, secs: "3" }],
  ["score negative", { ...ok, score: -1 }], ["score fraction", { ...ok, score: 2.5 }], ["cost negative", { ...ok, cost: -0.01 }], ["cost string", { ...ok, cost: "1" }], ["cost null", { ...ok, cost: null }],
  ["task number", { ...ok, task: 5 }], ["gea array", { ...ok, gea: ["x"] }], ["escalation null", { ...ok, escalation: null }], ["task is redacted", { ...ok, task: nv, gea: sk, escalation: gh }],
  ["key order does not matter", { note: "n", model: "m", role: "r", kind: "mission", warnings: ["z", "a"] }],
];
const prevs: (string | null)[] = [null, "a".repeat(64), "", "deadbeef"];
const rows = rowsIn.flatMap(([name, partial], i) => {
  const input = JSON.parse(JSON.stringify(partial ?? null));
  return (i % 5 === 0 ? prevs : prevs.slice(0, 2)).map((prev) => {
    const r = buildRow(input, new Date(NOW), prev ?? undefined);
    return wellFormed({ name, input, prev, out: r });
  });
});

const hashIn = ["", "a", "hello", "{\"a\":1}", "héllo wörld ✓", "😀 emoji", "اردو زبان", "x".repeat(5000), "line with \"quotes\" and \\"];
const hashes = await Promise.all(hashIn.map(async (s) => ({ in: s, out: await lineHash(s) })));

// Appender scenarios: a fake io, a clock that hands out the ISO times in `clock` in order, and the console.warn calls.
type Sc = { name: string; files?: Record<string, string>; readErr?: string; failWrite?: string[]; maxBytes?: number; rows: unknown[]; fixedClock?: boolean };
const LOG = "R/.paddock/gideon-outcomes.jsonl", legacy = '{"v":1,"kind":"dispatch","role":"coder","model":"sonnet","note":"old"}';
const r = (i: number) => ({ kind: "dispatch", role: "coder", model: "sonnet", note: `row-${i}` });
const many = (n: number) => Array.from({ length: n }, (_, i) => r(i));
const scenarios: Sc[] = [
  { name: "one row", rows: [r(0)] },
  { name: "chain of 5", rows: many(5) },
  { name: "legacy prefix then chain", files: { [LOG]: legacy + "\n" }, rows: many(3) },
  { name: "existing text without a final newline", files: { [LOG]: legacy }, rows: many(2) },
  { name: "existing text with blank lines", files: { [LOG]: legacy + "\n\n  \n" }, rows: many(2) },
  { name: "existing text with emoji and Urdu", files: { [LOG]: '{"v":1,"note":"😀 اردو"}\n' }, rows: many(2) },
  { name: "rotation, fixed clock: unique archive names", rows: many(12), maxBytes: 300, fixedClock: true },
  { name: "rotation, ticking clock", rows: many(10), maxBytes: 300 },
  { name: "rotation keeps the chain", rows: many(8), maxBytes: 400, fixedClock: true },
  { name: "rotation of an existing big log", files: { [LOG]: (legacy + "\n").repeat(5) }, rows: many(2), maxBytes: 400 },
  { name: "default max, small log: no rotation", files: { [LOG]: (legacy + "\n").repeat(50) }, rows: many(3), maxBytes: 1536 * 1024 },
  { name: "a log just under the limit rotates on the next row", files: { [LOG]: legacy.padEnd(1900, " ") + "\n" }, rows: many(2), maxBytes: 2000 },
  { name: "non-missing read error leaves the log", files: { [LOG]: "keep\n" }, readErr: "Access is denied. (os error 5)", rows: many(2) },
  { name: "os error 20 is not os error 2", readErr: "Not a directory (os error 20)", rows: [r(0)] },
  { name: "os error 2 with a suffix char", readErr: "x (os error 2)", rows: [r(0)] },
  { name: "os error 2x", readErr: "weird os error 2x", rows: [r(0)] },
  { name: "os error 3 is a failure here", readErr: "The system cannot find the path specified. (os error 3)", rows: [r(0)] },
  { name: "rejected rows write nothing", rows: [{ ...r(0), bogus: 1 }, { kind: "x", role: "a", model: "b" }, null] },
  { name: "rejected row between good rows", rows: [r(0), { ...r(1), tokens: -1 }, r(2)] },
  { name: "gitignore write fails: the row still lands", failWrite: [".gitignore"], rows: many(2) },
  { name: "log write fails", failWrite: ["gideon-outcomes.jsonl"], rows: many(2) },
  { name: "archive write fails: the log is untouched", files: { [LOG]: (legacy + "\n").repeat(5) }, failWrite: ["-2026-12-06T10-00-00-000Z.jsonl"], rows: many(1), maxBytes: 400, fixedClock: true },
  { name: "secrets and emoji in rows", rows: [{ kind: "mission", role: "orchestrator", model: "m", verdict: "done", tokens: 12.5, note: `finished ${nv} 😀 ${bearer} اردو` }] },
  { name: "a review row and an approval row", rows: [{ kind: "review", mission: "p-1", role: "security", persona: "CRITIC", model: "m", verdict: "changes", findings: { blocking: 2, important: 0, minor: 0 }, review_rounds: 1 }, { kind: "approval", role: "approver", model: "m", verdict: "human", reasons: ["r1", "r2"], who: "user" }] },
];
const clock = Array.from({ length: 200 }, (_, i) => new Date(Date.parse(NOW) + i * 1500 + (i % 3) * 7).toISOString());
const appendCases: unknown[] = [];
for (const sc of scenarios) {
  const files = new Map(Object.entries(sc.files ?? {})), writes: string[] = [], warns: string[] = [];
  let calls = 0;
  const now = () => new Date(sc.fixedClock ? NOW : clock[calls++ % clock.length]);
  let ticks = 0;
  const tick = () => { ticks++; return now(); };
  const io = {
    read: async (p: string) => { if (sc.readErr) throw new Error(sc.readErr); if (!files.has(p)) throw new Error("No such file or directory (os error 2)"); return files.get(p)!; },
    write: async (p: string, t: string) => { if ((sc.failWrite ?? []).some((s) => p.endsWith(s))) throw new Error("disk full"); files.set(p, t); writes.push(p); },
  };
  const orig = console.warn; console.warn = (...a: unknown[]) => { warns.push(String(a[0]).startsWith("outcome row rejected") ? "rejected" : "failed"); };
  const append = makeAppender(io, tick, sc.maxBytes);
  for (const row of sc.rows) await append("R", JSON.parse(JSON.stringify(row ?? null)));
  console.warn = orig;
  appendCases.push(wellFormed({ name: sc.name, files: sc.files ?? {}, readErr: sc.readErr ?? null, failWrite: sc.failWrite ?? [], maxBytes: sc.maxBytes ?? 1536 * 1024, rows: sc.rows.map((x) => JSON.parse(JSON.stringify(x ?? null))), fixedClock: !!sc.fixedClock, clockCalls: ticks, warns, writes, out: Object.fromEntries(files) }));
}

const lone = (v: unknown): boolean => typeof v === "string" ? !v.isWellFormed() : Array.isArray(v) ? v.some(lone) : v && typeof v === "object" ? Object.entries(v).some(([k, x]) => lone(k) || lone(x)) : false;
if (lone({ rows, hashes, appendCases })) throw new Error("a lone surrogate reached the fixture");
const size = writeFixture("outcomes/append.json", { now: NOW, clock, rows, hashes, appends: appendCases });
console.log(`outcomes/append.json: ${rows.length} row cases, ${hashes.length} hashes, ${appendCases.length} appends, ${size} bytes`);
