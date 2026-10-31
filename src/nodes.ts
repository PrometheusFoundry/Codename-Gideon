import { invoke } from "@tauri-apps/api/core";
import { docUrl, safeUrl } from "./guard";
import { type Ctx, type Node, el, uid } from "./types";

// ---------- kanban ----------
interface Card { id: string; text: string }
interface Column { id: string; title: string; cards: Card[] }

/** Opens a URL in the default browser. Not explorer.exe: it can ignore a URL and open the Documents folder instead. */
export const openInBrowser = (url: string) => safeUrl(url) ? invoke("run_cmd", { cwd: ".", program: "rundll32.exe", args: ["url.dll,FileProtocolHandler", url], stdin: null }) : Promise.reject(new Error("Not a plain http(s) URL."));

export function mountKanban(body: HTMLElement, n: Node, ctx: Ctx) {
  const d: { columns: Column[] } = (n.data ??= {
    columns: ["To do", "Doing", "Done"].map((title) => ({ id: uid(), title, cards: [] })),
  });
  const root = el("div", "kanban");
  body.append(root);
  let drag: { card?: string; col?: string } = {};

  const move = <T>(arr: T[], from: number, to: number) => arr.splice(to, 0, arr.splice(from, 1)[0]);
  function render() {
    root.replaceChildren(...d.columns.map((col, ci) => {
      const c = el("section", "kcol");
      const head = el("header");
      const title = el("span", "ktitle", col.title);
      title.contentEditable = "plaintext-only";
      title.onblur = () => { col.title = title.textContent!.trim() || col.title; ctx.save(); };
      head.draggable = true;
      head.ondragstart = (e) => { drag = { col: col.id }; e.dataTransfer!.setData("text/plain", "col"); };
      const btn = (t: string, tip: string, f: () => void) => {
        const b = el("button", "", t);
        b.title = tip;
        b.onclick = () => { f(); ctx.save(); render(); };
        return b;
      };
      head.append(title, el("span", "kcount", String(col.cards.length)),
        btn("⇤", "Move to start", () => move(d.columns, ci, 0)),
        btn("◂", "Move left", () => ci > 0 && move(d.columns, ci, ci - 1)),
        btn("▸", "Move right", () => ci < d.columns.length - 1 && move(d.columns, ci, ci + 1)),
        btn("⇥", "Move to end", () => move(d.columns, ci, d.columns.length - 1)),
        btn("×", "Delete column", () => (!col.cards.length || confirm(`Delete "${col.title}" and its cards?`)) && d.columns.splice(ci, 1)));
      const list = el("div", "kcards");
      col.cards.forEach((card) => {
        const k = el("div", "kcard", card.text);
        k.draggable = true;
        k.dataset.id = card.id;
        k.ondragstart = (e) => { drag = { card: card.id }; e.dataTransfer!.setData("text/plain", "card"); e.stopPropagation(); };
        k.ondblclick = () => {
          k.contentEditable = "plaintext-only";
          k.focus();
          k.onblur = () => {
            k.contentEditable = "false";
            card.text = k.textContent!.trim();
            if (!card.text) col.cards = col.cards.filter((x) => x !== card);
            ctx.save();
            render();
          };
        };
        list.append(k);
      });
      const add = el("input", "kadd");
      add.placeholder = "+ card";
      add.onkeydown = (e) => {
        if (e.key !== "Enter" || !add.value.trim()) return;
        col.cards.push({ id: uid(), text: add.value.trim() });
        ctx.save();
        render();
        (root.querySelectorAll<HTMLInputElement>(".kadd")[ci])?.focus();
      };
      c.ondragover = (e) => e.preventDefault();
      c.ondrop = (e) => {
        e.preventDefault();
        if (drag.col) {
          const from = d.columns.findIndex((x) => x.id === drag.col);
          if (from >= 0 && from !== ci) move(d.columns, from, ci);
        } else if (drag.card) {
          const src = d.columns.find((x) => x.cards.some((k) => k.id === drag.card))!;
          const card = src.cards.find((k) => k.id === drag.card)!;
          src.cards = src.cards.filter((k) => k !== card);
          const before = (e.target as HTMLElement).closest<HTMLElement>(".kcard")?.dataset.id;
          const at = before ? col.cards.findIndex((k) => k.id === before) : -1;
          col.cards.splice(at < 0 ? col.cards.length : at, 0, card);
        }
        drag = {};
        ctx.save();
        render();
      };
      c.append(head, list, add);
      return c;
    }), (() => {
      const b = el("button", "kaddcol", "+ Column");
      b.onclick = () => { d.columns.push({ id: uid(), title: "New", cards: [] }); ctx.save(); render(); };
      return b;
    })());
  }
  render();
}

// ---------- checklist ----------
export function mountChecklist(body: HTMLElement, n: Node, ctx: Ctx) {
  const d: { items: { text: string; done: boolean }[] } = (n.data ??= { items: [] });
  const root = el("div", "checklist");
  body.append(root);
  function render(focus = -1) {
    const done = d.items.filter((i) => i.done).length;
    const rows = d.items.map((it, i) => {
      const r = el("label", "citem" + (it.done ? " done" : ""));
      const cb = el("input");
      cb.type = "checkbox";
      cb.checked = it.done;
      cb.onchange = () => { it.done = cb.checked; ctx.save(); render(); };
      const t = el("input");
      t.value = it.text;
      t.oninput = () => { it.text = t.value; ctx.save(); };
      t.onkeydown = (e) => {
        if (e.key === "Enter") { d.items.splice(i + 1, 0, { text: "", done: false }); ctx.save(); render(i + 1); }
        if (e.key === "Backspace" && !t.value) { e.preventDefault(); d.items.splice(i, 1); ctx.save(); render(i - 1); }
      };
      r.append(cb, t);
      return r;
    });
    const add = el("button", "cadd", "+ item");
    add.onclick = () => { d.items.push({ text: "", done: false }); ctx.save(); render(d.items.length - 1); };
    root.replaceChildren(el("div", "cprogress", `${done}/${d.items.length} done`), ...rows, add);
    if (focus >= 0) root.querySelectorAll<HTMLInputElement>(".citem input:not([type])")[focus]?.focus();
  }
  render();
}

// ---------- text label ----------
export function mountText(body: HTMLElement, n: Node, ctx: Ctx) {
  const t = el("div", "biglabel", n.text || "Label");
  t.contentEditable = "plaintext-only";
  t.oninput = () => { n.text = t.textContent ?? ""; ctx.save(); };
  body.append(t);
}

// ---------- calendar ----------
export function mountCalendar(body: HTMLElement, n: Node, ctx: Ctx) {
  const d: { events: Record<string, string[]>; month?: string } = (n.data ??= { events: {} });
  const root = el("div", "calendar");
  body.append(root);
  const iso = (dt: Date) => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
  function render() {
    const m = d.month ? new Date(d.month + "-01T00:00") : new Date();
    const first = new Date(m.getFullYear(), m.getMonth(), 1);
    const start = new Date(first);
    start.setDate(1 - ((first.getDay() + 6) % 7)); // weeks start on Monday
    const head = el("div", "calhead");
    const nav = (t: string, delta: number) => {
      const b = el("button", "", t);
      b.onclick = () => { const x = new Date(first); x.setMonth(x.getMonth() + delta); d.month = iso(x).slice(0, 7); ctx.save(); render(); };
      return b;
    };
    head.append(nav("‹", -1), el("b", "", first.toLocaleDateString(undefined, { month: "long", year: "numeric" })), nav("›", 1));
    const grid = el("div", "calgrid");
    ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].forEach((w) => grid.append(el("span", "calw", w)));
    const today = iso(new Date());
    for (let i = 0; i < 42; i++) {
      const day = new Date(start);
      day.setDate(start.getDate() + i);
      const key = iso(day);
      const cell = el("div", "calday" + (day.getMonth() !== first.getMonth() ? " out" : "") + (key === today ? " today" : ""));
      cell.append(el("span", "num", String(day.getDate())));
      (d.events[key] ?? []).forEach((ev, j) => {
        const e = el("div", "ev", ev);
        e.title = "Click to remove";
        e.onclick = (x) => { x.stopPropagation(); d.events[key].splice(j, 1); if (!d.events[key].length) delete d.events[key]; ctx.save(); render(); };
        cell.append(e);
      });
      cell.ondblclick = () => {
        const inp = el("input", "evin");
        inp.placeholder = "Event, Enter";
        cell.append(inp);
        inp.focus();
        inp.onkeydown = (e) => {
          if (e.key === "Enter" && inp.value.trim()) { (d.events[key] ??= []).push(inp.value.trim()); ctx.save(); render(); }
          if (e.key === "Escape") inp.remove();
        };
        inp.onblur = () => inp.remove();
      };
      grid.append(cell);
    }
    root.replaceChildren(head, grid, el("small", "hint", "Double-click a day to add an event; click an event to remove it."));
  }
  render();
}

// ---------- live web tile ----------
export function mountWeb(body: HTMLElement, n: Node, ctx: Ctx) {
  const d: { url: string; html?: string } = (n.data ??= { url: "http://localhost:3000" });
  const bar = el("div", "webbar");
  const url = el("input", "grow");
  url.value = d.url;
  const frame = el("iframe");
  // A placed document is written to a file and served on the gdoc protocol: scripts only, no app origin, and not
  // bound by the app's CSP (srcdoc would inherit it and break inline scripts and CDNs). Real URLs are cross-origin.
  const SB_URL = "allow-scripts allow-forms allow-same-origin allow-popups allow-modals", SB_DOC = "allow-scripts";
  const showUrl = (u: string) => { frame.removeAttribute("srcdoc"); frame.setAttribute("sandbox", SB_URL); frame.src = u; };
  const go = () => {
    d.url = /^https?:\/\//.test(url.value) ? url.value : `http://${url.value}`;
    url.value = d.url;
    delete d.html;
    showUrl(d.url);
    ctx.save();
  };
  url.onkeydown = (e) => e.key === "Enter" && go();
  const reload = el("button", "", "↻");
  reload.title = "Reload";
  reload.onclick = () => { if (!d.url) return; frame.src = "about:blank"; setTimeout(() => showUrl(d.url), 30); };
  const inspect = el("button", "", "Inspect");
  inspect.title = "Open the web inspector (select this tile's frame in it)";
  inspect.onclick = () => invoke("open_devtools");
  const ext = el("button", "", "Open");
  ext.title = "Open in your default browser";
  ext.onclick = () => void openInBrowser(d.url).catch(() => {});
  bar.append(url, reload, ext, inspect);
  body.append(bar, frame);
  // A document an agent placed (gideon html) renders in place; typing a URL turns the tile back into a preview.
  if (d.html && !d.url) {
    const html = d.html;
    frame.removeAttribute("srcdoc");
    frame.setAttribute("sandbox", SB_DOC);
    url.placeholder = "document · type a URL to browse";
    invoke<string>("app_dir", { sub: "docs" })
      .then(async (dir) => { const path = `${dir}/${n.id.replace(/[^\w-]/g, "_")}.html`; await invoke("write_file", { path, text: html }); if (d.html === html) frame.src = docUrl(path); })
      .catch((e) => { frame.srcdoc = `<p style="font:13px sans-serif;color:#c55">Could not show this document: ${String(e).replace(/[<&]/g, "")}</p>`; });
  }
  else showUrl(d.url);
}

// ---------- image ----------
export function mountImage(body: HTMLElement, n: Node) {
  const img = el("img", "imgnode");
  img.src = n.data?.src ?? "";
  img.draggable = false;
  body.append(img);
}

// ---------- project memory ----------
export function mountMemory(body: HTMLElement, n: Node, ctx: Ctx) {
  const d: { scope: "global" | "repo" } = (n.data ??= { scope: "repo" });
  const root = el("div", "panel memory");
  const tabs = el("div", "row");
  const ta = el("textarea", "grow");
  const push = el("div", "row");
  const sel = el("select", "grow");
  const go = el("button", "primary", "Push");
  go.title = "Type this memory into the chosen console. Nothing reaches a console unless you push it.";
  const status = el("small", "hint");
  function render() {
    tabs.replaceChildren(...(["repo", "global"] as const).map((s) => {
      const b = el("button", s === d.scope ? "on" : "", s === "repo" ? "This repo" : "Global");
      b.onclick = () => { d.scope = s; ctx.save(); render(); };
      return b;
    }));
    ta.value = ctx.memory.get(d.scope);
    ta.placeholder = d.scope === "repo" ? "Facts about this repo every agent should know…" : "Preferences for every project…";
    targets();
  }
  function targets() {
    const keep = sel.value;
    sel.replaceChildren(...ctx.consoles().map((c) => Object.assign(el("option", "", c.title), { value: c.id })),
      Object.assign(el("option", "", "All consoles"), { value: "*" }));
    if (keep) sel.value = keep;
  }
  ta.oninput = () => ctx.memory.set(d.scope, ta.value);
  go.onclick = async () => {
    const text = `Project memory (${d.scope === "repo" ? "this repo" : "global"}):\n${ta.value.trim()}`;
    const ids = sel.value === "*" ? ctx.consoles().map((c) => c.id) : [sel.value];
    let sent = 0;
    for (const id of ids) if (ta.value.trim() && (await ctx.send(id, text))) sent++;
    status.textContent = sent ? `Pushed to ${sent} console(s).` : "Nothing pushed: empty memory or no running console.";
  };
  sel.onfocus = targets;
  push.append(sel, go);
  root.append(tabs, ta, push, status);
  body.append(root);
  render();
}
