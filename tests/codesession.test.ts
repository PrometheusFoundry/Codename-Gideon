import { test } from "node:test";
import assert from "node:assert/strict";
import { editDiff, buildArgs, foldChunk, newFold, fromTranscript, injected, type Item } from "../src/codeparse.ts";

const SID = "2abfef75-1406-43d4-851c-d10c4a402260";
const ok = { model: "haiku", effort: "default", mode: "acceptEdits" };

// Shapes captured from `claude -p --output-format stream-json --verbose --include-partial-messages` (CLI 2.1.316, haiku).
const turn = [
  `{"type":"system","subtype":"init","cwd":"C:\\\\x","session_id":"${SID}","model":"claude-haiku-5-5","permissionMode":"acceptEdits"}`,
  `{"type":"stream_event","event":{"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}},"session_id":"${SID}","parent_tool_use_id":null,"api_message_id":"msg_1"}`,
  `{"type":"stream_event","event":{"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"Hi there, fri"}},"session_id":"${SID}","parent_tool_use_id":null,"api_message_id":"msg_1"}`,
  `{"type":"stream_event","event":{"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"end!"}},"session_id":"${SID}","parent_tool_use_id":null,"api_message_id":"msg_1"}`,
  `{"type":"assistant","message":{"model":"claude-haiku-5-5","id":"msg_1","role":"assistant","content":[{"type":"text","text":"Hi there, friend!"}]},"parent_tool_use_id":null}`,
  `{"type":"assistant","message":{"id":"msg_1","role":"assistant","content":[{"type":"tool_use","id":"toolu_A","name":"Write","input":{"file_path":"C:/x/x.txt","content":"hello"}}]},"parent_tool_use_id":null}`,
  `{"type":"user","message":{"role":"user","content":[{"tool_use_id":"toolu_A","type":"tool_result","content":"Permission for this tool use was denied.","is_error":true}]},"parent_tool_use_id":null}`,
  `{"type":"result","subtype":"success","is_error":false,"session_id":"${SID}","total_cost_usd":0.009,"permission_denials":[{"tool_name":"Write","tool_use_id":"toolu_A","tool_input":{"file_path":"x"}}],"result":"done"}`,
];

test("buildArgs: defaults and allow-lists", () => {
  assert.equal(buildArgs(ok), "claude -p --output-format stream-json --verbose --include-partial-messages --permission-prompts none --model haiku --permission-mode acceptEdits");
  const full = buildArgs({ model: "opus", effort: "high", mode: "plan", resume: SID, allowed: ["Write", "mcp__a__b"], addDirs: ["C:\\Users\\m.ahmed\\.paddock\\attachments\\C--p"] });
  assert.match(full, /--model opus --effort high --permission-mode plan --resume 2abf/);
  assert.ok(full.endsWith("--allowedTools Write --allowedTools mcp__a__b --add-dir C:\\Users\\m.ahmed\\.paddock\\attachments\\C--p"));
});

test("buildArgs rejects injection in every field", () => {
  const bad = "x & del *";
  assert.throws(() => buildArgs({ ...ok, model: bad }));
  assert.throws(() => buildArgs({ ...ok, effort: bad }));
  assert.throws(() => buildArgs({ ...ok, mode: bad }));
  assert.throws(() => buildArgs({ ...ok, resume: bad }));
  assert.throws(() => buildArgs({ ...ok, resume: SID + " & calc" }));
  assert.throws(() => buildArgs({ ...ok, allowed: [bad] }));
  assert.throws(() => buildArgs({ ...ok, allowed: ["Bash(rm -rf)"] }));
  for (const d of ["C:\\a & b\\attachments\\x", 'C:\\a\\attachments\\x"', "C:\\Users\\m\\Desktop", "C:\\a\\attachments\\..\\..\\x", "x;y/attachments/z", "C:\\a\\attachments\\x|y"]) assert.throws(() => buildArgs({ ...ok, addDirs: [d] }), d);
});

test("foldChunk: split lines, delta replaced by the final text, tool paired with its result, denial listed", () => {
  const st = newFold(), raw = turn.join("\n") + "\n";
  for (let i = 0; i < raw.length; i += 37) foldChunk(st, raw.slice(i, i + 37)); // arbitrary splits
  foldChunk(st, "not json\n");
  assert.deepEqual(st.items.map((i) => i.k), ["init", "text", "tool", "result"]);
  const [init, text, tool, res] = st.items as [any, any, any, any];
  assert.equal(init.session, SID); assert.equal(init.model, "claude-haiku-5-5");
  assert.equal(text.text, "Hi there, friend!"); assert.equal(text.live, false);
  assert.equal(tool.name, "Write"); assert.equal(tool.error, true); assert.match(tool.result, /denied/); assert.match(tool.summary, /x\.txt/);
  assert.equal(res.cost, 0.009); assert.deepEqual(res.denials, [{ tool: "Write", id: "toolu_A" }]);
});

test("foldEvent shows partial text live and ignores sub-agent lines", () => {
  const st = newFold();
  for (const l of turn.slice(0, 4)) foldChunk(st, l + "\n");
  foldChunk(st, `{"type":"assistant","parent_tool_use_id":"t","message":{"id":"m2","content":[{"type":"text","text":"sub"}]}}\n`);
  const t = st.items[1] as any;
  assert.equal(t.text, "Hi there, fri" + "end!"); assert.equal(t.live, true); assert.equal(st.items.length, 2);
});

test("fromTranscript hides injected text, keeps normal user text, pairs tool results, skips thinking and sidechains", () => {
  const L = (o: object) => JSON.stringify(o);
  const items = fromTranscript([
    L({ type: "user", message: { content: "fix the bug" } }),
    L({ type: "user", message: { content: "<system-reminder>x</system-reminder>" } }),
    L({ type: "user", message: { content: [{ type: "text", text: '<relay from="a">hi</relay>' }] } }),
    L({ type: "user", isMeta: true, message: { content: "meta" } }),
    L({ type: "assistant", message: { content: [{ type: "thinking", thinking: "hmm" }, { type: "text", text: "On it." }, { type: "tool_use", id: "t1", name: "Read", input: { file_path: "a.ts" } }] } }),
    L({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "t1", content: [{ type: "text", text: "file body" }] }] } }),
    L({ type: "assistant", isSidechain: true, message: { content: [{ type: "text", text: "side" }] } }),
    "garbage",
  ]);
  assert.deepEqual(items.map((i: Item) => (i.k === "text" ? `${i.role}:${i.text}` : i.k)), ["user:fix the bug", "assistant:On it.", "tool"]);
  assert.equal((items[2] as any).result, "file body");
  for (const t of ["<local-command-stdout>", "<command-name>", "<wake x>"]) assert.ok(injected(t));
  assert.ok(!injected("please <relay> this"));
});

test("editDiff: Edit, MultiEdit, Write; other tools and bad JSON give nothing", () => {
  assert.equal(editDiff("Edit", JSON.stringify({ old_string: "a\nb", new_string: "c" })), "-a\n-b\n+c");
  assert.equal(editDiff("MultiEdit", JSON.stringify({ edits: [{ old_string: "x", new_string: "y" }] })), "@@\n-x\n+y");
  assert.equal(editDiff("Write", JSON.stringify({ content: "hi" })), "+hi");
  assert.equal(editDiff("Bash", "{}"), "");
  assert.equal(editDiff("Edit", "nope"), "");
});
