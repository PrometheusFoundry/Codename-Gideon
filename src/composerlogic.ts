// Menu and keyboard logic for the mission composer (Phase 1). Pure: the DOM editor (composer.ts) only draws what this decides, so the rules are testable without a browser.
import type { AgentItem, Mention, ModelItem } from "./mentions.ts";

export type Tab = "all" | "agents" | "models";
export interface Entry {
  kind: "agent" | "model";
  /** Agent id or model spec. */
  key: string;
  title: string;
  sub: string;
  badges: string[];
  /** Pickable, but only the provider or CLI was checked, not this model. */
  weak?: boolean;
  /** Not pickable: unavailable model, or an agent that cannot be used at all. */
  disabled: boolean;
  reason?: string;
  mention: Mention;
}

export function agentEntries(items: AgentItem[]): Entry[] {
  return items.map((a) => ({
    kind: "agent", key: a.id, title: a.name, sub: `${a.title}. ${a.usage}`,
    badges: [a.model ? `model ${a.model}` : "model not recorded", ...(a.readOnly ? ["read-only"] : []), ...(a.helper ? ["helper"] : []), ...(a.busy ? [`busy: ${a.busy}`] : [])],
    disabled: !a.available, reason: a.reason, mention: { kind: "agent", id: a.id, label: a.name },
  }));
}

export function modelEntries(items: ModelItem[]): Entry[] {
  return items.map((m) => ({
    kind: "model", key: m.spec, title: m.name, sub: `${m.provider}${m.local ? ", local" : ", remote"}${m.context ? `, ${m.context} tokens` : ""}. ${m.priceNote ?? ""}`.trim(),
    badges: [m.status === "confirmed" ? "confirmed" : m.status === "unconfirmed" ? "not confirmed" : "unavailable", ...(m.free ? ["free"] : [])],
    weak: m.status === "unconfirmed", disabled: !m.available, reason: m.reason, mention: { kind: "model", spec: m.spec, label: m.name },
  }));
}

const words = (s: string) => s.toLowerCase().split(/\s+/).filter(Boolean);
const startsWord = (hay: string, tok: string) => new RegExp(`(?:^|[^a-z0-9])${tok.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`).test(hay);

/** Entries that match every query word at the start of a word, best first. Available before unavailable. An empty query lists everything. */
export function rank(entries: Entry[], query: string, tab: Tab): Entry[] {
  const toks = words(query);
  const scoreOf = (e: Entry): number => {
    const hay = `${e.title} ${e.key} ${e.sub}`.toLowerCase(); // badges stay out: an agent's model name must not make it match a model query
    if (!toks.every((t) => startsWord(hay, t))) return -1;
    const name = e.title.toLowerCase();
    const q = toks.join(" ");
    return (name === q ? 4 : name.startsWith(q) ? 3 : toks.every((t) => startsWord(name, t)) ? 2 : 1);
  };
  return entries
    .filter((e) => tab === "all" || (tab === "agents" ? e.kind === "agent" : e.kind === "model"))
    .map((e) => ({ e, s: scoreOf(e) }))
    .filter((x) => x.s >= 0)
    .sort((a, b) => Number(a.e.disabled) - Number(b.e.disabled) || Number(!!a.e.weak) - Number(!!b.e.weak) || b.s - a.s)
    .map((x) => x.e);
}

export interface MenuState { open: boolean; tab: Tab; index: number }
export type KeyAction = { type: "none" } | { type: "pick"; index: number } | { type: "close" };

const TABS: Tab[] = ["all", "agents", "models"];

/** One key press while the menu is open. `list` is the ranked list on screen. Returns the new state and what to do. */
export function menuKey(state: MenuState, key: string, list: Entry[], alt = false): { state: MenuState; action: KeyAction; consumed: boolean } {
  if (!state.open) return { state, action: { type: "none" }, consumed: false };
  const pickable = list.map((e, i) => (e.disabled ? -1 : i)).filter((i) => i >= 0);
  const step = (dir: 1 | -1): number => {
    if (!pickable.length) return 0;
    const at = pickable.indexOf(state.index);
    return pickable[(at < 0 ? (dir === 1 ? 0 : pickable.length - 1) : (at + dir + pickable.length) % pickable.length)];
  };
  switch (key) {
    case "ArrowDown": return { state: { ...state, index: step(1) }, action: { type: "none" }, consumed: true };
    case "ArrowUp": return { state: { ...state, index: step(-1) }, action: { type: "none" }, consumed: true };
    case "Enter":
    case "Tab":
      if (!list.length) return { state, action: { type: "none" }, consumed: false }; // nothing matched: the key belongs to the text (a plain "@Shell run it" line must still send)
      if (!pickable.includes(state.index)) return { state, action: { type: "none" }, consumed: true }; // nothing pickable: swallow, never insert a disabled item
      return { state, action: { type: "pick", index: state.index }, consumed: true };
    case "Escape": return { state: { ...state, open: false }, action: { type: "close" }, consumed: true };
    case "ArrowRight":
    case "ArrowLeft": {
      if (!alt) return { state, action: { type: "none" }, consumed: false }; // plain arrows move the caret in the text
      const next = TABS[(TABS.indexOf(state.tab) + (key === "ArrowRight" ? 1 : TABS.length - 1)) % TABS.length];
      return { state: { ...state, tab: next, index: 0 }, action: { type: "none" }, consumed: true };
    }
    default: return { state, action: { type: "none" }, consumed: false };
  }
}

/** First pickable index of a list, or -1. */
export const firstPickable = (list: Entry[]): number => list.findIndex((e) => !e.disabled);
