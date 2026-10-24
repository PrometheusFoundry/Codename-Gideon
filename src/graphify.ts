import { invoke, convertFileSrc } from "@tauri-apps/api/core";
import { type Ctx, type Node, el } from "./types";
import { md, runCliStreamArgs } from "./studios";

interface CmdOut { code: number; stdout: string; stderr: string }
const OUT = "graphify-out";

/** graphify's own UI for the board's repo: its HTML views (graph, 3D map, tree), the report, questions, and updates. */
export function mountGraphify(body: HTMLElement, n: Node, ctx: Ctx) {
  const d: { tab: "view" | "report" | "ask"; view?: string; askType: string } = (n.data ??= { tab: "view", askType: "query" });
  const root = el("div", "panel graphify");
  const bar = el("div", "row");
  const tabs = (["view", "report", "ask"] as const).map((t) => {
    const b = el("button", "", { view: "Graph", report: "Report", ask: "Ask" }[t]);
    b.onclick = () => { d.tab = t; ctx.save(); render(); };
    return b;
  });
  const views = el("select");
  views.title = "graphify views found in graphify-out";
  const update = el("button", "", "Update graph");
  update.title = "graphify update . (re-extracts code, no LLM)";
  const status = el("small", "hint grow");
  bar.append(...tabs, views, status, update);

  const frame = el("iframe", "gframe");
  // The views are generated pages that load their libraries from a CDN; they get scripts but no app access.
  frame.setAttribute("sandbox", "allow-scripts allow-popups");
  const report = el("div", "mdview");
  const ask = el("div", "gask");
  const askRow = el("div", "row");
  const type = el("select");
  type.append(...[["query", "Ask a question"], ["explain", "Explain a node"], ["path", "Path between A -> B"]]
    .map(([v, t]) => Object.assign(el("option", "", t), { value: v })));
  type.value = d.askType;
  const q = el("input", "grow");
  q.placeholder = "e.g. how does the timesheet sync work?";
  const go = el("button", "primary", "Ask");
  askRow.append(type, q, go);
  const answer = el("pre", "ganswer");
  ask.append(askRow, answer);
  root.append(bar, frame, report, ask);
  body.append(root);

  const outDir = ctx.cwd.replace(/[\\/]+$/, "") + "/" + OUT;
  let htmls: string[] = [];

  async function loadViews() {
    htmls = (await invoke<string[]>("list_files", { root: outDir, ext: "html" }).catch(() => []))
      // Skip build templates and dated snapshot folders; keep graph.html first.
      .filter((f) => !/template/i.test(f) && !/\d{4}-\d{2}-\d{2}/.test(f))
      .sort((a, b) => Number(b === "graph.html") - Number(a === "graph.html") || a.localeCompare(b));
    views.replaceChildren(...htmls.map((f) => Object.assign(el("option", "", label(f)), { value: f })));
    if (!d.view || !htmls.includes(d.view)) d.view = htmls[0];
    if (d.view) views.value = d.view;
    views.hidden = !htmls.length;
  }
  const label = (f: string) => (f === "graph.html" ? "Knowledge graph" : /3d/i.test(f) ? "3D architecture map" : /tree/i.test(f) ? "Tree" : f);

  async function render() {
    tabs.forEach((b, i) => b.classList.toggle("on", ["view", "report", "ask"][i] === d.tab));
    frame.hidden = d.tab !== "view";
    report.hidden = d.tab !== "report";
    ask.hidden = d.tab !== "ask";
    views.disabled = d.tab !== "view";
    if (d.tab === "view") {
      if (!d.view) {
        frame.removeAttribute("src");
        status.textContent = `No ${OUT}/ in this project yet. Run "Update graph", or /graphify in Claude Code for the full graph.`;
        return;
      }
      status.textContent = "";
      const src = convertFileSrc(`${outDir}/${d.view}`);
      if (frame.dataset.src !== src) {
        frame.dataset.src = src;
        // The asset protocol serves these pages without a charset (UTF-8 shows as "Â·"), so load the text
        // ourselves. Pages that pull relative files (scripts, data) still need the real URL.
        const html = await invoke<string>("read_text", { path: `${outDir}/${d.view}` }).catch(() => "");
        const relative = /\s(?:src|href)=["'](?![a-z]+:|\/\/|#|data:)[^"']+["']/i.test(html);
        if (html && !relative) { frame.removeAttribute("src"); frame.srcdoc = html; }
        else { frame.removeAttribute("srcdoc"); frame.src = src; }
      }
    }
    if (d.tab === "report") {
      const text = await invoke<string>("read_text", { path: `${outDir}/GRAPH_REPORT.md` }).catch(() => "");
      report.innerHTML = text ? md(text) : `<p class="hint">No GRAPH_REPORT.md yet.</p>`;
    }
    if (d.tab === "ask") q.focus();
  }

  views.onchange = () => { d.view = views.value; ctx.save(); render(); };
  type.onchange = () => {
    d.askType = type.value;
    q.placeholder = { query: "e.g. how does the timesheet sync work?", explain: "a node name, e.g. TimesheetService", path: "NodeA -> NodeB" }[type.value]!;
    ctx.save();
  };
  async function runAsk() {
    const text = q.value.trim();
    if (!text) return;
    const args = d.askType === "path" ? ["path", ...text.split(/\s*->\s*/).slice(0, 2)] : [d.askType, text];
    if (args[0] === "path" && args.length < 3) { answer.textContent = 'Write it as: NodeA -> NodeB'; return; }
    go.disabled = true;
    answer.textContent = "…";
    try {
      const r = await invoke<CmdOut>("run_cmd", { cwd: ctx.cwd, program: "graphify", args, stdin: null });
      answer.textContent = (r.stdout || r.stderr).trim() || "(no answer)";
    } catch (e) {
      answer.textContent = `Could not run graphify: ${e}\nInstall it with: pip install graphifyy`;
    } finally {
      go.disabled = false;
    }
  }
  go.onclick = runAsk;
  q.onkeydown = (e) => e.key === "Enter" && runAsk();

  update.onclick = async () => {
    update.disabled = true;
    const t0 = Date.now();
    try {
      await runCliStreamArgs(ctx.cwd, "graphify", ["update", "."], (soFar) => {
        status.textContent = soFar.trim().split("\n").pop()?.slice(0, 120) ?? "";
      });
      status.textContent = `Graph updated in ${Math.round((Date.now() - t0) / 1000)}s.`;
      frame.dataset.src = "";
      await loadViews();
      await render();
    } catch (e) {
      status.textContent = String(e).slice(0, 200);
    } finally {
      update.disabled = false;
    }
  };

  loadViews().then(render);
}
