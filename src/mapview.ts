import { type Board, type Node, el } from "./types";
import { paint, ic } from "./icons";

// The mission map: every orchestrator, team and console of the project as a tree you can filter, search and act on.
export interface MapHost {
  boards(): Board[];                 // the open project's workspaces
  status(id: string): string;        // working | needs | idle | stopped
  since(id: string): number;         // ms timestamp the current state began (0 if unknown)
  goTo(id: string): void;
  interrupt(id: string): void;       // Esc: stop the current turn, keep the session
  stop(id: string): void;
  start(id: string): void;
  events(): { at: number; text: string; node?: string; kind: string }[];
}

const LABEL: Record<string, string> = { working: "Working", needs: "Needs you", idle: "Idle", stopped: "Stopped" };
let filter = "all", query = "", picked = "";

export function openMap(h: MapHost) {
  let dlg = document.querySelector<HTMLDialogElement>("#mapDlg");
  if (!dlg) {
    dlg = el("dialog") as HTMLDialogElement;
    dlg.id = "mapDlg";
    document.body.append(dlg);
    dlg.addEventListener("click", (e) => e.target === dlg && dlg!.close());
  }
  const d = dlg;
  const render = () => {
    type Row = { n: Node; b: Board; st: string };
    const rows: Row[] = h.boards().flatMap((b) => b.nodes.filter((n) => n.kind === "console").map((n) => ({ n, b, st: h.status(n.id) })));
    const orchs = h.boards().flatMap((b) => b.nodes.filter((n) => n.kind === "mission" || n.kind === "orchestrator"));
    const count = (s: string) => rows.filter((r) => r.st === s).length;
    const shown = rows.filter((r) => (filter === "all" || r.st === filter) &&
      (!query || `${r.n.title} ${r.n.team ?? ""} ${r.n.role ?? ""} ${r.n.label ?? ""}`.toLowerCase().includes(query)));
    if (!shown.some((r) => r.n.id === picked)) picked = shown[0]?.n.id ?? "";
    const groups = new Map<string, Row[]>();
    for (const r of shown) {
      const g = r.n.role === "orchestrator" ? "Orchestrators" : r.n.team ? `Team · ${r.n.team}` : "No team";
      groups.set(g, [...(groups.get(g) ?? []), r]);
    }
    const teams = new Set(rows.map((r) => r.n.team).filter(Boolean));

    d.replaceChildren();
    const head = el("div", "mdHead");
    head.append(el("div", "mdTitle", ""), el("span", "grow"));
    head.querySelector(".mdTitle")!.innerHTML = `<b>Mission map</b><small>${orchs.length} orchestrator${orchs.length === 1 ? "" : "s"} · ${teams.size} team${teams.size === 1 ? "" : "s"} · ${rows.length} console${rows.length === 1 ? "" : "s"} · ${count("working")} working</small>`;
    const close = el("button", "", "");
    close.innerHTML = ic("x");
    close.title = "Close (Esc)";
    close.onclick = () => d.close();
    head.append(close);

    const bar = el("div", "mdBar");
    for (const f of ["all", "working", "needs", "idle", "stopped"]) {
      const c = el("button", "chip" + (filter === f ? " on" : "") + " " + f, `${f === "all" ? "All" : LABEL[f]} ${f === "all" ? rows.length : count(f)}`);
      c.onclick = () => { filter = f; render(); };
      bar.append(c);
    }
    const search = el("input", "mdSearch");
    search.placeholder = "Find a console or team…";
    search.value = query;
    search.oninput = () => { query = search.value.toLowerCase(); render(); search.focus(); search.setSelectionRange(search.value.length, search.value.length); };
    bar.append(el("span", "grow"), search);

    const list = el("div", "mdList");
    for (const [g, rs] of groups) {
      list.append(el("div", "mdGroup", `${g}  ·  ${rs.filter((r) => r.st === "working").length}/${rs.length} working`));
      for (const r of rs) {
        const row = el("button", "mdRow" + (r.n.id === picked ? " on" : ""));
        row.dataset.id = r.n.id;
        row.append(el("span", "dot " + r.st), el("b", "", r.n.title), el("small", "hint grow", r.n.label ?? r.n.command ?? ""),
          el("small", "hint", h.boards().length > 1 ? r.b.ws ?? "" : ""), el("span", "mdSt " + r.st, LABEL[r.st] ?? r.st));
        row.onclick = () => { picked = r.n.id; render(); };
        row.ondblclick = () => { d.close(); h.goTo(r.n.id); };
        list.append(row);
      }
    }
    if (!shown.length) list.append(el("p", "hint", rows.length ? "Nothing matches." : "No consoles in this project yet."));

    const side = el("div", "mdSide");
    const stat = el("div", "mdStats");
    for (const s of ["working", "needs", "idle", "stopped"]) stat.append(el("span", "mdSt " + s, `${LABEL[s]} ${count(s)}`));
    side.append(stat);
    const sel = rows.find((r) => r.n.id === picked);
    if (sel) {
      const box = el("div", "mdSel");
      const mins = h.since(sel.n.id) ? Math.max(0, Math.round((Date.now() - h.since(sel.n.id)) / 60000)) : 0;
      box.append(el("b", "", sel.n.title), el("small", "hint", [sel.n.team, sel.n.role].filter(Boolean).join(" · ") || "no team"),
        el("small", "hint", `${LABEL[sel.st] ?? sel.st}${mins && sel.st !== "stopped" ? ` for ${mins} min` : ""} · ${sel.b.ws ?? sel.b.name}`));
      const act = (label: string, icon: string, fn: () => void, cls = "") => {
        const x = el("button", cls, "");
        x.innerHTML = `${ic(icon)} ${label}`;
        x.onclick = () => { fn(); setTimeout(render, 300); };
        box.append(x);
      };
      act("Go to console", "crosshair", () => { d.close(); h.goTo(sel.n.id); }, "primary");
      if (sel.st === "working") act("Interrupt turn", "pause", () => h.interrupt(sel.n.id));
      if (sel.st === "stopped") act("Start / resume", "play", () => h.start(sel.n.id));
      else act("Stop console", "square", () => h.stop(sel.n.id), "danger");
      side.append(box);
    }
    const evs = h.events();
    if (evs.length) {
      const feed = el("div", "mdEvents");
      feed.append(el("b", "", "Recent activity"));
      for (const e of evs) {
        const r = el("button", "mdEv " + e.kind);
        r.append(el("time", "", ((d) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`)(new Date(e.at))), el("span", "", e.text));
        if (e.node) r.onclick = () => { d.close(); h.goTo(e.node!); }; else r.disabled = true;
        feed.append(r);
      }
      side.append(feed);
    }
    side.append(el("small", "hint", "↑ ↓ select · Enter go to · Esc close"));

    const body = el("div", "mdBody");
    body.append(list, side);
    d.append(head, bar, body);
    paint(d);
  };
  d.onkeydown = (e) => {
    if (e.target instanceof HTMLInputElement && !["ArrowDown", "ArrowUp", "Enter"].includes(e.key)) return;
    const vis = [...d.querySelectorAll<HTMLElement>(".mdRow")].map((r) => r.dataset.id!);
    const i = vis.indexOf(picked);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); picked = vis[Math.min(vis.length - 1, Math.max(0, i + (e.key === "ArrowDown" ? 1 : -1)))] ?? picked; render(); }
    if (e.key === "Enter" && picked) { e.preventDefault(); d.close(); h.goTo(picked); }
  };
  render();
  const tick = setInterval(() => (d.open ? (document.activeElement?.classList.contains("mdSearch") ? null : render()) : clearInterval(tick)), 2000);
  d.showModal();
}
