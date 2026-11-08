// Pure parts of the Code tab: the claude command line, and turning stream-json or saved transcript lines into display items.
import { safeToken } from "./guard.ts";

export const MODELS = ["opus", "sonnet", "haiku", "default"] as const;
export const EFFORTS = ["default", "low", "medium", "high", "xhigh", "max"] as const;
export const MODES = ["acceptEdits", "auto", "bypassPermissions", "manual", "dontAsk", "plan"] as const;
export const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
/** A directory that is safe as an unquoted cmd.exe argument: no spaces, quotes or metacharacters. */
const SAFE_DIR = /^[A-Za-z]:[\\/][\w.\\/-]*$/;

export interface Opts { model: string; effort: string; mode: string; resume?: string; allowed?: string[]; addDirs?: string[] }

/** The claude command line for one headless turn. Throws on any value outside the allow-lists. */
export function buildArgs(o: Opts): string {
  const a = ["claude -p --output-format stream-json --verbose --include-partial-messages --permission-prompts none"];
  if (!(MODELS as readonly string[]).includes(o.model)) throw new Error(`Unknown model: ${o.model}`);
  if (o.model !== "default") a.push("--model", o.model);
  if (!(EFFORTS as readonly string[]).includes(o.effort)) throw new Error(`Unknown effort: ${o.effort}`);
  if (o.effort !== "default") a.push("--effort", o.effort);
  if (!(MODES as readonly string[]).includes(o.mode)) throw new Error(`Unknown permission mode: ${o.mode}`);
  a.push("--permission-mode", o.mode);
  if (o.resume) {
    if (!UUID.test(o.resume)) throw new Error("Bad session id");
    a.push("--resume", o.resume);
  }
  for (const t of o.allowed ?? []) {
    if (!safeToken(t)) throw new Error(`Bad tool name: ${t}`);
    a.push("--allowedTools", t);
  }
  for (const d of o.addDirs ?? []) {
    if (!SAFE_DIR.test(d) || d.includes("..") || !/[\\/]attachments[\\/]/.test(d + "/")) throw new Error(`Bad directory: ${d}`);
    a.push("--add-dir", d);
  }
  return a.join(" ");
}

export type Item =
  | { k: "text"; role: "user" | "assistant"; text: string; live?: boolean; mid?: string }
  | { k: "tool"; id: string; name: string; summary: string; input: string; result?: string; error?: boolean }
  | { k: "init"; session: string; model: string }
  | { k: "result"; cost?: number; denials: { tool: string; id: string }[]; error?: string };

const str = (v: unknown) => (typeof v === "string" ? v : JSON.stringify(v, null, 2) ?? "");
const flat = (c: any): string => (typeof c === "string" ? c : Array.isArray(c) ? c.map((b) => (b?.type === "text" ? b.text : b?.type ? `[${b.type}]` : "")).join("\n") : c == null ? "" : str(c));
const oneLine = (s: string, n = 90) => s.replace(/\s+/g, " ").trim().slice(0, n);
const summarize = (input: any) => oneLine(String(input?.description ?? input?.command ?? input?.file_path ?? input?.path ?? input?.pattern ?? input?.url ?? input?.query ?? input?.prompt ?? ""));
const toolItem = (b: any): Item => ({ k: "tool", id: String(b.id ?? ""), name: String(b.name ?? "tool"), summary: summarize(b.input), input: str(b.input ?? {}) });

/** Text the harness injects into the user role; not something the person typed. */
export const injected = (t: string) => /^\s*<(system-reminder|relay|wake|command-|local-command)/.test(t);

export interface Fold { items: Item[]; buf: string }
export const newFold = (): Fold => ({ items: [], buf: "" });

/** Feeds raw output (any split) and folds every complete line. */
export function foldChunk(st: Fold, chunk: string) {
  st.buf += chunk;
  const lines = st.buf.split("\n");
  st.buf = lines.pop() ?? "";
  for (const l of lines) foldEvent(st, l);
}

/** Folds one stream-json line. Bad JSON is ignored. Partial text deltas are replaced by the final assistant message. */
export function foldEvent(st: Fold, line: string) {
  let j: any;
  try { j = JSON.parse(line); } catch { return; }
  const items = st.items;
  if (j?.parent_tool_use_id) return; // sub-agent chatter
  if (j.type === "system" && j.subtype === "init") items.push({ k: "init", session: String(j.session_id ?? ""), model: String(j.model ?? "") });
  else if (j.type === "stream_event") {
    const e = j.event, mid = String(j.api_message_id ?? e?.message?.id ?? "");
    if (e?.type === "content_block_start" && e.content_block?.type === "text") items.push({ k: "text", role: "assistant", text: "", live: true, mid });
    else if (e?.type === "content_block_delta" && e.delta?.type === "text_delta") {
      const last = [...items].reverse().find((i) => i.k === "text" && i.live && i.mid === mid);
      if (last?.k === "text") last.text += e.delta.text ?? "";
    }
  } else if (j.type === "assistant") {
    const mid = String(j.message?.id ?? "");
    for (const b of j.message?.content ?? []) {
      if (b.type === "text") {
        const live = items.find((i) => i.k === "text" && i.live && i.mid === mid);
        if (live?.k === "text") { live.text = b.text ?? ""; live.live = false; } else items.push({ k: "text", role: "assistant", text: b.text ?? "", mid });
      } else if (b.type === "tool_use" && !items.some((i) => i.k === "tool" && i.id === b.id)) items.push(toolItem(b));
    }
  } else if (j.type === "user" && Array.isArray(j.message?.content)) {
    for (const b of j.message.content) if (b.type === "tool_result") attach(items, b);
  } else if (j.type === "result") {
    for (const i of items) if (i.k === "text") i.live = false;
    const denials = (j.permission_denials ?? []).map((d: any) => ({ tool: String(d.tool_name ?? ""), id: String(d.tool_use_id ?? "") }));
    items.push({ k: "result", cost: typeof j.total_cost_usd === "number" ? j.total_cost_usd : undefined, denials,
      error: j.is_error ? String(j.result ?? j.subtype ?? "error") : undefined });
  }
}

function attach(items: Item[], b: any) {
  const t = items.find((i) => i.k === "tool" && i.id === b.tool_use_id);
  if (t?.k === "tool") { t.result = flat(b.content); t.error = !!b.is_error; }
}

/** Display items from saved transcript lines (as returned by claude_session_messages). Hides injected text, keeps the person's own. */
export function fromTranscript(lines: string[]): Item[] {
  const items: Item[] = [];
  for (const line of lines) {
    let j: any;
    try { j = JSON.parse(line); } catch { continue; }
    if (j.isSidechain || j.isMeta) continue;
    const c = j.message?.content;
    if (j.type === "user") {
      if (typeof c === "string") { if (c.trim() && !injected(c)) items.push({ k: "text", role: "user", text: c }); continue; }
      for (const b of c ?? []) {
        if (b.type === "text" && b.text?.trim() && !injected(b.text)) items.push({ k: "text", role: "user", text: b.text });
        else if (b.type === "tool_result") attach(items, b);
      }
    } else if (j.type === "assistant") {
      for (const b of Array.isArray(c) ? c : []) {
        if (b.type === "text" && b.text?.trim()) items.push({ k: "text", role: "assistant", text: b.text });
        else if (b.type === "tool_use") items.push(toolItem(b));
      }
    }
  }
  return items;
}

/** The session as Markdown, for Export. */
export function toMarkdown(items: Item[], title: string): string {
  const out = [`# ${title}`, ""];
  for (const i of items) {
    if (i.k === "text") out.push(`**${i.role === "user" ? "You" : "Claude"}**`, "", i.text, "");
    else if (i.k === "tool") out.push(`- Tool \`${i.name}\`${i.summary ? `: ${i.summary}` : ""}${i.error ? " (error)" : ""}`, "");
  }
  return out.join("\n");
}

/** Claude Code's folder name for a project folder (and ours for its attachments). */
export const slugOf = (cwd: string) => cwd.replace(/[^A-Za-z0-9]/g, "-");

/** A unified-diff-looking text for an Edit, MultiEdit or Write call, so the transcript shows what changed instead of raw JSON. "" for other tools. */
export function editDiff(name: string, input: string): string {
  let j: any;
  try { j = JSON.parse(input); } catch { return ""; }
  const side = (t: unknown, p: string) => String(t ?? "").split("\n").map((l) => p + l).join("\n");
  if (name === "Edit" && j.old_string != null) return `${side(j.old_string, "-")}\n${side(j.new_string, "+")}`;
  if (name === "MultiEdit" && Array.isArray(j.edits)) return j.edits.map((e: any) => `@@\n${side(e.old_string, "-")}\n${side(e.new_string, "+")}`).join("\n");
  if (name === "Write" && typeof j.content === "string") return side(j.content, "+");
  return "";
}
