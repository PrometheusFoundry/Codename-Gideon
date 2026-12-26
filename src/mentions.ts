// Typed mentions for the mission composer (Phase 1). Pure: no DOM, no Tauri, erasable TS only.
// Three kinds, never mixed: agent = WHO takes part, model = WHICH MODEL for this task, machine = WHERE (reserved; Phase 6).
// The editor hands over a structured document (text spans and typed tokens). Meaning is never rebuilt from plain text with a regex.
// A mention is a request. It carries no permission: tier, approval and model policy are checked later (missionplan.ts).

export type Mention =
  | { kind: "agent"; id: string; label: string }
  | { kind: "model"; spec: string; label: string }
  | { kind: "machine"; id: string; label: string };

export type Seg = { t: "text"; text: string } | { t: "mention"; mention: Mention };

/** A typed token that sits in ordinary text (not code, not a quote) and what it binds to. */
export interface Placed {
  mention: Mention;
  /** Order among the real mentions, 0-based. */
  index: number;
  /** Character offset in `text` where the token stood. */
  at: number;
  /** "agent:<id>" when a model token is bound to exactly one agent; "mission" when it covers every requested agent; absent otherwise. */
  bound?: string;
}

export interface MissionRequest {
  version: 1;
  /** The user's words with every real token removed. Demoted tokens stay in as plain "@LABEL". */
  text: string;
  mentions: Placed[];
  /** Tokens that were typed inside code or a quote: kept as plain text, listed so the preview can say so. */
  demoted: Mention[];
  /** Always "user": a mention is never a permission. */
  authorizedBy: "user";
}

/** Legacy console routing (main.ts submitComposer): a plain "@Name rest" with no typed token goes to a console. */
export const isLegacyConsoleText = (segs: Seg[]): boolean =>
  !segs.some((s) => s.t === "mention") && /^\s*@\S/.test(segs.map((s) => (s.t === "text" ? s.text : "")).join(""));

const OBJ = "\uFFFC"; // one placeholder per token, so offsets stay stable while code and quote ranges are found

/** Ranges [start,end) that are code or quotation: fenced blocks, inline code, "> " quote lines, and "double quoted" or curly-quoted text. */
export function protectedRanges(s: string): [number, number][] {
  const out: [number, number][] = [];
  const mark = (a: number, b: number) => out.push([a, b]);
  // fenced code: ``` or ~~~ up to the closing fence; an unclosed fence runs to the end
  const fence = /^[ \t]*(```|~~~)(?![^\n]*\1)[^\n]*\n?/gm; // an opening line that closes itself ("```x``` y") is inline code, not a fence
  let m: RegExpExecArray | null;
  const covered: [number, number][] = [];
  while ((m = fence.exec(s))) {
    const open = m[1];
    const from = m.index;
    const bodyStart = fence.lastIndex;
    const close = new RegExp(`^[ \\t]*${open}[ \\t]*$`, "gm");
    close.lastIndex = bodyStart;
    const c = close.exec(s);
    const to = c ? c.index + c[0].length : s.length;
    mark(from, to);
    covered.push([from, to]);
    fence.lastIndex = Math.max(to, fence.lastIndex);
  }
  const inFence = (i: number) => covered.some(([a, b]) => i >= a && i < b);
  // block quote lines
  const lineRe = /^[ \t]*>.*$/gm;
  while ((m = lineRe.exec(s))) if (!inFence(m.index)) mark(m.index, m.index + m[0].length);
  // inline code and quoted text stay within one line
  const inline = /`[^`\n]*`|"[^"\n]*"|\u201c[^\u201d\n]*\u201d/g;
  while ((m = inline.exec(s))) if (!inFence(m.index)) mark(m.index, m.index + m[0].length);
  return out;
}

export const inProtected = (ranges: [number, number][], at: number): boolean => ranges.some(([a, b]) => at >= a && at < b);

const isRealRun = (s: string) => /^\s*$/.test(s);

/** Turn the editor document into a MissionRequest. Tokens inside code or quotes become plain text and are reported, never dropped. */
export function toRequest(segs: Seg[]): MissionRequest {
  let joined = "";
  const tokens: { mention: Mention; joinedAt: number }[] = [];
  for (const s of segs) {
    if (s.t === "text") joined += s.text;
    else { tokens.push({ mention: s.mention, joinedAt: joined.length }); joined += OBJ; }
  }
  const prot = protectedRanges(joined);
  const real: { mention: Mention; joinedAt: number }[] = [];
  const demoted: Mention[] = [];
  for (const t of tokens) { if (inProtected(prot, t.joinedAt)) demoted.push(t.mention); else real.push(t); }

  // Build text: drop real tokens, turn demoted ones into "@LABEL".
  let text = "";
  const realAt = new Map<number, number>();
  let dIdx = 0;
  const demotedSet = new Set(tokens.filter((t) => inProtected(prot, t.joinedAt)).map((t) => t.joinedAt));
  for (let i = 0; i < joined.length; i++) {
    if (joined[i] !== OBJ) { text += joined[i]; continue; }
    if (demotedSet.has(i)) { text += "@" + demoted[dIdx++].label; continue; }
    realAt.set(i, text.length);
  }

  const placed: Placed[] = real.map((t, index) => ({ mention: t.mention, index, at: realAt.get(t.joinedAt) ?? 0 }));
  bindModels(placed, real.map((t) => t.joinedAt), joined);
  return { version: 1, text: text.replace(/^[ \t]+/, "").replace(/\s+$/, ""), mentions: placed, demoted, authorizedBy: "user" };
}

/** A run is tokens separated only by whitespace. One agent plus a model in a run: the model is that agent's. Two or more agents: the model covers the mission.
 *  A model with no agent in its run covers the mission. Machines are never bound. */
function bindModels(placed: Placed[], joinedAt: number[], joined: string) {
  const runs: number[][] = [];
  for (let i = 0; i < placed.length; i++) {
    const prev = runs[runs.length - 1];
    if (prev && isRealRun(joined.slice(joinedAt[prev[prev.length - 1]] + 1, joinedAt[i]))) prev.push(i);
    else runs.push([i]);
  }
  for (const run of runs) {
    const agents = run.filter((i) => placed[i].mention.kind === "agent");
    for (const i of run) {
      if (placed[i].mention.kind !== "model") continue;
      placed[i].bound = agents.length === 1 ? `agent:${(placed[agents[0]].mention as { id: string }).id}` : "mission";
    }
  }
}

/** Mentions of one kind, in typed order. */
export const ofKind = <K extends Mention["kind"]>(req: MissionRequest, kind: K): Placed[] => req.mentions.filter((p) => p.mention.kind === kind);

/** An item the menu can offer. Built by the caller from PERSONAS, the helper list and the live model check. */
export interface AgentItem { id: string; name: string; title: string; usage: string; model: string; readOnly?: boolean; helper?: boolean; busy?: string; available: boolean; reason?: string }
export interface ModelItem { spec: string; name: string; provider: string; /** Pickable: confirmed or unconfirmed. */ available: boolean; status: "confirmed" | "unconfirmed" | "unavailable"; reason?: string; free: boolean; local: boolean; context?: number; priceNote?: string; checked?: "model" | "provider" | "none" }

/** Read-only helper that is not a roster member (CLAUDE.md). Never offered a write tier. */
export const BUGHUNTER = { id: "bughunter", name: "BUGHUNTER", title: "Read-only helper", usage: "Vulnerability-class reference for AEGIS, SHERLOCK and SENTINEL. Reads code, reports findings, edits nothing.", readOnly: true, helper: true } as const;

/** Where a typed "@" may open the menu: not inside code or a quote, and not in the middle of a word (an e-mail address). The query may hold spaces, so "claude son" can find a model; the menu closes when nothing matches. */
export function menuTrigger(text: string, caret: number): { start: number; query: string } | null {
  const before = text.slice(0, caret);
  const m = /(^|[\s(\[{,;:])@([^@\n]{0,40})$/.exec(before);
  if (!m) return null;
  const start = before.length - m[2].length - 1;
  if (inProtected(protectedRanges(text), start)) return null;
  return { start, query: m[2] };
}
