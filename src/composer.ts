// Mission composer editor (Phase 1): a small typed-token editor with an "@" menu. No editor library.
// It draws the document and the menu; what a key does and who matches a query lives in composerlogic.ts and mentions.ts (both pure and tested).
// The editor hands over a structured document (Seg[]) and never parses meaning out of plain text.
import "./composer.css";
import { type AgentItem, type MissionRequest, type ModelItem, type Seg, isLegacyConsoleText, menuTrigger, toRequest } from "./mentions.ts";
import { agentEntries, type Entry, firstPickable, menuKey, type MenuState, modelEntries, rank, type Tab } from "./composerlogic.ts";

export interface ComposerOptions {
  agents(): AgentItem[];
  models(): ModelItem[];
  placeholder?: string;
  /** Titles of the open consoles. A line that starts with "@" and one of these goes to that console (legacy routing), so the menu stays shut for it. */
  consoles?(): string[];
  /** Enter sends (Shift+Enter makes a new line). Ctrl+Enter always sends. */
  onSubmit?(mode: "run" | "plan", req: MissionRequest, segs: Seg[]): void;
  onChange?(segs: Seg[], req: MissionRequest): void;
}
export type TokenState = "ok" | "warn" | "block";
export interface Composer {
  el: HTMLElement;
  segs(): Seg[];
  /** The text with each token written as "@LABEL": what a plain-text consumer sees. */
  text(): string;
  request(): MissionRequest;
  /** True when the text is a plain "@console ..." line for the existing console router. */
  isConsoleLine(): boolean;
  setText(text: string): void;
  /** Type text at the caret, as the keyboard would (so "@" opens the menu). */
  insertText(text: string): void;
  /** Rebuild the editor from a saved document, tokens included. */
  setSegs(segs: Seg[]): void;
  clear(): void;
  focus(): void;
  /** Colour tokens by state. Keys are "agent:<id>" or "model:<spec>". */
  mark(states: Record<string, TokenState>): void;
  destroy(): void;
}

const OBJ = "\uFFFC";
const TOK = "mcTok";

/** Walk a node (element or fragment) and produce the document. */
export function segsOf(root: Node): Seg[] {
  const out: Seg[] = [];
  const push = (t: string) => { if (!t) return; const last = out[out.length - 1]; if (last && last.t === "text") last.text += t; else out.push({ t: "text", text: t }); };
  const walk = (n: Node, first: boolean) => {
    if (n.nodeType === 3) { push((n.nodeValue ?? "").replace(/\u200b/g, "")); return; }
    if (!(n instanceof Element)) { n.childNodes.forEach((c, i) => walk(c, i === 0)); return; }
    if (n.classList.contains(TOK)) {
      const kind = n.getAttribute("data-kind");
      const label = n.getAttribute("data-label") ?? "";
      if (kind === "agent") out.push({ t: "mention", mention: { kind: "agent", id: n.getAttribute("data-key") ?? "", label } });
      else if (kind === "model") out.push({ t: "mention", mention: { kind: "model", spec: n.getAttribute("data-key") ?? "", label } });
      else if (kind === "machine") out.push({ t: "mention", mention: { kind: "machine", id: n.getAttribute("data-key") ?? "", label } });
      return;
    }
    // A blank line is <div><br></div>: the block already gave its newline, so a lone <br> inside a block adds none.
    if (n.tagName === "BR") { const p = n.parentElement; if (!(p && (p.tagName === "DIV" || p.tagName === "P") && p.childNodes.length === 1)) push("\n"); return; }
    const block = n.tagName === "DIV" || n.tagName === "P";
    if (block && !first) push("\n");
    n.childNodes.forEach((c, i) => walk(c, i === 0));
  };
  root.childNodes.forEach((c, i) => walk(c, i === 0));
  return out;
}

const joined = (segs: Seg[]) => segs.map((s) => (s.t === "text" ? s.text : OBJ)).join("");

export function mountComposer(host: HTMLElement, opts: ComposerOptions): Composer {
  const wrap = document.createElement("div");
  wrap.className = "mcWrap";
  const ed = document.createElement("div");
  ed.className = "mcEd";
  ed.contentEditable = "true";
  ed.setAttribute("role", "textbox");
  ed.setAttribute("aria-multiline", "true");
  ed.setAttribute("aria-label", "Mission");
  ed.setAttribute("data-placeholder", opts.placeholder ?? "Describe the mission. Type @ to add agents or models.");
  ed.spellcheck = false;
  wrap.append(ed);
  host.append(wrap);

  let menu: HTMLElement | null = null;
  let state: MenuState = { open: false, tab: "all", index: 0 };
  let list: Entry[] = [];
  let query = "";
  let marks: Record<string, TokenState> = {};
  /** Start offset of a trigger the user dismissed (Esc, or nothing matched). It stays shut until a different "@" is typed. */
  let dismissed = -1;
  let dismissedLen = 0;

  const segs = () => segsOf(ed);
  const changed = () => opts.onChange?.(segs(), toRequest(segs()));

  const beforeCaret = (): { text: string; node: Text | null; offset: number } | null => {
    const sel = getSelection();
    if (!sel || !sel.rangeCount || !sel.isCollapsed || !ed.contains(sel.anchorNode)) return null;
    const r = document.createRange();
    r.selectNodeContents(ed);
    r.setEnd(sel.anchorNode!, sel.anchorOffset);
    const text = joined(segsOf(r.cloneContents()));
    const node = sel.anchorNode!.nodeType === 3 ? (sel.anchorNode as Text) : null;
    return { text, node, offset: sel.anchorOffset };
  };

  const closeMenu = () => { state = { ...state, open: false }; menu?.remove(); menu = null; };
  let trigAt = -1;

  const draw = () => {
    if (!state.open) { menu?.remove(); menu = null; return; }
    if (!menu) { menu = document.createElement("div"); menu.className = "mcMenu"; menu.setAttribute("role", "listbox"); wrap.append(menu); }
    menu.replaceChildren();
    // Open upward when there is room above the editor, downward when there is not.
    const down = wrap.getBoundingClientRect().top < 340;
    menu.style.top = down ? "calc(100% + 6px)" : "auto";
    menu.style.bottom = down ? "auto" : "calc(100% + 6px)";
    const tabs = document.createElement("div");
    tabs.className = "mcTabs";
    for (const [t, label] of [["all", "All"], ["agents", "Agents"], ["models", "Models"]] as [Tab, string][]) {
      const b = document.createElement("button");
      b.textContent = label;
      b.setAttribute("aria-selected", String(state.tab === t));
      b.onmousedown = (e) => { e.preventDefault(); state = { ...state, tab: t, index: 0 }; refresh(); };
      tabs.append(b);
    }
    const mx = document.createElement("span");
    mx.textContent = "Machines: later";
    tabs.append(mx);
    const box = document.createElement("div");
    box.className = "mcList";
    if (!list.length) { const e = document.createElement("div"); e.className = "mcEmpty"; e.textContent = "Nothing matches. Keep typing, or press Esc."; box.append(e); }
    list.forEach((en, i) => {
      const row = document.createElement("div");
      row.className = "mcItem";
      row.setAttribute("role", "option");
      row.setAttribute("aria-selected", String(i === state.index));
      row.setAttribute("aria-disabled", String(en.disabled));
      const t = document.createElement("b"); t.textContent = (en.kind === "agent" ? "@" : "") + en.title;
      const s = document.createElement("small"); s.textContent = en.sub;
      const bd = document.createElement("em"); bd.textContent = en.disabled && en.reason ? `${en.reason}` : en.weak && en.reason ? `not confirmed: ${en.reason}` : en.badges.join(" · ");
      row.append(t, s, bd);
      row.onmousedown = (e) => { e.preventDefault(); if (!en.disabled) pick(i); };
      row.onmousemove = () => { if (!en.disabled && state.index !== i) { state = { ...state, index: i }; draw(); } };
      box.append(row);
    });
    const hint = document.createElement("div");
    hint.className = "mcHint";
    hint.textContent = "Up/Down move, Enter picks, Esc closes, Alt+Left/Right switch tab. A model after one agent is for that agent; after several, for the mission.";
    menu.append(tabs, box, hint);
    box.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  };

  const refresh = () => {
    const all = [...agentEntries(opts.agents()), ...modelEntries(opts.models())];
    list = rank(all, query, state.tab);
    if (!list[state.index] || list[state.index].disabled) state = { ...state, index: firstPickable(list) };
    draw();
  };

  const evaluate = () => {
    const b = beforeCaret();
    const trig = b && b.node ? menuTrigger(b.text, b.text.length) : null;
    if (!trig || !b) { dismissed = -1; if (state.open) closeMenu(); return; }
    trigAt = trig.start;
    const q0 = trig.query.toLowerCase();
    if (trig.start === 0 && (opts.consoles?.() ?? []).some((t) => t && q0.startsWith(t.toLowerCase()))) { dismissed = 0; dismissedLen = trig.query.length; if (state.open) closeMenu(); return; } // "@Sentinel 2 run it": a console, not the agent
    if (trig.start === dismissed && trig.query.length >= dismissedLen) return;
    dismissed = -1;
    query = trig.query;
    if (!state.open) state = { open: true, tab: "all", index: 0 };
    refresh();
    if (!list.length) { dismissed = trig.start; dismissedLen = trig.query.length; closeMenu(); } // nothing matches: it is plain text, and Enter must reach the text
  };

  const makeToken = (en: Entry): HTMLElement => {
    const m = en.mention;
    const key = m.kind === "model" ? m.spec : m.id;
    const s = document.createElement("span");
    s.className = TOK;
    s.contentEditable = "false";
    s.setAttribute("data-kind", m.kind);
    s.setAttribute("data-key", key);
    s.setAttribute("data-label", m.label);
    const st = marks[`${m.kind}:${key}`];
    if (st && st !== "ok") s.setAttribute("data-state", st);
    s.append(document.createTextNode(`${m.kind === "agent" ? "@" : "@"}${m.label}`));
    const x = document.createElement("span");
    x.className = "mcX"; x.textContent = "\u00d7"; x.setAttribute("aria-label", `Remove ${m.label}`);
    x.onmousedown = (e) => { e.preventDefault(); const next = s.nextSibling; s.remove(); if (next && next.nodeType === 3 && next.nodeValue === " ") next.remove(); changed(); ed.focus(); };
    s.append(x);
    return s;
  };

  const pick = (i: number) => {
    const en = list[i];
    const b = beforeCaret();
    if (!en || en.disabled || !b || !b.node) return;
    const n = b.node;
    const cut = query.length + 1; // the "@" and what was typed after it
    const from = b.offset - cut;
    if (from < 0 || n.nodeValue!.slice(from, b.offset) !== "@" + query) { closeMenu(); return; }
    const r = document.createRange();
    r.setStart(n, from); r.setEnd(n, b.offset);
    r.deleteContents();
    const tok = makeToken(en);
    const space = document.createTextNode(" ");
    r.insertNode(space);
    r.insertNode(tok);
    const sel = getSelection()!;
    const c = document.createRange();
    c.setStart(space, 1); c.collapse(true);
    sel.removeAllRanges(); sel.addRange(c);
    closeMenu();
    changed();
  };

  /** Backspace right after a token removes the token as one piece. */
  const backspaceToken = (): boolean => {
    const sel = getSelection();
    if (!sel || !sel.isCollapsed || !sel.anchorNode) return false;
    let prev: Node | null = null;
    const n = sel.anchorNode, off = sel.anchorOffset;
    if (n.nodeType === 3) {
      if (off === 0) prev = n.previousSibling;
      else if (off === 1 && n.nodeValue![0] === " " && n.previousSibling instanceof Element && n.previousSibling.classList.contains(TOK)) { /* the space we added: let it go first */ return false; }
    } else if (n === ed || n instanceof Element) prev = n.childNodes[off - 1] ?? null;
    if (prev instanceof Element && prev.classList.contains(TOK)) { prev.remove(); changed(); return true; }
    return false;
  };

  const onKey = (e: KeyboardEvent) => {
    if (state.open) {
      if (e.isComposing || e.keyCode === 229) return; // an IME owns Enter/Tab/arrows while composing
      const r = menuKey(state, e.key, list, e.altKey);
      if (r.consumed) {
        e.stopPropagation(); // Esc closes the menu, not the dock around it
        e.preventDefault();
        state = r.state;
        if (r.action.type === "pick") pick(r.action.index);
        else if (r.action.type === "close") { dismissed = trigAt; dismissedLen = 0; closeMenu(); }
        else refresh();
        return;
      }
    }
    if (e.key === "Backspace" && backspaceToken()) { e.preventDefault(); return; }
    if (e.key === "Enter" && !e.isComposing) {
      const wants = e.ctrlKey || e.metaKey || (!e.shiftKey && !e.altKey);
      if (wants && opts.onSubmit) { e.preventDefault(); const s = segs(); opts.onSubmit(e.shiftKey ? "plan" : "run", toRequest(s), s); return; }
      if (e.shiftKey) { e.preventDefault(); document.execCommand("insertText", false, "\n"); changed(); }
    }
  };

  const onInput = () => { changed(); evaluate(); };
  const onSel = () => { if (state.open) evaluate(); };
  const onBlur = () => setTimeout(() => { if (!wrap.contains(document.activeElement)) closeMenu(); }, 120);
  const onPaste = (e: ClipboardEvent) => { e.preventDefault(); document.execCommand("insertText", false, e.clipboardData?.getData("text/plain") ?? ""); };
  ed.addEventListener("keydown", onKey);
  ed.addEventListener("input", onInput);
  ed.addEventListener("click", onSel);
  ed.addEventListener("blur", onBlur);
  ed.addEventListener("paste", onPaste);

  return {
    el: wrap,
    segs,
    text: () => segs().map((s) => (s.t === "text" ? s.text : "@" + s.mention.label)).join(""),
    request: () => toRequest(segs()),
    isConsoleLine: () => isLegacyConsoleText(segs()),
    setText(t) { ed.textContent = t; changed(); },
    setSegs(list) { ed.replaceChildren(); for (const s of list) ed.append(s.t === "text" ? document.createTextNode(s.text) : makeToken({ mention: s.mention } as Entry)); changed(); },
    insertText(t) { ed.focus(); document.execCommand("insertText", false, t); },
    clear() { ed.replaceChildren(); closeMenu(); changed(); },
    focus() { ed.focus(); },
    mark(states) {
      marks = states;
      ed.querySelectorAll<HTMLElement>(`.${TOK}`).forEach((t) => {
        const st = states[`${t.getAttribute("data-kind")}:${t.getAttribute("data-key")}`];
        if (st && st !== "ok") t.setAttribute("data-state", st); else t.removeAttribute("data-state");
      });
    },
    destroy() { ed.removeEventListener("keydown", onKey); ed.removeEventListener("input", onInput); ed.removeEventListener("click", onSel); ed.removeEventListener("blur", onBlur); ed.removeEventListener("paste", onPaste); closeMenu(); wrap.remove(); },
  };
}
