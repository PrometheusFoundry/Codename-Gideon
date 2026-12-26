import { invoke } from "@tauri-apps/api/core";
import { pendingSaver } from "./pendingsave.ts";
import { listen } from "@tauri-apps/api/event";
import "highlight.js/styles/github-dark.css";
import { marked } from "marked";
import DOMPurify from "dompurify";
import { type Ctx, type Node, el, uid } from "./types";

// The Rust side shows the dialog and grants write access to the chosen path.
const saveDialog = (o: { defaultPath: string; filters: { name: string; extensions: string[] }[] }) =>
  invoke<string | null>("pick_save", { defaultPath: o.defaultPath, filterName: o.filters[0].name, extensions: o.filters[0].extensions });

interface CmdOut { code: number; stdout: string; stderr: string }
const isWin = navigator.userAgent.includes("Windows");
import { claudeDown, failover } from "./router";

const join = (a: string, b: string) => a.replace(/[\\/]+$/, "") + "/" + b;
const baseName = (p: string) => p.split(/[\\/]/).pop() ?? p;

/** Runs the user's own CLI headless (e.g. `claude -p`) in the repo, prompt on stdin. Uses their plan, no API keys. */
export async function runCli(cwd: string, cli: string, prompt: string) {
  const run = () => invoke<CmdOut>("run_cmd", {
    cwd, program: isWin ? "cmd.exe" : "sh", args: isWin ? ["/d", "/s", "/c", cli] : ["-lc", cli], stdin: prompt,
  });
  let r = await run();
  const down = r.code && cli.startsWith("claude") ? claudeDown((r.stderr + "\n" + r.stdout).split(/\r?\n/)) : "";
  if (down && (await failover(down))) r = await run();
  if (r.code) throw new Error((r.stderr || r.stdout).trim().slice(0, 800) || `${cli} exited with ${r.code}`);
  return r.stdout;
}

/** Runs one shell command in the repo with a time limit and no provider failover. Throws on a non-zero exit or a timeout. For checks that must run exactly what was written, such as a workflow `verify`. */
export async function runShell(cwd: string, cmd: string, timeoutSecs = 300) {
  const r = await invoke<CmdOut>("run_cmd", { cwd, program: isWin ? "cmd.exe" : "sh", args: isWin ? ["/d", "/s", "/c", cmd] : ["-lc", cmd], stdin: "", timeout_secs: timeoutSecs });
  if (r.code) throw new Error((r.stderr || r.stdout).trim().slice(0, 500) || `exit ${r.code}`);
  return r.stdout;
}

/** Same as runCli, but hands stdout to `onText` as it arrives, for live previews. */
export function runCliStream(cwd: string, cli: string, prompt: string, onText: (soFar: string) => void) {
  return runCliStreamArgs(cwd, isWin ? "cmd.exe" : "sh", isWin ? ["/d", "/s", "/c", cli] : ["-lc", cli], onText, prompt);
}

/** Runs one program with arguments, streaming its stdout to `onText`. */
export async function runCliStreamArgs(cwd: string, program: string, args: string[], onText: (soFar: string) => void, stdin = "") {
  const id = uid();
  let all = "";
  let finish!: (r: { code: number; stderr: string }) => void;
  const done = new Promise<{ code: number; stderr: string }>((r) => (finish = r));
  const unOut = await listen<{ id: string; chunk: string }>("stream-out", ({ payload }) => {
    if (payload.id === id) onText((all += payload.chunk));
  });
  const unDone = await listen<{ id: string; code: number; stderr: string }>("stream-done", ({ payload }) => {
    if (payload.id === id) finish(payload);
  });
  try {
    await invoke("run_stream", { id, cwd, program, args, stdin });
    const { code, stderr } = await done;
    if (code) throw new Error(stderr.trim().slice(0, 800) || `${program} exited with ${code}`);
    return all;
  } finally {
    unOut();
    unDone();
  }
}

/** Markdown to safe HTML: repo files may contain raw HTML, and this webview can call the app. */
export const md = (text: string) => DOMPurify.sanitize(marked.parse(text, { async: false }) as string);

const LANG: Record<string, string> = { ts: "typescript", tsx: "typescript", js: "javascript", jsx: "javascript", mjs: "javascript",
  rs: "rust", py: "python", md: "markdown", json: "json", toml: "ini", yml: "yaml", yaml: "yaml", css: "css", html: "xml",
  xml: "xml", sh: "bash", ps1: "powershell", cs: "csharp", go: "go", java: "java", c: "c", h: "c", cpp: "cpp", rb: "ruby",
  php: "php", sql: "sql", kt: "kotlin", swift: "swift" };
async function highlight(path: string, code: string) {
  const hljs = (await import("highlight.js/lib/common")).default; // lazy: keeps highlight.js out of the startup bundle
  const lang = LANG[path.split(".").pop()!.toLowerCase()];
  return lang && hljs.getLanguage(lang) ? hljs.highlight(code, { language: lang }).value : hljs.highlightAuto(code.slice(0, 20000)).value;
}
async function showFile(pre: HTMLElement, path: string) {
  try {
    const code = await invoke<string>("read_text", { path });
    pre.innerHTML = `<code class="hljs">${await highlight(path, code)}</code>`;
  } catch (e) {
    pre.textContent = String(e);
  }
}

// ---------- code studio ----------
export function mountCode(body: HTMLElement, ctx: Ctx) {
  const root = el("div", "studio code");
  const tree = el("div", "tree");
  const side = el("div", "preview");
  const head = el("div", "row");
  const name = el("b", "grow", "Pick a file");
  const pin = el("button", "", "Pin to board");
  pin.disabled = true;
  const pre = el("pre", "codeview");
  head.append(name, pin);
  side.append(head, pre);
  root.append(tree, side);
  body.append(root);
  let current = "";
  pin.onclick = () => current && ctx.addNode({ kind: "file", title: baseName(current), data: { path: current } });

  async function dir(container: HTMLElement, path: string, depth: number) {
    const entries = await invoke<{ name: string; path: string; dir: boolean }[]>("list_dir", { path }).catch(() => []);
    container.replaceChildren(...entries.map((e) => {
      const wrap = el("div");
      const row = el("button", "trow" + (e.dir ? " dir" : ""), (e.dir ? "▸ " : "") + e.name);
      row.style.paddingLeft = 8 + depth * 14 + "px";
      const kids = el("div");
      row.onclick = () => {
        if (!e.dir) {
          current = e.path;
          name.textContent = e.path.slice(ctx.cwd.length).replace(/^[\\/]/, "");
          pin.disabled = false;
          tree.querySelectorAll(".on").forEach((x) => x.classList.remove("on"));
          row.classList.add("on");
          return showFile(pre, e.path);
        }
        const open = row.textContent!.startsWith("▾");
        row.textContent = (open ? "▸ " : "▾ ") + e.name;
        if (open) kids.replaceChildren();
        else dir(kids, e.path, depth + 1);
      };
      wrap.append(row, kids);
      return wrap;
    }));
  }
  dir(tree, ctx.cwd, 0);
}

export function mountFile(body: HTMLElement, n: Node) {
  const pre = el("pre", "codeview filenode");
  const bar = el("div", "row filebar");
  const r = el("button", "", "↻");
  r.title = "Reload from disk";
  r.onclick = () => showFile(pre, n.data.path);
  bar.append(el("small", "grow hint", n.data.path), r);
  body.append(bar, pre);
  showFile(pre, n.data.path);
}

// ---------- markdown vault ----------
export function mountVault(body: HTMLElement, n: Node, ctx: Ctx) {
  const d: { open?: string; view: "edit" | "preview" | "graph" } = (n.data ??= { view: "edit" });
  const root = el("div", "studio vault");
  const list = el("div", "tree");
  const main = el("div", "preview");
  const bar = el("div", "row");
  const title = el("b", "grow");
  const views = (["edit", "preview", "graph"] as const).map((v) => {
    const b = el("button", "", v[0].toUpperCase() + v.slice(1));
    b.onclick = () => { d.view = v; ctx.save(); render(); };
    return b;
  });
  const ta = el("textarea", "vaulted");
  const prev = el("div", "mdview");
  const canvas = el("canvas", "graph");
  const saved = el("small", "hint");
  bar.append(title, ...views, saved);
  main.append(bar, ta, prev, canvas);
  root.append(list, main);
  body.append(root);
  let files: string[] = [];
  let text = "";
  let timer = 0;
  let hitTest: (x: number, y: number) => { f: string } | undefined = () => undefined;

  /** A relative link from note `from` to a Markdown file, as a vault path (or undefined if it isn't one). */
  const resolveRel = (from: string, href: string) => {
    const dir = from.includes("/") ? from.slice(0, from.lastIndexOf("/") + 1) : "";
    const norm: string[] = [];
    (dir + decodeURIComponent(href)).split("/").forEach((p) => (p === ".." ? norm.pop() : p !== "." && norm.push(p)));
    return files.find((f) => f.toLowerCase() === norm.join("/").toLowerCase());
  };
  const linksOf = (src: string, from: string) => {
    const out = new Set<string>();
    for (const m of src.matchAll(/\[\[([^\]|#]+)/g)) {
      const want = m[1].trim().toLowerCase();
      const hit = files.find((f) => baseName(f).replace(/\.md$/i, "").toLowerCase() === want);
      if (hit) out.add(hit);
    }
    for (const m of src.matchAll(/\]\(([^)#\s]+\.md)\)/gi)) {
      const hit = resolveRel(from, m[1]);
      if (hit) out.add(hit);
    }
    return [...out];
  };

  async function load() {
    files = await invoke<string[]>("list_files", { root: ctx.cwd, ext: "md" });
    const newNote = el("input", "kadd");
    newNote.placeholder = "+ new note (name)";
    newNote.onkeydown = async (e) => {
      if (e.key !== "Enter" || !newNote.value.trim()) return;
      const rel = newNote.value.trim().replace(/\.md$/i, "") + ".md";
      if (!files.includes(rel)) await invoke("write_file", { path: join(ctx.cwd, rel), text: `# ${rel.replace(/\.md$/, "")}\n\n` });
      d.open = rel;
      await load();
    };
    list.replaceChildren(newNote, ...files.map((f) => {
      const b = el("button", "trow" + (f === d.open ? " on" : ""));
      b.innerHTML = `<span></span><small></small>`;
      b.children[0].textContent = baseName(f);
      b.children[1].textContent = f.includes("/") ? " " + f.slice(0, f.lastIndexOf("/")) : "";
      b.onclick = () => { d.open = f; ctx.save(); open(); };
      return b;
    }));
    if (!files.length) list.append(el("small", "hint", "No Markdown files in this repo yet."));
    open();
  }
  const saver = pendingSaver((path, text) => invoke("write_file", { path, text }));
  const flush = async () => {
    clearTimeout(timer);
    const err = await saver.flush();
    if (err) { saved.textContent = `not saved: ${err}`; timer = window.setTimeout(flush, 5000); } // stays queued and visible until a write succeeds
    else saved.textContent = "saved";
  };
  async function open() {
    await flush();
    list.querySelectorAll<HTMLElement>(".trow").forEach((b, i) => b.classList.toggle("on", files[i] === d.open));
    text = d.open ? await invoke<string>("read_text", { path: join(ctx.cwd, d.open) }).catch(() => "") : "";
    title.textContent = d.open ?? "No note open";
    ta.value = text;
    render();
  }
  ta.oninput = () => {
    text = ta.value;
    saved.textContent = "…";
    clearTimeout(timer);
    if (!d.open) return;
    saver.set(join(ctx.cwd, d.open), text); // path and text captured now, so a note switch can't redirect the write
    timer = window.setTimeout(flush, 600);
  };
  prev.onclick = (e) => {
    const a = (e.target as HTMLElement).closest<HTMLAnchorElement>("a[data-note]");
    if (!a) return;
    e.preventDefault();
    d.open = a.dataset.note!;
    open();
  };
  function render() {
    views.forEach((b, i) => b.classList.toggle("on", ["edit", "preview", "graph"][i] === d.view));
    ta.hidden = d.view !== "edit";
    prev.hidden = d.view !== "preview";
    canvas.hidden = d.view !== "graph";
    if (d.view === "preview") {
      prev.innerHTML = md(text.replace(/\[\[([^\]|#]+)(?:\|([^\]]+))?\]\]/g, (_, t, label) => `[${label ?? t}](#wiki:${encodeURIComponent(t.trim())})`));
      prev.querySelectorAll<HTMLAnchorElement>('a[href^="#wiki:"]').forEach((a) => {
        const want = decodeURIComponent(a.getAttribute("href")!.slice(6)).toLowerCase();
        const hit = files.find((f) => baseName(f).replace(/\.md$/i, "").toLowerCase() === want);
        if (hit) a.dataset.note = hit;
        else a.classList.add("missing");
      });
      prev.querySelectorAll<HTMLAnchorElement>("a:not([data-note])").forEach((a) => {
        const href = a.getAttribute("href") ?? "";
        const hit = d.open && /\.md$/i.test(href) && !/^[a-z]+:/i.test(href) ? resolveRel(d.open, href) : undefined;
        if (hit) a.dataset.note = hit;
        else a.setAttribute("target", "_blank");
      });
    }
    if (d.view === "graph") graph();
  }

  // Force-directed link graph. ponytail: O(n²) repulsion, fine to a few hundred notes; use a quadtree beyond that.
  async function graph() {
    const texts = await Promise.all(files.slice(0, 400).map((f) => invoke<string>("read_text", { path: join(ctx.cwd, f) }).catch(() => "")));
    const nodes = files.slice(0, 400).map((f, i) => ({ f, x: Math.cos(i) * 100 * Math.random(), y: Math.sin(i) * 100 * Math.random(), vx: 0, vy: 0 }));
    const idx = new Map(nodes.map((nd, i) => [nd.f, i]));
    const edges = nodes.flatMap((nd, i) => linksOf(texts[i], nd.f).map((t) => [i, idx.get(t)!] as const).filter(([, j]) => j !== undefined && j !== i));
    const deg = nodes.map((_, i) => edges.filter(([a, b]) => a === i || b === i).length);
    const ctx2 = canvas.getContext("2d")!;
    let frames = 0;
    const step = () => {
      if (canvas.hidden || !canvas.isConnected) return;
      const W = (canvas.width = canvas.clientWidth * 2), H = (canvas.height = canvas.clientHeight * 2);
      for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i], b = nodes[j], dx = a.x - b.x, dy = a.y - b.y, d2 = dx * dx + dy * dy + 0.01, f = 900 / d2;
        a.vx += dx * f; a.vy += dy * f; b.vx -= dx * f; b.vy -= dy * f;
      }
      edges.forEach(([i, j]) => {
        const a = nodes[i], b = nodes[j], dx = b.x - a.x, dy = b.y - a.y;
        a.vx += dx * 0.02; a.vy += dy * 0.02; b.vx -= dx * 0.02; b.vy -= dy * 0.02;
      });
      nodes.forEach((p) => { p.vx -= p.x * 0.01; p.vy -= p.y * 0.01; p.x += p.vx *= 0.6; p.y += p.vy *= 0.6; });
      const xs = nodes.map((p) => p.x), ys = nodes.map((p) => p.y);
      const minX = Math.min(...xs, -1), maxX = Math.max(...xs, 1), minY = Math.min(...ys, -1), maxY = Math.max(...ys, 1);
      const s = Math.min((W - 120) / (maxX - minX), (H - 80) / (maxY - minY));
      const P = (p: { x: number; y: number }) => [60 + (p.x - minX) * s, 40 + (p.y - minY) * s];
      ctx2.clearRect(0, 0, W, H);
      ctx2.strokeStyle = "rgba(43,188,179,0.35)";
      ctx2.lineWidth = 2;
      edges.forEach(([i, j]) => { const [x1, y1] = P(nodes[i]), [x2, y2] = P(nodes[j]); ctx2.beginPath(); ctx2.moveTo(x1, y1); ctx2.lineTo(x2, y2); ctx2.stroke(); });
      ctx2.font = "20px Geist Variable, system-ui";
      nodes.forEach((p, i) => {
        const [x, y] = P(p);
        ctx2.fillStyle = p.f === d.open ? "#e8b048" : "#e8604d";
        ctx2.beginPath(); ctx2.arc(x, y, 5 + Math.min(10, deg[i] * 2), 0, 7); ctx2.fill();
        ctx2.fillStyle = "#c0c0c0";
        ctx2.fillText(baseName(p.f).replace(/\.md$/i, ""), x + 10, y + 6);
      });
      hitTest = (cx, cy) => nodes.find((p) => { const [x, y] = P(p); return Math.hypot(x - cx * 2, y - cy * 2) < 18; });
      if (frames++ < 240) requestAnimationFrame(step);
    };
    step();
  }
  canvas.onclick = (e) => {
    const r = canvas.getBoundingClientRect();
    // The board may be zoomed: convert screen pixels back to the canvas's own CSS pixels.
    const hit = hitTest((e.clientX - r.left) * (canvas.clientWidth / r.width), (e.clientY - r.top) * (canvas.clientHeight / r.height));
    if (hit) { d.open = hit.f; d.view = "edit"; ctx.save(); open(); }
  };
  load();
}

// ---------- document studio ----------
const DOCS: Record<string, string> = {
  "README": "Write a README.md for this repository: what it is, features, how to install, run and test it, and the project layout.",
  "Architecture overview": "Write an architecture overview of this repository: components, how they talk to each other, data flow, key files, and design decisions.",
  "Onboarding guide": "Write an onboarding guide for a new developer on this repository: setup, the first files to read, conventions, and common tasks.",
  "API reference": "Write an API reference for the public interfaces of this repository (endpoints, commands or exported functions) with parameters and examples.",
  "Changelog": "Read the git history (git log) and write a changelog grouped by version or date, in plain language.",
};
export function mountDoc(body: HTMLElement, n: Node, ctx: Ctx) {
  const d: { type: string; extra: string; markdown: string } = (n.data ??= { type: "README", extra: "", markdown: "" });
  const root = el("div", "panel doc");
  const row = el("div", "row");
  const sel = el("select");
  sel.append(...Object.keys(DOCS).map((k) => Object.assign(el("option", "", k), { value: k })), Object.assign(el("option", "", "Custom…"), { value: "custom" }));
  sel.value = d.type;
  const gen = el("button", "primary", "Generate");
  const pdf = el("button", "", "Export PDF");
  const mdBtn = el("button", "", "Save .md");
  row.append(sel, el("span", "grow"), gen, pdf, mdBtn);
  const extra = el("textarea");
  extra.rows = 2;
  extra.placeholder = "Extra instructions (or the whole brief for Custom)";
  extra.value = d.extra;
  const status = el("small", "hint");
  const view = el("div", "mdview docview");
  root.append(row, extra, status, view);
  body.append(root);
  const show = () => { view.innerHTML = d.markdown ? md(d.markdown) : `<p class="hint">Generated documents appear here.</p>`; };
  sel.onchange = () => { d.type = sel.value; ctx.save(); };
  extra.oninput = () => { d.extra = extra.value; ctx.save(); };
  gen.onclick = async () => {
    const brief = d.type === "custom" ? d.extra : `${DOCS[d.type]} ${d.extra}`;
    if (!brief.trim()) return extra.focus();
    gen.disabled = true;
    const t0 = Date.now();
    const tick = setInterval(() => (status.textContent = `Writing with ${ctx.settings().studioCli}… ${Math.round((Date.now() - t0) / 1000)}s`), 500);
    try {
      let frame = 0;
      d.markdown = (await runCliStream(ctx.cwd, ctx.settings().studioCli,
        `${brief}\n\nInspect the repository as needed. Output only the finished Markdown document, with no preamble.`, (soFar) => {
          d.markdown = soFar;
          if (!frame) frame = requestAnimationFrame(() => { frame = 0; show(); view.scrollTop = view.scrollHeight; });
        })).trim();
      status.textContent = `Done in ${Math.round((Date.now() - t0) / 1000)}s.`;
      ctx.save();
      show();
    } catch (e) {
      status.textContent = String(e);
    } finally {
      clearInterval(tick);
      gen.disabled = false;
    }
  };
  pdf.onclick = () => d.markdown && printHtml(md(d.markdown));
  mdBtn.onclick = async () => {
    const path = await saveDialog({ defaultPath: join(ctx.cwd, (d.type === "custom" ? "document" : d.type.toLowerCase().replace(/\s+/g, "-")) + ".md"), filters: [{ name: "Markdown", extensions: ["md"] }] });
    if (path) await invoke("write_file", { path, text: d.markdown });
  };
  show();
}

/** Paginated PDF through the system print dialog ("Save as PDF"). */
export function printHtml(html: string) {
  const p = document.getElementById("print")!;
  p.innerHTML = html;
  window.print();
  setTimeout(() => (p.innerHTML = ""), 1000);
}

// ---------- diagram studio ----------
const DIAGRAMS: Record<string, string> = {
  "Architecture": "a Mermaid flowchart of this repository's high-level architecture: its main components and how they connect",
  "Data flow": "a Mermaid flowchart of how data moves through this repository, from inputs to storage and outputs",
  "Module dependencies": "a Mermaid flowchart of the main modules or folders of this repository and which depend on which",
  "Data model": "a Mermaid erDiagram of the data model (entities, fields, relationships) of this repository",
  "Main flow (sequence)": "a Mermaid sequenceDiagram of the most important user or request flow in this repository",
};
let mermaidReady: Promise<typeof import("mermaid").default> | null = null;
const loadMermaid = () => (mermaidReady ??= import("mermaid").then((m) => {
  m.default.initialize({ startOnLoad: false, theme: "base", securityLevel: "strict", htmlLabels: false, flowchart: { htmlLabels: false },
    themeVariables: { darkMode: true, background: "#161618", primaryColor: "#29292d", primaryTextColor: "#f5f5f5",
      primaryBorderColor: "#e8604d", lineColor: "#9a9aa2", secondaryColor: "#1f1f22", tertiaryColor: "#333338",
      fontFamily: "Geist Variable, system-ui, sans-serif" } } as any);
  return m.default;
}));
export async function renderMermaid(src: string) {
  const mermaid = await loadMermaid();
  return (await mermaid.render("m" + uid(), src)).svg;
}

export function mountDiagram(body: HTMLElement, n: Node, ctx: Ctx) {
  const d: { type: string; src: string } = (n.data ??= { type: "Architecture", src: "" });
  const root = el("div", "panel diagram");
  const row = el("div", "row");
  const sel = el("select");
  sel.append(...Object.keys(DIAGRAMS).map((k) => Object.assign(el("option", "", k), { value: k })));
  sel.value = d.type;
  const gen = el("button", "primary", "Generate");
  const spill = el("button", "", "Spill onto board");
  const png = el("button", "", "PNG");
  const exc = el("button", "", ".excalidraw");
  row.append(sel, el("span", "grow"), gen, spill, png, exc);
  const src = el("textarea", "mermaidsrc");
  src.rows = 4;
  src.placeholder = "Mermaid source (editable)";
  src.value = d.src;
  const status = el("small", "hint");
  const view = el("div", "svgview");
  root.append(row, src, status, view);
  body.append(root);
  let svg = "";
  let timer = 0;
  async function draw() {
    if (!d.src.trim()) { view.innerHTML = `<p class="hint">Diagrams of the repo appear here.</p>`; return; }
    try {
      svg = await renderMermaid(d.src);
      view.innerHTML = svg;
      status.textContent = "";
    } catch (e) {
      status.textContent = "Mermaid: " + String(e).slice(0, 300);
    }
  }
  sel.onchange = () => { d.type = sel.value; ctx.save(); };
  src.oninput = () => { d.src = src.value; ctx.save(); clearTimeout(timer); timer = window.setTimeout(draw, 500); };
  gen.onclick = async () => {
    gen.disabled = true;
    const t0 = Date.now();
    const tick = setInterval(() => (status.textContent = `Drawing with ${ctx.settings().studioCli}… ${Math.round((Date.now() - t0) / 1000)}s`), 500);
    try {
      const out = await runCli(ctx.cwd, ctx.settings().studioCli,
        `Inspect this repository and output ${DIAGRAMS[d.type]}. Keep it readable (under 30 nodes). Output only the Mermaid code in a \`\`\`mermaid block.`);
      d.src = (out.match(/```mermaid\s*([\s\S]*?)```/)?.[1] ?? out).trim();
      src.value = d.src;
      ctx.save();
      await draw();
    } catch (e) {
      status.textContent = String(e);
    } finally {
      clearInterval(tick);
      gen.disabled = false;
    }
  };
  spill.onclick = () => svg && ctx.addNode({ kind: "figure", title: d.type, data: { svg } });
  png.onclick = async () => {
    if (!svg) return;
    const path = await saveDialog({ defaultPath: join(ctx.cwd, `${d.type.replace(/\W+/g, "-").toLowerCase()}.png`), filters: [{ name: "PNG", extensions: ["png"] }] });
    if (path) await invoke("write_file", { path, bytes: [...(await svgToPng(svg)).bytes] });
  };
  exc.onclick = async () => {
    if (!svg) return;
    const path = await saveDialog({ defaultPath: join(ctx.cwd, `${d.type.replace(/\W+/g, "-").toLowerCase()}.excalidraw`), filters: [{ name: "Excalidraw", extensions: ["excalidraw"] }] });
    if (path) await invoke("write_file", { path, text: JSON.stringify(await toExcalidraw(svg)) });
  };
  draw();
}

/** A diagram spilled onto the board: no panel chrome, just the figure. */
export function mountFigure(body: HTMLElement, n: Node) {
  const f = el("div", "figure");
  f.innerHTML = DOMPurify.sanitize(n.data?.svg ?? "", { USE_PROFILES: { svg: true, svgFilters: true } });
  body.append(f);
}

export async function svgToPng(svg: string) {
  const doc = new DOMParser().parseFromString(svg, "image/svg+xml").documentElement;
  const vb = (doc.getAttribute("viewBox") ?? "0 0 800 600").split(/[\s,]+/).map(Number);
  const [w, h] = [vb[2] || 800, vb[3] || 600];
  doc.setAttribute("width", String(w));
  doc.setAttribute("height", String(h));
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(doc)], { type: "image/svg+xml" }));
  const img = new Image();
  await new Promise((ok, bad) => { img.onload = ok; img.onerror = bad; img.src = url; });
  const c = document.createElement("canvas");
  c.width = w * 2;
  c.height = h * 2;
  const g = c.getContext("2d")!;
  g.fillStyle = "#161618";
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(img, 0, 0, c.width, c.height);
  URL.revokeObjectURL(url);
  const dataURL = c.toDataURL("image/png");
  const bytes = Uint8Array.from(atob(dataURL.split(",")[1]), (ch) => ch.charCodeAt(0));
  return { dataURL, bytes, w, h };
}

/** An .excalidraw scene holding the diagram as one image element (opens in excalidraw.com). */
export async function toExcalidraw(svg: string) {
  const { dataURL, w, h } = await svgToPng(svg);
  const fileId = uid() + uid();
  const now = Date.now();
  return {
    type: "excalidraw", version: 2, source: "gideon",
    elements: [{ id: uid(), type: "image", x: 0, y: 0, width: w, height: h, angle: 0, strokeColor: "transparent",
      backgroundColor: "transparent", fillStyle: "solid", strokeWidth: 1, strokeStyle: "solid", roughness: 0, opacity: 100,
      groupIds: [], frameId: null, roundness: null, seed: now % 100000, version: 1, versionNonce: now % 99991, isDeleted: false,
      boundElements: null, updated: now, link: null, locked: false, status: "saved", fileId, scale: [1, 1] }],
    appState: { viewBackgroundColor: "#ffffff", gridSize: null },
    files: { [fileId]: { mimeType: "image/png", id: fileId, dataURL, created: now } },
  };
}
