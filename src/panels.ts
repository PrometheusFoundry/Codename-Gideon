import { invoke } from "@tauri-apps/api/core";
import { openInBrowser } from "./nodes";
import { esc } from "./types";
import { ic, paint } from "./icons";
import { GH_KINDS, ghArgs, ghRows, type GhKind } from "./github";
import { settle } from "./usage";
const SOURCE_MS = 15_000; // per usage source; one slow Codex home must not blank the page

interface CmdOut { code: number; stdout: string; stderr: string }
const h = (html: string) => Object.assign(document.createElement("div"), { className: "panel", innerHTML: html });
const q = <T extends HTMLElement>(root: HTMLElement, s: string) => root.querySelector(s) as T;
const st = (k: string) => (k === "??" ? "U" : k[0]);
const diffHtml = (text: string) => text.split("\n").map((l) => `<div class="${/^\+(?!\+\+)/.test(l) ? "add" : /^-(?!--)/.test(l) ? "del" : /^@@/.test(l) ? "hunk" : ""}">${esc(l) || " "}</div>`).join("");

/** Branch, ahead/behind, PR, changed files with per-file diffs, and commit/pull/push through the user's own git. */
export function mountGit(body: HTMLElement, cwd: string) {
  const p = h(`<div class="gtHead"><span class="gtBranch">${ic("git-branch")}<b class="branch">…</b></span><span class="sync gtSync"></span><a class="pr gtPr" hidden></a><span class="grow"></span>
    <button data-a="refresh" title="Refresh" aria-label="Refresh">↻</button><button data-a="pull" title="Pull (fast-forward only)">Pull</button><button data-a="push" title="Push the current branch">Push</button></div>
    <div class="gtMsgErr err" hidden role="alert"></div>
    <section class="gtCard"><div class="gtCardHead"><b>Changes</b><small class="mut gtCount"></small></div><div class="gtFiles"></div>
      <div class="gtCommit"><textarea class="msg" rows="2" placeholder="Commit message" aria-label="Commit message" spellcheck="false"></textarea>
        <div class="gtBtns"><button data-a="commit" disabled>Commit all</button><button class="primary" data-a="commitpush" disabled>Commit &amp; push</button></div></div></section>
    <section class="gtCard"><div class="gtCardHead"><b>Recent commits</b></div><div class="gtLog"></div></section>
    <section class="gtCard"><div class="gtCardHead"><b>GitHub</b><span class="gtGhTabs">${GH_KINDS.map(([k, l]) => `<button class="chip${k === "prs" ? " on" : ""}" data-gh="${k}">${l}</button>`).join("")}</span><span class="grow"></span><a class="gtGhOpen mut" href="#" hidden>Open on GitHub ↗</a></div><div class="gtGh"><div class="gtEmpty mut">Loading…</div></div></section>`);
  body.append(p);
  paint(p);
  const git = (...args: string[]) => invoke<CmdOut>("run_cmd", { cwd, program: "git", args });
  const err = q<HTMLElement>(p, ".gtMsgErr"), msg = q<HTMLTextAreaElement>(p, ".msg");
  const say = (t: string) => { err.textContent = t; err.hidden = !t; };
  const open = new Set<string>(), diffs = new Map<string, string>();
  let files: [string, string][] = [], sig = "", repo = true, busy = false;

  const setBusy = (b: boolean) => { busy = b; renderBtns(); };
  const renderBtns = () => {
    const none = !files.length || !repo || busy;
    q<HTMLButtonElement>(p, "[data-a=commit]").disabled = none; q<HTMLButtonElement>(p, "[data-a=commitpush]").disabled = none;
    p.querySelectorAll<HTMLButtonElement>("[data-a=pull],[data-a=push]").forEach((b) => (b.disabled = !repo || busy));
  };
  const renderFiles = () => {
    q(p, ".gtCount").textContent = files.length ? `${files.length} file${files.length > 1 ? "s" : ""}` : "";
    q(p, ".gtFiles").innerHTML = !repo ? '<div class="gtEmpty mut">Not a git repository.</div>'
      : files.map(([k, f]) => `<div class="gtFile${open.has(f) ? " open" : ""}"><button class="gtRow" data-file="${esc(f)}" aria-expanded="${open.has(f)}"><span class="cdSt st-${esc(st(k))}">${esc(st(k))}</span><span class="mono">${esc(f)}</span><i class="cdChev">›</i></button>${open.has(f) ? `<pre class="cdDText">${diffHtml(diffs.get(f) ?? "Loading…")}</pre>` : ""}</div>`).join("")
        || '<div class="gtEmpty"><b>Working tree clean</b><small class="mut">Nothing to commit.</small></div>';
    renderBtns();
  };
  async function loadDiff(f: string) {
    const k = files.find(([, x]) => x === f)?.[0];
    const r = k === "??" ? null : await git("diff", "HEAD", "--", f).catch(() => null);
    diffs.set(f, k === "??" ? "New file, not tracked by git yet." : r?.stdout || (r?.stderr.trim() ?? "") || "No differences.");
    renderFiles();
  }

  async function refresh() {
    const st = await git("status", "--porcelain=v1", "-b", "-uall").catch((e) => ({ code: 1, stdout: "", stderr: String(e) }));
    repo = !st.code;
    if (!repo) {
      q(p, ".branch").textContent = "No repository"; q(p, ".sync").textContent = ""; files = [];
      say(st.stderr.trim()); renderFiles(); return;
    }
    const [head, ...rows] = st.stdout.trimEnd().split("\n");
    q(p, ".branch").textContent = head.replace(/^## /, "").replace(/^No commits yet on /, "").split("...")[0];
    const ab = head.match(/\[(.+)\]/)?.[1] ?? "", ahead = ab.match(/ahead (\d+)/)?.[1], behind = ab.match(/behind (\d+)/)?.[1], gone = /gone/.test(ab);
    q(p, ".sync").innerHTML = `${ahead ? `<span class="gdChip" title="Commits not pushed yet">↑ ${ahead}</span>` : ""}${behind ? `<span class="gdChip pr" title="Commits to pull">↓ ${behind}</span>` : ""}${gone ? '<span class="gdChip" title="Upstream branch is gone">no upstream</span>' : ""}`;
    files = rows.filter(Boolean).map((l) => [l.slice(0, 2).trim(), l.slice(3).replace(/^.* -> /, "").replace(/^"|"$/g, "")]);
    const next = JSON.stringify(files);
    // Rebuilding the list every 5 s would collapse the diff you are reading: only repaint when the status changed.
    if (next !== sig) { sig = next; diffs.clear(); renderFiles(); for (const f of [...open]) files.some(([, x]) => x === f) ? void loadDiff(f) : open.delete(f); }
    const lg = await git("log", "--format=%h%x09%s%x09%cr", "-8").catch(() => null);
    q(p, ".gtLog").innerHTML = lg && !lg.code && lg.stdout.trim() ? lg.stdout.trim().split("\n").map((l) => { const [hs, sub, when] = l.split("\t"); return `<div class="gtCommitRow"><code>${esc(hs)}</code><span>${esc(sub ?? "")}</span><small class="mut">${esc(when ?? "")}</small></div>`; }).join("") : '<div class="gtEmpty mut">No commits yet.</div>';
  }
  /** The branch's pull request through the user's gh. Network: on open and Refresh only, not every 5 s. */
  async function pr() {
    const a = q<HTMLAnchorElement>(p, ".pr");
    const r = await invoke<CmdOut>("run_cmd", { cwd, program: "gh", args: ["pr", "view", "--json", "number,title,state,isDraft,url,statusCheckRollup"] }).catch(() => null);
    let j: any;
    try { j = r && !r.code ? JSON.parse(r.stdout) : null; } catch { j = null; }
    a.hidden = !j;
    if (!j) return;
    const checks: any[] = j.statusCheckRollup ?? [], c = (x: any) => String(x.conclusion || x.state || x.status || "").toUpperCase();
    const ok = checks.filter((x) => /^(SUCCESS|NEUTRAL|SKIPPED)$/.test(c(x))).length, bad = checks.filter((x) => /^(FAILURE|ERROR|CANCELLED|TIMED_OUT|ACTION_REQUIRED)$/.test(c(x))).length;
    const state = j.isDraft ? "draft" : String(j.state).toLowerCase(), tone = bad ? "bad" : checks.length && ok < checks.length ? "wait" : checks.length ? "ok" : "";
    a.className = `pr gtPr ${state} ${tone}`;
    a.innerHTML = `<i class="gtDot"></i>PR #${j.number} · ${esc(state)}${checks.length ? ` · checks ${ok}/${checks.length}` : ""}`;
    a.title = `${j.title}${checks.length ? ` (${bad ? `${bad} failing` : ok < checks.length ? "checks running" : "checks passed"})` : ""}`; a.href = j.url;
  }
  /** Pull requests, issues, branches or commits on GitHub through the user's gh. Network: on open, tab click and Refresh only. */
  let ghKind: GhKind = "prs", repoUrl = "";
  async function gh() {
    const kind = ghKind, box = q<HTMLElement>(p, ".gtGh"), run = (args: string[]) => invoke<CmdOut>("run_cmd", { cwd, program: "gh", args }).catch((e) => ({ code: 1, stdout: "", stderr: String(e) }));
    p.querySelectorAll<HTMLElement>("[data-gh]").forEach((b) => b.classList.toggle("on", b.dataset.gh === kind));
    if (!repoUrl) {
      const r = await run(["repo", "view", "--json", "url", "-q", ".url"]);
      repoUrl = r.code ? "" : r.stdout.trim();
      const o = q<HTMLAnchorElement>(p, ".gtGhOpen"); o.hidden = !repoUrl; o.href = repoUrl;
      if (!repoUrl) { box.innerHTML = `<div class="gtEmpty"><b>No GitHub repository</b><small class="mut">${esc((r.stderr.trim().split("\n")[0] || "This folder has no GitHub remote, or gh is not signed in.").slice(0, 200))}</small></div>`; return; }
    }
    box.innerHTML = '<div class="gtEmpty mut">Loading…</div>';
    const r = await run(ghArgs(kind));
    if (kind !== ghKind) return; // another tab was picked while this one loaded
    const rows = r.code ? [] : ghRows(kind, r.stdout, repoUrl);
    box.innerHTML = r.code ? `<div class="gtEmpty"><b>Could not load from GitHub</b><small class="mut">${esc(r.stderr.trim().slice(0, 300))}</small></div>`
      : rows.map((x) => `<a class="gtGhRow" href="${esc(x.url)}" title="Open on GitHub"><code>${esc(x.id)}</code><span>${esc(x.title)}</span>${x.tag ? `<i class="gdChip gt-${esc(x.tag)}">${esc(x.tag)}</i>` : "<i></i>"}<small class="mut">${esc([x.who, x.at ? new Date(x.at).toLocaleDateString() : ""].filter(Boolean).join(" · "))}</small></a>`).join("")
        || `<div class="gtEmpty mut">No ${esc(GH_KINDS.find(([k]) => k === kind)![1].toLowerCase())} yet.</div>`;
  }
  async function act(args: string[][]) {
    say("Working…"); setBusy(true);
    for (const a of args) {
      const r = await git(...a).catch((e) => ({ code: 1, stdout: "", stderr: String(e) }));
      if (r.code) { say((r.stderr || r.stdout).trim()); setBusy(false); await refresh(); return false; }
    }
    say(""); setBusy(false); await refresh();
    return true;
  }
  const commit = async (push: boolean) => {
    if (!msg.value.trim()) return msg.focus();
    if (await act([["add", "-A"], ["commit", "-m", msg.value.trim()], ...(push ? [["push", "-u", "origin", "HEAD"]] : [])])) { msg.value = ""; if (push) void pr(); }
  };
  p.onclick = (e) => {
    const t = e.target as HTMLElement, a = t.closest<HTMLElement>("[data-a]")?.dataset.a;
    const link = t.closest<HTMLAnchorElement>("a.pr, a.gtGhRow, a.gtGhOpen");
    if (link) { e.preventDefault(); if (/^https:\/\//.test(link.href)) void openInBrowser(link.href).catch((x) => say(String(x))); return; }
    const g = t.closest<HTMLElement>("[data-gh]")?.dataset.gh as GhKind | undefined;
    if (g) { ghKind = g; void gh(); return; }
    const f = t.closest<HTMLElement>("[data-file]")?.dataset.file;
    if (f) { if (open.has(f)) { open.delete(f); renderFiles(); } else { open.add(f); renderFiles(); void loadDiff(f); } return; }
    if (a === "refresh") { void refresh(); void pr(); void gh(); }
    if (a === "pull") void act([["pull", "--ff-only"]]);
    if (a === "push") void act([["push", "-u", "origin", "HEAD"]]).then(pr);
    if (a === "commit") void commit(false);
    if (a === "commitpush") void commit(true);
  };
  msg.onkeydown = (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void commit(false); } };
  void refresh();
  void pr();
  void gh();
  const t = setInterval(() => (p.isConnected ? p.offsetParent && !busy && refresh() : clearInterval(t)), 5000);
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
    type CodexDay = { day: string; input: number; output: number };
    const [cl, ...cx] = await Promise.all([
      settle(invoke<Row[]>("claude_usage", { dirs: dirs(), since: days[0] }), SOURCE_MS, [] as Row[]),
      ...codexHomes().map((home) => settle(invoke<CodexDay[]>("codex_tokens", { home, since: days[0] }), SOURCE_MS, [] as CodexDay[])),
    ]);
    const rows = cl.value as Row[];
    const codex = (cx as { ok: boolean; value: CodexDay[] }[]).flatMap((x) => x.value);
    const missing = [...(cl.ok ? [] : ["Claude Code"]), ...(cx.some((x) => !x.ok) ? ["Codex"] : [])];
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
    q(p, ".totals").textContent = `Claude ${fmt(sum("claude"))} · Codex ${fmt(sum("codex"))}${missing.length ? ` · no data from ${missing.join(", ")} (failed or over ${SOURCE_MS / 1000}s)` : ""}`;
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
