// The project page's Code tab: past Claude Code sessions plus a live chat that drives `claude -p` with its tools.
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { ask } from "@tauri-apps/plugin-dialog";
import { isPermissionGranted, requestPermission, sendNotification } from "@tauri-apps/plugin-notification";
import { esc, uid } from "./types";
import { md } from "./studios";
import { claudeAppLink } from "./claudeapp";
import { openInBrowser } from "./nodes";
import { shortModel } from "./agile";
import { EFFORTS, MODELS, MODES, buildArgs, foldChunk, fromTranscript, newFold, slugOf, toMarkdown, type Fold, type Item } from "./codeparse";

export interface CodeSaved { model?: string; effort?: string; mode?: string; session?: string }
interface Row { id: string; title: string; size: number; modified_ms: number; messages_hint: number }
interface Att { name: string; path: string }
interface Sess {
  cwd: string; list: Row[]; sel?: string; items: Item[]; note: string; model?: string; fold?: Fold; streamId?: string; running: boolean; stopped: boolean;
  err: string; query: string; hits: Map<string, string> | null; atts: Att[]; open: Set<string>; pick: { model: string; effort: string; mode: string };
  diff: { open: boolean; files: [string, string][]; sel?: string; text: string };
  draft: string; allowed: Set<string>; mine: Set<string>; host?: HTMLElement; draw?: () => void; save?: () => void;
}
const S = new Map<string, Sess>(), BY_STREAM = new Map<string, Sess>();
const LIMIT = 400, CAP = 20000, MAX_ATT = 25 * 1024 * 1024, BUSY_MS = 120000;
const mdDone = new WeakMap<Item, { text: string; html: string }>();
/** Repaints happen every frame while streaming: only the text that changed is rendered again. */
const mdOf = (i: Item & { k: "text" }) => { let c = mdDone.get(i); if (c?.text !== i.text) mdDone.set(i, (c = { text: i.text, html: md(i.text) })); return c!.html; };
let wired: Promise<void> | undefined;

const sess = (cwd: string): Sess => {
  let s = S.get(cwd);
  if (!s) S.set(cwd, (s = { cwd, list: [], items: [], note: "", running: false, stopped: false, err: "", query: "", hits: null, atts: [], open: new Set(), diff: { open: false, files: [], text: "" }, draft: "", allowed: new Set(), mine: new Set(), pick: { model: "opus", effort: "default", mode: "acceptEdits" } }));
  return s;
};
const cap = (t: string) => (t.length > CAP ? `${t.slice(0, CAP)}\n… (${t.length - CAP} more characters not shown)` : t);
const age = (ms: number) => { const m = Math.max(0, Math.floor((Date.now() - ms) / 60000)); return m < 1 ? "now" : m < 60 ? `${m}m` : m < 1440 ? `${Math.floor(m / 60)}h` : `${Math.floor(m / 1440)}d`; };
const kb = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
const items = (s: Sess) => [...s.items, ...(s.fold?.items ?? [])];
const title = (s: Sess) => s.list.find((r) => r.id === s.sel)?.title ?? (s.sel ? "Session" : "New session");

function wire() {
  return (wired ??= (async () => {
    await listen<{ id: string; chunk: string }>("stream-out", ({ payload }) => {
      const s = BY_STREAM.get(payload.id);
      if (!s?.fold) return;
      foldChunk(s.fold, payload.chunk);
      const init = s.fold.items.find((i) => i.k === "init");
      if (init?.k === "init" && s.sel !== init.session) { s.sel = init.session; s.mine.add(init.session); }
      s.draw?.();
    });
    await listen<{ id: string; code: number; stderr: string }>("stream-done", ({ payload }) => {
      const s = BY_STREAM.get(payload.id);
      if (s) finish(s, payload.code, payload.stderr);
    });
  })());
}

const git = (cwd: string, args: string[]) => invoke<{ code: number; stdout: string; stderr: string }>("run_cmd", { cwd, program: "git", args, stdin: null });
/** The Changes panel, like the desktop app's diff pane: what the working tree differs from HEAD, file by file. */
async function loadDiff(s: Sess) {
  if (!s.diff.open) return;
  const st = await git(s.cwd, ["status", "--porcelain=v1", "-uall"]).catch(() => null);
  s.diff.files = st && !st.code ? st.stdout.split("\n").filter(Boolean).map((l) => [l.slice(0, 2).trim(), l.slice(3).replace(/^.* -> /, "").replace(/^"|"$/g, "")]) : [];
  const sel = s.diff.files.find(([, p]) => p === s.diff.sel);
  if (!sel) { s.diff.sel = undefined; s.diff.text = st?.code ? (st.stderr || "Not a git repository.") : ""; }
  else s.diff.text = sel[0] === "??" ? "New file, not tracked by git yet." : (await git(s.cwd, ["diff", "HEAD", "--", sel[1]]).catch(() => null))?.stdout || "No differences.";
  s.draw?.();
}
const diffHtml = (text: string) => text.split("\n").map((l) => `<div class="${/^\+(?!\+\+)/.test(l) ? "add" : /^-(?!--)/.test(l) ? "del" : /^@@/.test(l) ? "hunk" : ""}">${esc(l) || " "}</div>`).join("");

async function refreshList(s: Sess) {
  s.list = await invoke<Row[]>("claude_sessions", { cwd: s.cwd }).catch(() => s.list);
  s.draw?.();
}

async function loadSession(s: Sess, id?: string) {
  if (s.running) return;
  s.sel = id; s.items = []; s.note = ""; s.model = undefined; s.err = ""; s.allowed.clear();
  s.save?.();
  if (id) {
    try {
      const lines = await invoke<string[]>("claude_session_messages", { cwd: s.cwd, id, limit: LIMIT });
      if (s.sel !== id) return;
      s.items = fromTranscript(lines);
      if (lines.length >= LIMIT) s.note = `Showing the latest ${LIMIT} messages.`;
    } catch (e) { s.err = String(e); }
  }
  s.draw?.();
}

async function notify(s: Sess) {
  const showing = !!s.host?.isConnected && s.host.offsetParent !== null;
  if (!document.hidden && document.hasFocus() && showing) return;
  const last = [...items(s)].reverse().find((i) => i.k === "text" && i.role === "assistant");
  try {
    if (!((await isPermissionGranted()) || (await requestPermission()) === "granted")) return;
    sendNotification({ title: s.cwd.split(/[\\/]/).filter(Boolean).pop() ?? "Gideon", body: (last?.k === "text" ? last.text.trim().split("\n")[0] : "Claude finished").slice(0, 160) });
  } catch { /* notifications unavailable on this system */ }
}

function finish(s: Sess, code: number, stderr: string) {
  if (s.streamId) BY_STREAM.delete(s.streamId);
  const f = s.fold ?? newFold();
  foldChunk(f, "\n"); // flush a last line that had no newline
  const init = f.items.find((i) => i.k === "init");
  if (init?.k === "init") { s.sel = init.session; s.mine.add(init.session); s.model = init.model; s.save?.(); }
  const res = f.items.find((i) => i.k === "result");
  const fail = s.stopped ? "Stopped" : code && !(res?.k === "result" && res.error) ? stderr.trim().slice(0, 800) || `claude exited with code ${code}` : "";
  s.items.push(...f.items);
  if (fail) s.items.push({ k: "result", denials: [], error: fail });
  s.fold = undefined; s.streamId = undefined; s.running = false;
  s.draw?.();
  void refreshList(s);
  void loadDiff(s);
  void notify(s);
}

async function runTurn(s: Sess, prompt: string, allowed: string[] = []) {
  if (s.running || !prompt.trim()) return;
  s.err = "";
  // Two writers can fork a transcript. ponytail: "changed in the last 2 minutes" stands in for "still running"; a quiet live session passes.
  if (s.sel && !s.mine.has(s.sel)) {
    await refreshList(s);
    const row = s.list.find((r) => r.id === s.sel);
    if (row && Date.now() - row.modified_ms < BUSY_MS && !(await ask("This session changed in the last 2 minutes, so it may still be running somewhere else, such as a console or the Claude app. Continuing it here at the same time can split its history.\n\nContinue anyway?", { kind: "warning", okLabel: "Continue" }))) { s.draft = prompt; return s.draw?.(); }
    s.mine.add(s.sel);
  }
  const dir = await attDir(s.cwd), atts = s.atts;
  let cli: string;
  for (const t of allowed) s.allowed.add(t);
  try { cli = buildArgs({ ...s.pick, resume: s.sel, allowed: [...s.allowed], addDirs: atts.length ? [dir] : [] }); } catch (e) { s.err = String(e instanceof Error ? e.message : e); return s.draw?.(); }
  const text = atts.length ? `${prompt}\n\nAttached files (read them with the Read tool):\n${atts.map((a) => a.path).join("\n")}` : prompt;
  const id = uid();
  s.items.push({ k: "text", role: "user", text });
  s.atts = []; s.fold = newFold(); s.streamId = id; s.running = true; s.stopped = false;
  BY_STREAM.set(id, s);
  s.draw?.();
  try {
    await wire();
    await invoke("run_stream", { id, cwd: s.cwd, program: "cmd.exe", args: ["/d", "/s", "/c", cli], stdin: text });
  } catch (e) { finish(s, 1, String(e)); }
}

let home = "";
async function attDir(cwd: string) { home ||= await invoke<string>("home_dir"); return `${home}\\.paddock\\attachments\\${slugOf(cwd)}`; }

async function addFiles(s: Sess, files: File[]) {
  for (const f of files) {
    if (f.size > MAX_ATT) { s.err = `${f.name || "File"} is over 25 MB and was not attached.`; continue; }
    try {
      const path = `${await attDir(s.cwd)}\\${Date.now()}-${(f.name || "pasted-image.png").replace(/[^\w.-]+/g, "_")}`;
      await invoke("write_file", { path, bytes: [...new Uint8Array(await f.arrayBuffer())] });
      s.atts.push({ name: f.name || "pasted-image.png", path });
    } catch (e) { s.err = `Could not attach ${f.name}: ${e}`; }
  }
  s.draw?.();
}

function logHtml(s: Sess) {
  const all = items(s), out: string[] = [];
  const lastRes = all.length - 1;
  all.forEach((i, n) => {
    if (i.k === "text") out.push(i.role === "user" ? `<div class="cdMsg you"><div class="cdBub">${esc(i.text)}</div></div>` : `<div class="cdMsg"><div class="cdBub">${i.text ? mdOf(i) : "<span class=\"mut\">…</span>"}</div></div>`);
    else if (i.k === "tool") {
      out.push(`<details class="cdTool${i.error ? " err" : ""}" data-tid="${esc(i.id)}"${s.open.has(i.id) ? " open" : ""}><summary><b>${esc(i.name)}</b> <span>${esc(i.summary)}</span>${i.result === undefined && s.running ? ' <i class="cdRun">running</i>' : ""}</summary>
        <pre>${esc(cap(i.input))}</pre>${i.result !== undefined ? `<pre class="${i.error ? "bad" : ""}">${esc(cap(i.result))}</pre>` : ""}</details>`);
    } else if (i.k === "result") {
      if (i.error) out.push(`<div class="cdMsg err"><div class="cdBub">${esc(i.error)}</div></div>`);
      if (n === lastRes && !s.running) for (const d of i.denials) out.push(`<div class="cdDeny">Claude was not allowed to use <b>${esc(d.tool)}</b> <button class="gdMini" data-allow="${esc(d.tool)}">Allow and retry</button></div>`);
      // Headless Claude has no ExitPlanMode, so in plan mode it ends its turn with the plan as text. Approving switches the mode and goes on.
      if (n === lastRes && !s.running && !i.error && s.pick.mode === "plan") out.push(`<div class="cdDeny">Plan mode: Claude only planned. <button class="gdBtn primary" data-act="approve">Approve plan and start</button> <span class="mut">switches to acceptEdits</span></div>`);
    }
  });
  if (s.running) out.push(`<div class="cdMsg"><span class="mut cdRun">Working…</span></div>`);
  if (!out.length) out.push(`<div class="mut cdEmpty">${s.sel ? "No messages to show." : "Ask Claude Code to work in this project. It can read and edit files and run commands, within the permission mode you choose."}</div>`);
  return (s.note ? `<small class="mut">${esc(s.note)}</small>` : "") + out.join("");
}

/** The sidebar's "All projects" view, like the desktop app's session list: newest sessions across every open project. */
let allMode = false, allRows: (Row & { cwd: string; label: string })[] = [];
async function loadAll(projects: { cwd: string; label: string }[], redraw: () => void) {
  const per = await Promise.all(projects.map(async (p) => (await invoke<Row[]>("claude_sessions", { cwd: p.cwd }).catch(() => [] as Row[])).slice(0, 40).map((r) => ({ ...r, cwd: p.cwd, label: p.label }))));
  allRows = per.flat().sort((a, b) => b.modified_ms - a.modified_ms).slice(0, 200);
  redraw();
}

export function mountCode(host: HTMLElement, o: { cwd: string; ui: Record<string, CodeSaved>; save: () => void; projects?: () => { cwd: string; label: string }[]; go?: (cwd: string) => void }) {
  const s = sess(o.cwd);
  s.host = host;
  const saved = o.ui[o.cwd] ?? {};
  if (!s.running && !s.items.length && !s.sel) {
    s.pick = { model: saved.model ?? s.pick.model, effort: saved.effort ?? s.pick.effort, mode: saved.mode && saved.mode !== "bypassPermissions" ? saved.mode : s.pick.mode };
    if (saved.session && /^[0-9a-f-]{36}$/i.test(saved.session)) void loadSession(s, saved.session);
  }
  s.save = () => { o.ui[o.cwd] = { ...s.pick, mode: s.pick.mode === "bypassPermissions" ? saved.mode : s.pick.mode, session: s.sel }; o.save(); };
  const opts = (list: readonly string[], v: string) => list.map((x) => `<option value="${x}"${x === v ? " selected" : ""}>${x}</option>`).join("");
  host.innerHTML = `<aside class="cdSide"><button class="gdBtn primary" data-act="new">New session</button>${o.projects ? `<div class="cdScope"><button class="gdMini${allMode ? "" : " on"}" data-act="scope1">This project</button><button class="gdMini${allMode ? " on" : ""}" data-act="scopeall">All projects</button></div>` : ""}<input class="cdSearch" type="search" placeholder="Search sessions" autocomplete="off" spellcheck="false" value="${esc(s.query)}" />
      <div class="cdList" data-list></div></aside>
    <section class="cdMain"><header class="cdHead" data-head></header><div class="cdLog" data-log></div>
      <div class="gdCmd cdComposer" data-drop><div class="cdChips" data-chips></div><textarea rows="3" placeholder="Message Claude Code…  Enter sends, Shift+Enter for a new line" spellcheck="false"></textarea>
        <div class="gdCmdBar"><button data-act="attach" title="Attach files">📎</button><input type="file" multiple hidden />
          <label>Model <select data-pick="model">${opts(MODELS, s.pick.model)}</select></label><label>Effort <select data-pick="effort">${opts(EFFORTS, s.pick.effort)}</select></label>
          <label>Permissions <select data-pick="mode">${opts(MODES, s.pick.mode)}</select></label><span class="grow"></span><small class="bad" data-err></small>
          <button class="gdBtn primary" data-act="send">Send</button></div></div></section>
    <aside class="cdDiff" data-diff hidden></aside>`;
  const q = <T extends HTMLElement>(sel: string) => host.querySelector<T>(sel)!;
  const log = q("[data-log]"), ta = q<HTMLTextAreaElement>("textarea"), files = q<HTMLInputElement>("input[type=file]");
  let raf = 0;
  const paint = () => {
    raf = 0;
    if (!host.isConnected) return;
    const near = log.scrollHeight - log.scrollTop - log.clientHeight < 90;
    if (allMode) q("[data-list]").innerHTML = allRows.filter((r) => !s.hits || r.cwd !== o.cwd || s.hits.has(r.id)).map((r) => `<button class="cdRow${r.id === s.sel ? " on" : ""}" data-sid="${esc(r.id)}" data-cwd="${esc(r.cwd)}"${s.running ? " disabled" : ""}><b>${esc(r.title)}</b>
      <small>${esc(r.label)} · ${age(r.modified_ms)}</small></button>`).join("") || '<small class="mut">Loading…</small>';
    else q("[data-list]").innerHTML = s.list.filter((r) => !s.hits || s.hits.has(r.id)).map((r) => `<button class="cdRow${r.id === s.sel ? " on" : ""}" data-sid="${esc(r.id)}"${s.running && r.id !== s.sel ? " disabled" : ""}><b>${esc(r.title)}</b>
      <small>${age(r.modified_ms)} · ${kb(r.size)}</small>${s.hits?.get(r.id) ? `<em>${esc(s.hits.get(r.id)!)}</em>` : ""}</button>`).join("") || `<small class="mut">${s.hits ? "No matches." : "No sessions yet."}</small>`;
    const all = items(s), cost = all.reduce((t, i) => t + (i.k === "result" ? i.cost ?? 0 : 0), 0), link = claudeAppLink(s.sel);
    q("[data-head]").innerHTML = `<b>${esc(title(s))}</b>${s.model ? `<span class="gdChip">${esc(shortModel(s.model))}</span>` : ""}${cost ? `<span class="mut">$${cost.toFixed(3)}</span>` : ""}<span class="grow"></span>
      <button class="gdMini${s.diff.open ? " on" : ""}" data-act="diff" title="What changed in this project's files">Changes${s.diff.open && s.diff.files.length ? ` (${s.diff.files.length})` : ""}</button><button class="gdMini" data-act="export"${all.length ? "" : " disabled"}>Export</button><button class="gdMini" data-act="app"${link && !s.running ? "" : " disabled"} title="Continue this session in the Claude desktop app">Open in Claude app</button>`;
    log.innerHTML = logHtml(s);
    const dp = q("[data-diff]");
    host.classList.toggle("withDiff", s.diff.open); dp.hidden = !s.diff.open;
    if (s.diff.open) dp.innerHTML = `<header class="cdHead"><b>Changes</b><span class="grow"></span><button class="gdMini" data-act="diffrefresh">↻</button></header>
      <div class="cdDFiles">${s.diff.files.map(([k, p]) => `<button class="cdRow${p === s.diff.sel ? " on" : ""}" data-dfile="${esc(p)}"><b class="mono">${esc(p)}</b><small>${esc(k)}</small></button>`).join("") || '<small class="mut">No changes.</small>'}</div>
      ${s.diff.sel || s.diff.text ? `<pre class="cdDText">${diffHtml(s.diff.text)}</pre>` : ""}`;
    if (near) log.scrollTop = log.scrollHeight;
    q("[data-chips]").innerHTML = s.atts.map((a, n) => `<span class="gdChip">${esc(a.name)} <button class="gdMini" data-rm="${n}" title="Remove">×</button></span>`).join("");
    q("[data-err]").textContent = s.err;
    const b = q<HTMLButtonElement>("[data-act=send]");
    b.textContent = s.running ? "Stop" : "Send"; b.classList.toggle("stop", s.running);
  };
  s.draw = () => { if (!raf) raf = requestAnimationFrame(paint); };
  paint();
  void refreshList(s);
  if (allMode && o.projects) void loadAll(o.projects(), () => s.draw?.());
  ta.value = s.draft; ta.oninput = () => { s.draft = ta.value; };

  const send = () => { if (s.running) { s.stopped = true; void invoke("stream_kill", { id: s.streamId }).catch((e) => { s.err = String(e); s.draw?.(); }); return; } const t = ta.value; if (!t.trim()) return; ta.value = ""; s.draft = ""; void runTurn(s, t).then(() => { if (s.draft && ta.isConnected) ta.value = s.draft; }); };
  ta.onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } };
  ta.onpaste = (e) => { const f = [...(e.clipboardData?.files ?? [])]; if (f.length) { e.preventDefault(); void addFiles(s, f); } };
  const drop = q("[data-drop]");
  drop.ondragover = (e) => e.preventDefault();
  drop.ondrop = (e) => { e.preventDefault(); const f = [...(e.dataTransfer?.files ?? [])]; if (f.length) void addFiles(s, f); };
  files.onchange = () => { void addFiles(s, [...(files.files ?? [])]); files.value = ""; };
  let timer = 0;
  q<HTMLInputElement>(".cdSearch").oninput = (e) => {
    s.query = (e.target as HTMLInputElement).value;
    clearTimeout(timer);
    timer = window.setTimeout(async () => {
      const text = s.query.trim();
      s.hits = text ? new Map((await invoke<{ id: string; snippet: string }[]>("claude_session_search", { cwd: s.cwd, query: text }).catch(() => [])).map((h) => [h.id, h.snippet])) : null;
      s.draw?.();
    }, 300);
  };
  host.querySelectorAll<HTMLSelectElement>("select[data-pick]").forEach((sel) => {
    sel.onchange = async () => {
      const k = sel.dataset.pick as "model" | "effort" | "mode", prev = s.pick[k];
      if (k === "mode" && sel.value === "bypassPermissions" && !(await ask("Bypass permissions lets Claude run any command and edit any file in this project without asking.\n\nUse it for this session only?", { kind: "warning", okLabel: "Bypass" }))) { sel.value = prev; return; }
      s.pick[k] = sel.value; s.save?.();
    };
  });
  log.addEventListener("toggle", (e) => { const d = e.target as HTMLDetailsElement; const id = d.dataset?.tid; if (id) d.open ? s.open.add(id) : s.open.delete(id); }, true);
  host.onclick = async (e) => {
    const t = e.target as HTMLElement, act = t.closest<HTMLElement>("[data-act]")?.dataset.act;
    // Links in an answer open in the browser; the app's own window must never navigate away.
    const a = t.closest<HTMLAnchorElement>(".cdBub a[href]");
    if (a) { e.preventDefault(); const h = a.getAttribute("href") ?? ""; if (/^https?:\/\//.test(h)) void openInBrowser(h).catch((er) => { s.err = String(er); s.draw?.(); }); return; }
    const row = t.closest<HTMLElement>("[data-sid]"), allow = t.closest<HTMLElement>("[data-allow]")?.dataset.allow, rm = t.closest<HTMLElement>("[data-rm]")?.dataset.rm;
    if (act === "scope1" || act === "scopeall") { allMode = act === "scopeall"; host.querySelectorAll("[data-act^=scope]").forEach((b) => b.classList.toggle("on", (b as HTMLElement).dataset.act === act)); if (allMode && o.projects) void loadAll(o.projects(), () => s.draw?.()); s.draw?.(); return; }
    if (row?.dataset.cwd && row.dataset.cwd !== o.cwd && !s.running) { const other = sess(row.dataset.cwd); if (!other.running) { void loadSession(other, row.dataset.sid); o.go?.(row.dataset.cwd); } return; }
    if (row && !s.running) void loadSession(s, row.dataset.sid);
    else if (allow) void runTurn(s, `Permission granted for ${allow}. Continue.`, [allow]);
    else if (rm !== undefined) { s.atts.splice(Number(rm), 1); s.draw?.(); }
    else if (act === "approve") {
      s.pick.mode = "acceptEdits"; s.save?.();
      const sel = host.querySelector<HTMLSelectElement>("select[data-pick=mode]"); if (sel) sel.value = "acceptEdits";
      void runTurn(s, "The plan is approved. Implement it now.");
    } else if (act === "diff") { s.diff.open = !s.diff.open; s.draw?.(); void loadDiff(s); }
    else if (act === "diffrefresh") void loadDiff(s);
    else if (t.closest<HTMLElement>("[data-dfile]")) { s.diff.sel = t.closest<HTMLElement>("[data-dfile]")!.dataset.dfile; void loadDiff(s); }
    else if (act === "new") void loadSession(s);
    else if (act === "attach") files.click();
    else if (act === "send") send();
    else if (act === "app") {
      const link = claudeAppLink(s.sel);
      if (link && !s.running) await invoke("run_cmd", { cwd: ".", program: "rundll32.exe", args: ["url.dll,FileProtocolHandler", link], stdin: null }).catch((er) => { s.err = `Could not open the Claude app: ${er}`; s.draw?.(); });
    } else if (act === "export") {
      try {
        const path = await invoke<string | null>("pick_save", { defaultPath: `${title(s).replace(/[^\w .-]+/g, "").trim().slice(0, 50) || "session"}.md`, filterName: "Markdown", extensions: ["md"] });
        if (path) await invoke("write_file", { path, text: toMarkdown(items(s), title(s)) });
      } catch (er) { s.err = `Export failed: ${er}`; s.draw?.(); }
    }
  };
}
