import { invoke } from "@tauri-apps/api/core";
import { openInBrowser } from "./nodes";

interface CmdOut { code: number; stdout: string; stderr: string }
const h = (html: string) => Object.assign(document.createElement("div"), { className: "panel", innerHTML: html });
const q = <T extends HTMLElement>(root: HTMLElement, s: string) => root.querySelector(s) as T;

/** Branch, status, log, and commit/pull/push through the user's own git. */
export function mountGit(body: HTMLElement, cwd: string) {
  const p = h(`<div class="row"><b class="branch">…</b><span class="sync"></span><a class="pr" hidden></a><span class="grow"></span>
    <button data-a="refresh" title="Refresh">↻</button><button data-a="pull">Pull</button><button data-a="push">Push</button></div>
    <pre class="status"></pre>
    <div class="row"><input class="msg grow" placeholder="Commit message"><button data-a="commit">Commit all</button></div>
    <pre class="log"></pre><pre class="err"></pre>`);
  body.append(p);
  const git = (...args: string[]) => invoke<CmdOut>("run_cmd", { cwd, program: "git", args });
  const err = q<HTMLElement>(p, ".err");

  async function refresh() {
    const st = await git("status", "-sb").catch((e) => ({ code: 1, stdout: "", stderr: String(e) }));
    if (st.code) {
      q(p, ".branch").textContent = "Not a git repository";
      err.textContent = st.stderr.trim();
      return;
    }
    const [head, ...files] = st.stdout.trimEnd().split("\n");
    q(p, ".branch").textContent = head.replace(/^## /, "").split("...")[0];
    q(p, ".sync").textContent = head.match(/\[(.+)\]/)?.[1] ?? "";
    q(p, ".status").textContent = files.join("\n") || "Working tree clean";
    q(p, ".log").textContent = (await git("log", "--oneline", "-8")).stdout;
  }
  /** The branch's pull request through the user's gh. Network: on open and Refresh only, not every 5 s. */
  async function pr() {
    const a = q<HTMLAnchorElement>(p, ".pr");
    const r = await invoke<CmdOut>("run_cmd", { cwd, program: "gh", args: ["pr", "view", "--json", "number,title,state,isDraft,url,statusCheckRollup"] }).catch(() => null);
    let j: any;
    try { j = r && !r.code ? JSON.parse(r.stdout) : null; } catch { j = null; }
    a.hidden = !j;
    if (!j) return;
    const checks: any[] = j.statusCheckRollup ?? [], ok = checks.filter((c) => /^(SUCCESS|NEUTRAL|SKIPPED)$/.test(c.conclusion ?? c.state ?? "")).length;
    a.textContent = `PR #${j.number} · ${j.isDraft ? "draft" : String(j.state).toLowerCase()}${checks.length ? ` · checks ${ok}/${checks.length}` : ""}`;
    a.title = j.title; a.href = j.url;
  }
  async function act(args: string[][]) {
    err.textContent = "Working…";
    for (const a of args) {
      const r = await git(...a);
      if (r.code) { err.textContent = (r.stderr || r.stdout).trim(); return refresh(); }
    }
    err.textContent = "";
    refresh();
  }
  p.onclick = (e) => {
    const a = (e.target as HTMLElement).dataset.a;
    const msg = q<HTMLInputElement>(p, ".msg");
    const link = (e.target as HTMLElement).closest<HTMLAnchorElement>("a.pr");
    if (link) { e.preventDefault(); void openInBrowser(link.href).catch((x) => (err.textContent = String(x))); return; }
    if (a === "refresh") { refresh(); pr(); }
    if (a === "pull") act([["pull", "--ff-only"]]);
    if (a === "push") act([["push", "-u", "origin", "HEAD"]]).then(pr);
    if (a === "commit") {
      if (!msg.value.trim()) return msg.focus();
      act([["add", "-A"], ["commit", "-m", msg.value.trim()]]).then(() => (msg.value = ""));
    }
  };
  refresh();
  pr();
  const t = setInterval(() => (p.isConnected ? p.offsetParent && refresh() : clearInterval(t)), 5000);
}

interface Row { day: string; project: string; input: number; output: number; cache_read: number; cache_write: number }
const fmt = (n: number) => (n >= 1e6 ? (n / 1e6).toFixed(1) + "M" : n >= 1e3 ? Math.round(n / 1e3) + "k" : String(n));

/** Tokens per day and per agent (Claude Code, Codex), plus Claude's top projects, all from local session logs. */
export function mountUsage(body: HTMLElement, dirs: () => string[], codexHomes: () => string[]) {
  const p = h(`<div class="row"><b>Tokens by day and agent, last 14 days</b><span class="grow"></span>
    <button data-a="refresh" title="Refresh">↻</button></div>
    <div class="bars"></div><div class="legend"><span class="sw out"></span>Claude Code <span class="sw codex"></span>Codex
    <span class="grow"></span><span class="totals"></span></div>
    <table class="projects"></table>`);
  body.append(p);
  async function refresh() {
    const days = [...Array(14)].map((_, i) => new Date(Date.now() - (13 - i) * 864e5).toISOString().slice(0, 10));
    const [rows, codex] = await Promise.all([
      invoke<Row[]>("claude_usage", { dirs: dirs(), since: days[0] }),
      Promise.all(codexHomes().map((home) => invoke<{ day: string; input: number; output: number }[]>("codex_tokens", { home, since: days[0] })))
        .then((x) => x.flat()),
    ]);
    const per = days.map((d) => ({
      claude: rows.filter((r) => r.day === d).reduce((a, r) => a + r.input + r.output, 0),
      codex: codex.filter((r) => r.day === d).reduce((a, r) => a + r.input + r.output, 0),
    }));
    const max = Math.max(1, ...per.map((x) => x.claude + x.codex));
    q(p, ".bars").replaceChildren(...per.map((x, i) => {
      const col = document.createElement("div");
      col.className = "bar";
      col.title = `${days[i]}: Claude Code ${fmt(x.claude)}, Codex ${fmt(x.codex)} (input + output)`;
      col.innerHTML = `<i class="codex" style="height:${(x.codex / max) * 100}%"></i><i class="out" style="height:${(x.claude / max) * 100}%"></i><span>${days[i].slice(8)}</span>`;
      return col;
    }));
    const sum = (k: "claude" | "codex") => per.reduce((a, x) => a + x[k], 0);
    q(p, ".totals").textContent = `Claude ${fmt(sum("claude"))} · Codex ${fmt(sum("codex"))}`;
    const byProject = new Map<string, number>();
    rows.forEach((r) => byProject.set(r.project, (byProject.get(r.project) ?? 0) + r.input + r.output));
    const top = [...byProject].sort((a, b) => b[1] - a[1]).slice(0, 6);
    q(p, ".projects").innerHTML = top.length ? "" : "<tr><td>No Claude Code sessions in this period.</td></tr>";
    top.forEach(([name, n]) => {
      const tr = (q(p, ".projects") as HTMLTableElement).insertRow();
      tr.insertCell().textContent = name.replace(/^[A-Za-z]--/, ""); // Claude's folder name for the project path
      tr.insertCell().textContent = fmt(n);
    });
  }
  p.onclick = (e) => (e.target as HTMLElement).dataset.a === "refresh" && refresh();
  refresh();
}
