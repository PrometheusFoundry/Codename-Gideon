import { invoke } from "@tauri-apps/api/core";
import { safeToken } from "./guard";
import { ask } from "@tauri-apps/plugin-dialog";
import { type Node, el } from "./types";
import { inventory, type Inventory } from "./agents";
import { reportAfter } from "./mission";
import { overLimit } from "./sessionclock";
import { noReportVerdict, isAsking, loopVerdict, stepSignatures, NUDGE_TEXT } from "./stall";
import { fixGraph, depGate, nextRung } from "./taskstate";
import { fromTeamRun } from "./taskrecord";
import { writeTaskFiles } from "./taskio";
import { projectFolder } from "./patterns";
import { checkPlan } from "./capabilities/checks";
import { appendOutcome } from "./outlog";
import { routingRow } from "./modelpolicy";

// ---------- types ----------
interface CmdOut { code: number; stdout: string; stderr: string }
export interface PlanWorker {
  id: string; title: string; kind: string; agent: string; model: string; subagent?: string | null;
  tools: string[]; mcp: string[]; depends_on: string[]; task: string; why: string; verify?: string; acceptance?: string[];
}
export interface Plan { summary: string; workers: PlanWorker[] }
type WState = "waiting" | "starting" | "working" | "needs-you" | "blocked" | "verifying" | "verified" | "failed" | "merged" | "discarded" | "paused";
interface RunWorker {
  id: string; nodeId?: string; state: WState; attempts: number; escalations: number; retries?: number; model: string;
  branch?: string; path?: string; sessionId?: string; summary?: string; note?: string; diffStat?: string; pending?: string; startedAt?: number; trusted?: boolean; trustedAt?: number; sentAt?: number; sends?: number; acked?: boolean; checkedAt?: number; loopAt?: number; nudged?: boolean; loopAlerted?: boolean;
}
interface Run { id: string; repo: string; base: string; isolated: boolean; workers: Record<string, RunWorker> }
interface OrchData {
  task: string; masterModel: string; parallel: number; permission: string;
  phase: "idle" | "planning" | "planned" | "running" | "review";
  trust?: boolean; // the user agreed that Gideon may answer Claude Code's folder-trust prompt in this project's worktrees
  plan?: Plan; run?: Run; log: { at: number; text: string }[];
  compare?: boolean; // every worker does the same task; you keep the best one
}

/** What the orchestrator needs from the board. */
export interface OrchHost {
  cwd: string;
  engineering?(): boolean;               // engineering layer on: log plan problems
  save(): void;
  spawnWorker(w: { title: string; command: string; cwd: string; sessionId: string; index: number; count: number; role: string; label: string }): Node | undefined;
  resumeWorker(nodeId: string): void;
  removeNode(id: string): void;
  kill(id: string): void;                // end the console but keep the node and its scrollback
  exists(id: string): boolean;
  maxRetries(): number;                  // total fix-and-escalate attempts per worker (Settings → Limits)
  pin?(model: string): string;           // Model routing: a bare alias (opus, sonnet, haiku) to the pinned 5.5 id; missing = unchanged
  ready(id: string): boolean;          // the agent has started and is waiting for input
  read(id: string, lines: number): string[];
  send(id: string, text: string): Promise<boolean>;
  keys(id: string, data: string): void;  // raw keystrokes
  busy(id: string): boolean;             // the agent is working on a prompt
  onTurnDone(cb: (id: string) => void): () => void;
  notify(id: string | undefined, title: string, body: string): void;
  focus(id: string): void;
  edges(): void;
  memoryPack?(task: string): Promise<string>;
  vault?(): string;   // Obsidian vault for the task note ("" = none)
  project?(): string; // the board's name // Phase 2 recall: relevant vault memory for this task, wrapped as data ("" = none)
  showText(title: string, text: string, onSend?: { label: string; send(text: string): void }): void;
  runCli(cli: string, prompt: string): Promise<string>;
  appDir(sub: string): Promise<string>;
}

const isWin = navigator.userAgent.includes("Windows");
const LADDER = ["haiku", "sonnet", "opus"];
const ACTIVE: WState[] = ["starting", "working", "verifying", "needs-you"];
const FINAL: WState[] = ["verified", "failed", "merged", "discarded", "blocked"];
const KIND_CLASS: Record<string, string> = { bugfix: "k-bug", feature: "k-feat", refactor: "k-ref", test: "k-test", docs: "k-docs", research: "k-res", review: "k-rev" };
/** Shell-quote one argument for the console's shell (PowerShell on Windows, sh elsewhere). */
const q = (s: string) => (isWin ? '"' + s.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, "$1$1") + '"' : `'${s.replace(/'/g, `'\\''`)}'`);
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "w";

// ---------- planning ----------
async function installedClis(cwd: string) {
  const names = ["claude", "codex", "gemini"];
  const r = await invoke<CmdOut>("run_cmd", isWin
    ? { cwd, program: "where.exe", args: names, stdin: null }
    : { cwd, program: "sh", args: ["-lc", names.map((n) => `command -v ${n}`).join("; ")], stdin: null }).catch(() => ({ code: 1, stdout: "", stderr: "" }));
  return names.filter((n) => new RegExp(`[\\\\/]${n}(\\.exe|\\.cmd)?\\s*$`, "im").test(r.stdout));
}

function planPrompt(task: string, cwd: string, clis: string[], inv: Inventory, pack = "") {
  const agents = [
    clis.includes("claude") && `- agent "claude" (Claude Code). Models: "haiku" (fast, cheap: docs, small mechanical edits, lookups), "sonnet" (default coding: features, bug fixes, tests), "opus" (hardest work: architecture, tricky debugging, risky refactors).`,
    clis.includes("codex") && `- agent "codex" (OpenAI Codex CLI), model "default".`,
    clis.includes("gemini") && `- agent "gemini" (Gemini CLI, long context), model "default".`,
  ].filter(Boolean).join("\n");
  const subs = inv.subagents.map((a) => `- ${a.name}: ${a.description} (model: ${a.model ?? "inherit"}; tools: ${a.tools?.join(", ") ?? "all"})`).join("\n") || "(none)";
  const mcp = inv.mcp.map((m) => `- ${m.name} (${m.scope})`).join("\n") || "(none)";
  const skills = inv.skills.map((s) => `- ${s.name}: ${s.description.slice(0, 120)}`).join("\n") || "(none)";
  return `You are the orchestrator (master agent) for the software project in the current directory (${cwd}).
Plan how a team of worker agents should carry out the user's task. Inspect the repository as needed (read-only).

User's task:
${task}
${pack ? `\n${pack}\nPass the memory lines that matter to the workers who need them, in their prompts.\n` : ""}
Worker agents you can use:
${agents}

Project subagents (a worker can run as one of these via "subagent"):
${subs}

MCP servers you can grant a worker (by name, in "mcp"):
${mcp}

Skills installed (workers load them automatically when relevant):
${skills}

Rules:
- Use the fewest workers that make sense; prefer parallel workers on independent parts. Each worker gets its own git worktree, so a worker cannot see another's changes unless it lists that worker in "depends_on" (it then starts from their branches).
- Pick the cheapest model that will do each job well, and say why in "why".
- "tools": Claude Code tools the worker may use without asking, kept minimal, e.g. ["Read","Grep","Glob","Edit","Write","Bash(npm test:*)"].
- "acceptance": 2-5 short, checkable acceptance criteria for this worker's change (what someone else can observe to call it done).
- "verify": a real shell command that proves the worker's change works in its worktree (tests, build, lint), based on what this repo actually uses; "" if nothing applies.
- "task": complete, self-contained instructions for that worker.
- "kind": one of bugfix, feature, refactor, test, docs, research, review.
- ids are short slugs like "w1".

Answer with JSON only, no prose:
{"summary": "one paragraph plan", "workers": [{"id": "w1", "title": "short title", "kind": "feature", "agent": "claude", "model": "sonnet", "subagent": null, "tools": ["Read","Edit"], "mcp": [], "depends_on": [], "task": "…", "why": "…", "acceptance": ["…"], "verify": "…"}]}`;
}

function parsePlan(text: string): Plan {
  const json = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
  const p = JSON.parse(json) as Plan;
  if (!Array.isArray(p.workers) || !p.workers.length) throw new Error("The plan has no workers.");
  p.workers = p.workers.map((w, i) => {
    const id = slug(String(w.id || `w${i + 1}`));
    return { id, title: String(w.title || id), kind: String(w.kind || "feature"), agent: String(w.agent || "claude"),
      model: String(w.model || "sonnet"), subagent: w.subagent || null, tools: (w.tools ?? []).map(String), mcp: (w.mcp ?? []).map(String),
      depends_on: (w.depends_on ?? []).map((x) => slug(String(x))), task: String(w.task || w.title), why: String(w.why || ""), verify: String(w.verify ?? ""),
      acceptance: (Array.isArray(w.acceptance) ? w.acceptance : []).map((a) => String(a).replace(/\s+/g, " ").trim().slice(0, 200)).filter(Boolean).slice(0, 6) };
  });
  const dropped = fixGraph(p.workers); // unique ids, no unknown/self deps, cycles broken (a cyclic edge is dropped, so the run cannot hang)
  if (dropped.length) p.summary = `${p.summary ?? ""}\n${dropped.map((e) => `Dependency ${e.replace("->", "→")} dropped (cycle).`).join("\n")}`.trim();
  return p;
}

// ---------- the orchestrator node ----------
export function mountOrchestrator(body: HTMLElement, n: Node, host: OrchHost) {
  const d: OrchData = (n.data ??= { task: "", masterModel: "opus", parallel: 3, permission: "acceptEdits", phase: "idle", log: [] });
  const root = el("div", "orch");
  body.append(root);
  let inv: Inventory | null = null;

  const pin = (m: string) => host.pin?.(m) ?? m;
  const log = (text: string) => { d.log.unshift({ at: Date.now(), text }); d.log.splice(40); host.save(); render(); };
  const git = (args: string[], cwd = d.run?.repo || host.cwd) => invoke<CmdOut>("run_cmd", { cwd, program: "git", args, stdin: null })
    .catch((e) => ({ code: 1, stdout: "", stderr: String(e) }));
  const shell = (cmd: string, cwd: string) => invoke<CmdOut>("run_cmd", isWin
    ? { cwd, program: "powershell.exe", args: ["-NoProfile", "-Command", cmd], stdin: null }
    : { cwd, program: "sh", args: ["-lc", cmd], stdin: null }).catch((e) => ({ code: 1, stdout: "", stderr: String(e) }));
  // Commits Gideon makes itself (leftover work, merges) need a git identity; a fresh machine may have none.
  let ident: string[] | null = null;
  async function identity() {
    if (ident) return ident;
    const e = await git(["config", "user.email"]);
    ident = e.code || !e.stdout.trim() ? ["-c", "user.name=Gideon", "-c", "user.email=gideon@localhost"] : [];
    if (ident.length) log('Git has no user name/email on this machine, so Gideon commits as "Gideon <gideon@localhost>". Set yours with: git config --global user.name "…" and user.email "…".');
    return ident;
  }
  const tail = (r: CmdOut, k = 40) => (r.stdout + "\n" + r.stderr).trim().split("\n").slice(-k).join("\n");
  const worker = (id: string) => d.plan!.workers.find((w) => w.id === id)!;
  const rw = (id: string) => d.run!.workers[id];

  // ----- plan -----
  async function plan() {
    if (!d.task.trim()) return;
    d.phase = "planning";
    render();
    try {
      inv = await inventory(host.cwd);
      const clis = await installedClis(host.cwd);
      if (!clis.includes("claude")) throw new Error("Claude Code (claude) is not on PATH; the orchestrator plans with it.");
      const out = await host.runCli(`claude -p --model ${pin(d.masterModel)} --allowedTools Read Grep Glob`, planPrompt(d.task, host.cwd, clis, inv, host.memoryPack ? await host.memoryPack(d.task).catch(() => "") : ""));
      d.plan = parsePlan(out);
      if (host.engineering?.()) for (const p of checkPlan(out)) log(`Plan check: ${p}`);
      d.phase = "planned";
      log(`Planned ${d.plan.workers.length} worker(s) with ${d.masterModel}.`);
    } catch (e) {
      d.phase = d.plan ? "planned" : "idle";
      log(`Planning failed: ${String(e).slice(0, 400)}`);
    }
  }

  // One task, several contenders (different agents/models), each in its own worktree; you merge the winner.
  async function compare() {
    if (!d.task.trim()) return;
    const clis = await installedClis(host.cwd);
    const who: [string, string][] = [["claude", "sonnet"], ["claude", "opus"]];
    if (clis.includes("codex")) who.push(["codex", "codex"]);
    if (clis.includes("gemini")) who.push(["gemini", "gemini"]);
    d.plan = { summary: `Compare: the same task for ${who.length} contenders, each in its own worktree. Read the diffs, then pick one; the others are discarded.`,
      workers: who.map(([agent, model], i) => ({ id: `c${i + 1}`, title: `${agent === "claude" ? model[0].toUpperCase() + model.slice(1) : agent[0].toUpperCase() + agent.slice(1)} attempt`,
        kind: "feature", agent, model, tools: [], mcp: [], depends_on: [], task: d.task.trim(), why: "contender" })) };
    d.compare = true;
    d.phase = "planned";
    log(`Compare set up with ${who.length} contenders. Edit or remove any, then Run.`);
  }
  async function pick(w: PlanWorker) {
    await merge(w);
    if (rw(w.id).state !== "merged") return;
    for (const o of d.plan!.workers) if (o.id !== w.id && !FINAL.includes(rw(o.id).state)) { rw(o.id).state = "discarded"; await cleanup(rw(o.id), true); }
    for (const o of d.plan!.workers) if (o.id !== w.id && rw(o.id).state === "verified") { rw(o.id).state = "discarded"; await cleanup(rw(o.id), true); }
    log(`Kept ${w.title}; the other attempts were discarded.`);
    render();
  }

  // ----- run -----
  async function start() {
    if (!d.plan) return;
    const top = await git(["rev-parse", "--show-toplevel"], host.cwd);
    const head = await git(["rev-parse", "HEAD"], host.cwd);
    const isolated = !top.code && !head.code;
    const run: Run = { id: Date.now().toString(36), repo: isolated ? top.stdout.trim() : host.cwd, base: head.stdout.trim(), isolated, workers: {} };
    d.plan.workers.forEach((w) => (run.workers[w.id] = { id: w.id, state: "waiting", attempts: 0, escalations: 0, model: w.model }));
    if (isolated && d.trust === undefined) {
      d.trust = await ask(`Each worker runs Claude Code in its own git worktree of ${run.repo}, and Claude Code asks you to trust every new folder.\n\n` +
        "Answer that prompt automatically for this project's worker worktrees?\n(Choose No to answer it yourself in each worker's console.)",
        { title: "Trust worker folders", kind: "info", okLabel: "Trust them", cancelLabel: "I'll answer" });
    }
    d.run = run;
    d.phase = "running";
    if (isolated) {
      // Keep worktrees out of `git status` without touching the repo's .gitignore.
      const ex = (await git(["rev-parse", "--git-path", "info/exclude"], run.repo)).stdout.trim();
      const exPath = /^[a-z]:|^\//i.test(ex) ? ex : `${run.repo}/${ex}`;
      const cur = await invoke<string>("read_text", { path: exPath }).catch(() => "");
      // A linked worktree's exclude file lives in the main repo's .git, which may be outside Gideon's folders: skip it then.
      if (!/^\.paddock\/$/m.test(cur)) await invoke("write_file", { path: exPath, text: cur.replace(/\n?$/, "\n") + ".paddock/\n" }).catch(() => {});
    }
    log(isolated ? `Run ${run.id} started from ${run.base.slice(0, 8)}; each worker gets its own worktree.`
      : "Not a git repository with a commit: workers share the project folder (no isolation, no review diffs).");
    if (inv === null) inv = await inventory(host.cwd);
    schedule();
  }

  function schedule() {
    const run = d.run;
    if (!run || d.phase !== "running") return;
    const active = Object.values(run.workers).filter((w) => ACTIVE.includes(w.state)).length;
    let slots = d.parallel - active;
    for (const w of d.plan!.workers) {
      const r = rw(w.id);
      if (slots <= 0 || r.state !== "waiting") continue;
      const gate = depGate(w.depends_on.map((dep) => rw(dep)?.state));
      if (gate === "blocked") { r.state = "blocked"; r.note = "a dependency did not finish"; continue; }
      if (gate === "wait") continue;
      slots--;
      launch(w).catch((e) => launchFailed(w, e));
    }
    if (Object.values(run.workers).every((w) => FINAL.includes(w.state))) {
      d.phase = "review";
      const ok = Object.values(run.workers).filter((w) => w.state === "verified").length;
      // Phase 3: the run's task record and vault task note (worker labels come from the plan).
      const label = (id: string) => d.plan?.workers.find((p) => p.id === id);
      const rec = fromTeamRun(d.task, { id: `team-${run.id}`, workers: Object.fromEntries(Object.entries(run.workers).map(([k, w]) => [k, { label: label(k)?.title ?? k, role: label(k)?.kind, model: w.model, state: w.state, summary: w.summary ?? w.note }])) }, projectFolder(host.project?.() ?? ""), new Date().toISOString());
      void writeTaskFiles(run.repo, host.vault?.() ?? "", rec);
      log(`All workers finished: ${ok} verified. Review and merge below.`);
      host.notify(undefined, "Orchestrator", `Run finished: ${ok}/${Object.keys(run.workers).length} verified, ready for review.`);
    }
    host.save();
    render();
    host.edges();
  }

  function launchFailed(w: PlanWorker, e: unknown) {
    const r = rw(w.id);
    r.state = "failed"; r.note = String(e).slice(0, 300); log(`${w.id} could not start: ${r.note}`); schedule();
  }

  async function launch(w: PlanWorker, context = "") {
    const run = d.run!, r = rw(w.id);
    r.state = "starting";
    render();
    let cwd = run.repo;
    if (run.isolated) {
      r.branch ??= `gideon/${run.id}/${w.id}`;
      r.path ??= `${run.repo}/.paddock/worktrees/${run.id}-${w.id}`;
      if (!(await invoke<string>("read_text", { path: `${r.path}/.git` }).catch(() => ""))) {
        const add = await git(["worktree", "add", "-b", r.branch, r.path, run.base]);
        if (add.code) throw new Error(tail(add, 6));
        // A dependent worker starts with its dependencies' work merged in.
        for (const dep of w.depends_on) {
          const b = rw(dep)?.branch;
          if (b) {
            const m = await git([...(await identity()), "merge", "--no-edit", b], r.path);
            if (m.code) { await git(["merge", "--abort"], r.path); throw new Error(`could not merge ${dep}'s branch: ${tail(m, 4)}`); }
          }
        }
      }
      cwd = r.path;
    }
    // The worker's contract goes in a system prompt file; the task itself is sent as its first message.
    const dir = await host.appDir(`runs/${run.id}`);
    const promptFile = `${dir}/${w.id}.md`;
    const verify = w.verify || "";
    await invoke("write_file", { path: promptFile, text: [
      `You are worker "${w.id}" (${w.kind}) in a Gideon orchestration run${run.isolated ? `, working in your own git worktree on branch ${r.branch}` : ""}.`,
      "Other workers handle other parts of the job; stay within your task.",
      "When your task is complete:",
      verify ? `1. Make sure this passes in your working directory (install dependencies first if needed): ${verify}` : "1. Check your work as well as you can.",
      run.isolated ? "2. Commit all your changes with a clear message." : "2. Leave your changes in place.",
      "3. End your final message with a line that is exactly @@DONE, then 2-4 sentences summarising what you changed.",
      "If you cannot complete the task without help, end your message with a line that is exactly @@BLOCKED, then the reason.",
      "Never push, merge, or modify other branches.",
    ].join("\n") });
    let mcpFile = "";
    if (w.mcp.length && inv) {
      const servers = Object.fromEntries(inv.mcp.filter((m) => w.mcp.includes(m.name)).map((m) => [m.name, m.def]));
      if (Object.keys(servers).length) {
        mcpFile = `${dir}/${w.id}.mcp.json`;
        await invoke("write_file", { path: mcpFile, text: JSON.stringify({ mcpServers: servers }, null, 2) });
      }
    }
    r.sessionId = crypto.randomUUID();
    if (!safeToken(r.model)) { log(`${w.id}: model "${String(r.model).slice(0, 40)}" is not a plain id; using sonnet.`); r.model = "sonnet"; }
    if (!/^(claude|codex|gemini)$/.test(w.agent)) { log(`${w.id}: unknown agent "${String(w.agent).slice(0, 40)}"; using claude.`); w.agent = "claude"; }
    let cmd = `claude --session-id ${r.sessionId} --model ${pin(r.model)} --permission-mode ${d.permission}`;
    if (w.subagent) cmd += ` --agent ${q(w.subagent)}`;
    if (w.tools.length) cmd += ` --allowedTools ${w.tools.map(q).join(" ")}`;
    if (mcpFile) cmd += ` --mcp-config ${q(mcpFile)} --strict-mcp-config`;
    cmd += ` --append-system-prompt-file ${q(promptFile)}`;
    if (w.agent !== "claude") cmd = w.agent; // other CLIs: plain start, the contract travels in the first message
    const ids = d.plan!.workers.map((x) => x.id);
    if (r.nodeId && host.exists(r.nodeId)) host.removeNode(r.nodeId);
    const node = host.spawnWorker({ title: w.title, command: cmd, cwd, sessionId: r.sessionId, index: ids.indexOf(w.id), count: ids.length,
      role: w.kind, label: `${r.model}${w.subagent ? " · @" + w.subagent : ""} · ${w.tools.length || "default"} tools` });
    if (!node) throw new Error("could not open a console");
    r.nodeId = node.id;
    const upstream = w.depends_on.map((dep) => rw(dep)?.summary && `- ${worker(dep).title}: ${rw(dep).summary}`).filter(Boolean).join("\n");
    r.pending = [
      `# Task: ${w.title}`, w.task,
      w.acceptance?.length && `\nAcceptance criteria (someone else checks each one):\n${w.acceptance.map((a, i) => `AC-${i + 1}: ${a}`).join("\n")}`,
      upstream && `\nWork already done by other workers (merged into your starting point):\n${upstream}`,
      context && `\n${context}`,
      w.agent !== "claude" && `\nWhen done, end your final message with a line that is exactly @@DONE and a short summary (or @@BLOCKED and the reason).`,
    ].filter(Boolean).join("\n");
    r.state = "starting";
    r.startedAt = Date.now();
    log(`${w.id} started: ${w.title} (${r.model}${run.isolated ? ", " + r.branch : ""}).`);
  }

  // Deliver each worker's first message once its agent is up, confirm it arrived, and pick up late reports.
  const tick = setInterval(() => {
    if (!root.isConnected) return clearInterval(tick);
    if (d.phase !== "running" || !d.run) return;
    for (const r of Object.values(d.run.workers)) {
      if (!r.nodeId) continue;
      const id = r.nodeId;
      // The 4-hour wall-clock cap: stop it, keep the node, and do not retry or escalate.
      if (["starting", "working", "needs-you"].includes(r.state) && overLimit(r.startedAt, Date.now())) {
        host.kill(id);
        r.state = "failed";
        r.pending = undefined;
        r.summary = r.note = "Stopped at the 4-hour limit";
        log(`${r.id}: stopped at the 4-hour limit.`);
        host.notify(id, r.id, "Stopped at the 4-hour limit");
        host.save(); render(); schedule();
        continue;
      }
      if (r.pending && ["starting", "needs-you"].includes(r.state)) {
        // Claude Code's first-run question for a new folder; the user opted in per project. Checked before
        // anything else, so a task is never typed into that prompt.
        if (/Yes, I trust this folder/.test(host.read(id, 30).join("\n"))) {
          if (d.trust && !r.trusted) {
            r.trusted = true;
            r.trustedAt = Date.now();
            host.keys(id, "\x1b[B"); // down to "Yes, I trust this folder"
            setTimeout(() => host.keys(id, "\r"), 300);
            log(`${r.id}: accepted Claude Code's trust prompt for its worktree.`);
          }
          continue;
        }
        // After that prompt Claude Code redraws its screen: give it a few seconds before typing.
        const settled = !r.trustedAt || Date.now() - r.trustedAt > 4000;
        if (!settled || !host.ready(id)) {
          if (r.state === "starting" && Date.now() - (r.startedAt ?? Date.now()) > 60000) {
            r.state = "needs-you";
            r.note = "its console is waiting at a prompt (sign-in or folder trust?); answer it and the task is sent automatically";
            host.notify(id, worker(r.id).title, "Worker console needs you before it can start");
            render();
          }
          continue;
        }
        r.state = "working";
        r.note = undefined;
        r.sentAt = Date.now();
        r.sends = (r.sends ?? 0) + 1;
        r.acked = false;
        host.send(id, r.pending);
        render();
        host.edges();
        continue;
      }
      // Delivery check: the agent should start working on the task; if not, send it again (once).
      if (r.state === "working" && !r.acked && r.sentAt) {
        if (host.busy(id)) { r.acked = true; r.pending = undefined; continue; }
        if (Date.now() - r.sentAt > 12000) {
          if ((r.sends ?? 0) < 2) { r.state = "starting"; log(`${r.id}: the task did not arrive; sending it again.`); }
          else { r.acked = true; r.pending = undefined; }
        }
        continue;
      }
      // Loop guard: busy but repeating itself. One nudge per episode (only into an idle, unprompted console), one alert.
      if (r.state === "working" && r.acked && !r.pending && Date.now() - (r.loopAt ?? 0) > 5000) {
        r.loopAt = Date.now();
        const screen = host.read(id, 160);
        const v = loopVerdict(stepSignatures(screen));
        if (v === "ok" || v === "warn") r.nudged = r.loopAlerted = false;
        else if (v === "nudge" && !r.nudged && host.ready(id) && !host.busy(id) && !isAsking(screen.slice(-40).join("\n"))) {
          r.nudged = true;
          log(`${r.id}: repeating the same steps; sent a progress nudge.`);
          host.send(id, NUDGE_TEXT);
        } else if (v === "alert" && !r.loopAlerted) {
          r.loopAlerted = true;
          log(`${r.id}: stuck repeating the same steps.`);
          host.notify(id, worker(r.id).title, "Worker looks stuck repeating the same steps");
        }
      }
      // A report can land after the turn ended (the Stop hook fires before the final message is drawn).
      if (r.state === "needs-you" && !r.pending && Date.now() - (r.checkedAt ?? 0) > 3000) {
        r.checkedAt = Date.now();
        checkReport(r, false);
      }
    }
  }, 1000);

  // Interpret what a worker said when it finished a turn.
  const unsub = host.onTurnDone((nodeId) => {
    if (!root.isConnected) return unsub();
    const r = d.run && Object.values(d.run.workers).find((x) => x.nodeId === nodeId);
    if (!r || !["working", "needs-you"].includes(r.state)) return;
    // The Stop hook fires a moment before the final message is drawn: read after it settles.
    setTimeout(() => checkReport(r, true), 1500);
  });

  /** Reads the worker's screen for its @@DONE / @@BLOCKED report and acts on it. */
  function checkReport(r: RunWorker, turnEnded: boolean, tries = 0) {
    if (!r.nodeId || !["working", "needs-you"].includes(r.state)) return;
    const nodeId = r.nodeId;
    const lines = host.read(nodeId, 160).map((l) => l.replace(/^[\s│┃|⎿●>]+/, "").trimEnd());
    const at = lines.map((l) => l.trim()).findLastIndex((l) => /^@@(DONE|BLOCKED)\b/.test(l));
    if (at < 0) {
      if (turnEnded && r.state === "working") {
        // Stop fires between turns and before the last message is drawn: only a quiet, idle console is really waiting.
        const v = noReportVerdict({ busy: host.busy(nodeId), ready: host.ready(nodeId), tries });
        if (v === "ignore") return;
        if (v === "retry") { setTimeout(() => checkReport(r, true, tries + 1), 1000); return; }
        r.state = "needs-you";
        r.note = "asked something or stopped without a report";
        host.notify(nodeId, worker(r.id).title, "Worker is waiting for you");
        render();
        host.edges();
      }
      return;
    }
    const after = reportAfter(lines, at);
    r.note = undefined;
    if (/^\W*@@BLOCKED/.test(lines[at])) {
      r.state = "blocked";
      r.note = after || "blocked";
      log(`${r.id} is blocked: ${r.note}`);
      host.notify(nodeId, worker(r.id).title, `Blocked: ${r.note}`);
      schedule();
      return;
    }
    r.summary = after;
    verify(worker(r.id));
  }

  async function verify(w: PlanWorker) {
    const run = d.run!, r = rw(w.id);
    r.state = "verifying";
    render();
    const cwd = r.path || run.repo;
    if (run.isolated) {
      const st = await git(["status", "--porcelain"], cwd);
      if (st.stdout.trim()) {
        await git(["add", "-A"], cwd);
        await git([...(await identity()), "commit", "-m", `${w.title} (gideon ${w.id})`], cwd);
      }
    }
    if (w.verify) {
      const res = await shell(w.verify, cwd);
      if (res.code) return fail(w, `\`${w.verify}\` exited with ${res.code}:\n${tail(res)}`);
    }
    if (run.isolated) r.diffStat = (await git(["diff", "--stat", `${run.base}...HEAD`], cwd)).stdout.trim().split("\n").pop() || "no changes";
    r.state = "verified";
    r.note = undefined;
    log(`${w.id} verified${w.verify ? ` (${w.verify})` : ""}: ${r.diffStat ?? ""}`);
    schedule();
  }

  async function fail(w: PlanWorker, why: string) {
    const r = rw(w.id);
    r.attempts++;
    const over = (r.retries = (r.retries ?? 0) + 1) > host.maxRetries();
    if (!over && r.attempts < 2 && r.nodeId && host.exists(r.nodeId)) {
      r.state = "working";
      log(`${w.id} failed verification (attempt ${r.attempts}); sent the errors back.`);
      await host.send(r.nodeId, `Verification failed:\n${why}\n\nPlease fix it, then finish again with the @@DONE line.`);
      render();
      return;
    }
    const next = nextRung(LADDER, r.model); // unknown model: no escalation (never a downgrade)
    if (!over && next && r.escalations < 1) {
      r.escalations++;
      r.attempts = 0;
      const from = r.model;
      r.model = next;
      log(`${w.id}: escalating from ${from} to ${next} after repeated failures.`);
      appendOutcome(host.cwd, routingRow({ initial: pin(from), model: pin(next), step: "step-up", escalated: true, reason: `Failed verification ${r.retries ?? 0} time(s) with the errors sent back; stepped up from ${from} to ${next}. Never to 5.6 from here.`, surface: false }, { task: `team-${d.run?.id ?? "run"}`, agent: w.id, retries: r.retries ?? 0, outcome: "pending" }));
      try { await launch(w, `A previous attempt by ${from} did not pass verification:\n${why}\nYour worktree already contains that attempt; continue from it.`); }
      catch (e) { launchFailed(w, e); }
      render();
      return;
    }
    r.state = "failed";
    r.note = why.split("\n")[0];
    log(`${w.id} failed after ${r.escalations} escalation(s). It needs you.`);
    host.notify(r.nodeId, w.title, "Failed verification; needs you");
    schedule();
  }

  // ----- review gate (nothing merges without a click) -----
  async function merge(w: PlanWorker) {
    const r = rw(w.id), run = d.run!;
    if (!run.isolated || !r.branch) return;
    const m = await git([...(await identity()), "merge", "--no-ff", "--no-edit", r.branch], run.repo);
    if (m.code) {
      await git(["merge", "--abort"], run.repo);
      log(`Merging ${w.id} failed (left your branch unchanged): ${tail(m, 3)}`);
      return;
    }
    r.state = "merged";
    log(`Merged ${w.id} (${r.branch}) into your current branch.`);
    await cleanup(r, false);
    render();
  }
  async function cleanup(r: RunWorker, deleteBranch: boolean) {
    if (r.path) await git(["worktree", "remove", "--force", r.path]);
    if (deleteBranch && r.branch) await git(["branch", "-D", r.branch]);
    if (r.nodeId && host.exists(r.nodeId)) host.removeNode(r.nodeId);
    r.path = undefined;
    host.save();
    host.edges();
  }
  async function discard(w: PlanWorker) {
    const r = rw(w.id);
    if (!(await ask(`Discard ${w.title}? Its worktree, branch and console are removed.`, { kind: "warning" }))) return;
    r.state = "discarded";
    await cleanup(r, true);
    log(`Discarded ${w.id}.`);
    schedule();
  }
  async function reassign(w: PlanWorker, model: string) {
    const r = rw(w.id);
    r.model = LADDER.includes(model) ? model : LADDER.includes(r.model) ? r.model : "opus"; // never launch with an empty model
    r.attempts = 0;
    r.state = "waiting";
    log(`${w.id} reassigned to ${model}.`);
    d.phase = "running";
    try { await launch(w, r.note ? `A previous attempt stopped with: ${r.note}\nYour working directory already contains that attempt; continue from it.` : ""); }
    catch (e) { launchFailed(w, e); }
    render();
  }

  // ----- view -----
  function render() {
    const phase = d.phase;
    const head = el("div", "orchHead");
    const task = el("textarea", "orchTask");
    task.placeholder = "Describe the task for this project: what should be built, fixed or changed…";
    task.value = d.task;
    task.rows = 3;
    task.disabled = phase === "running" || phase === "planning";
    task.oninput = () => { d.task = task.value; host.save(); planBtn.disabled = compareBtn.disabled = !d.task.trim(); };
    const opts = el("div", "row");
    const sel = (name: string, values: [string, string][], cur: string, set: (v: string) => void) => {
      const s = el("select");
      s.title = name;
      s.append(...values.map(([v, t]) => Object.assign(el("option", "", t), { value: v })));
      s.value = cur;
      s.onchange = () => { set(s.value); host.save(); };
      return s;
    };
    opts.append(
      el("small", "hint", "Orchestrator"), sel("Model that plans and supervises", [["opus", "Opus"], ["sonnet", "Sonnet"]], d.masterModel, (v) => (d.masterModel = v)),
      el("small", "hint", "Parallel"), sel("Workers at once", ["1", "2", "3", "4", "6"].map((x) => [x, x]), String(d.parallel), (v) => (d.parallel = +v)),
      el("small", "hint", "Edits"), sel("Worker permission mode", [["acceptEdits", "auto-accept edits"], ["default", "ask for each"], ["auto", "auto"]], d.permission, (v) => (d.permission = v)),
      el("span", "grow"),
    );
    const btn = (label: string, cls: string, on: () => void, disabled = false) => {
      const b = el("button", cls, label);
      b.disabled = disabled;
      b.onclick = on;
      return b;
    };
    const planBtn = btn(phase === "planning" ? "Planning…" : d.plan ? "Re-plan" : "Plan", d.plan ? "" : "primary", () => { d.compare = false; plan(); }, phase === "planning" || phase === "running" || !d.task.trim());
    const compareBtn = btn("Compare", "", () => compare().then(render), phase === "planning" || phase === "running" || !d.task.trim());
    opts.append(planBtn, compareBtn, btn("Run", "primary", start, phase !== "planned"));
    head.append(task, opts);

    const parts: HTMLElement[] = [head];
    if (d.plan) {
      const s = el("p", "orchSummary", d.plan.summary);
      parts.push(s);
      const grid = el("div", "orchWorkers");
      for (const w of d.plan.workers) grid.append(card(w));
      parts.push(grid);
    }
    if (d.phase === "review" && d.run?.isolated) {
      const verified = d.plan!.workers.filter((w) => rw(w.id)?.state === "verified");
      const row = el("div", "row");
      row.append(el("b", "grow", `Review: ${verified.length} verified change(s) waiting`),
        btn("Merge all verified", "primary", async () => { for (const w of verified) await merge(w); }, !verified.length),
        btn("New task", "", () => { d.phase = "idle"; d.plan = undefined; d.run = undefined; d.task = ""; host.save(); render(); host.edges(); }));
      parts.push(row);
    }
    if (phase === "running" || phase === "review") {
      const stopRow = el("div", "row");
      const paused = d.run && Object.values(d.run.workers).some((r) => r.state === "paused");
      stopRow.append(el("span", "grow"),
        ...(paused ? [btn("Resume run", "primary", () => {
          for (const r of Object.values(d.run!.workers)) if (r.state === "paused" && r.nodeId) { host.resumeWorker(r.nodeId); if (r.pending && !r.sentAt) { r.state = "starting"; r.startedAt = Date.now(); } else r.state = "working"; } // an undelivered task is sent by the tick
          d.phase = "running"; host.save(); render();
        })] : []),
        btn("Stop run", "", async () => {
          if (!(await ask("Stop this run? Workers' consoles stay open; their branches are kept.", { kind: "warning" }))) return;
          for (const r of Object.values(d.run!.workers)) if (!FINAL.includes(r.state)) { r.state = "failed"; r.note = "stopped"; }
          log("Run stopped by you.");
          schedule();
        }, phase !== "running"));
      parts.push(stopRow);
    }
    if (d.log.length) {
      const lg = el("div", "orchLog");
      d.log.slice(0, 8).forEach((l) => lg.append(el("div", "", `${new Date(l.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}  ${l.text}`)));
      parts.push(lg);
    }
    root.replaceChildren(...parts);
  }

  function card(w: PlanWorker) {
    const r = d.run?.workers[w.id];
    const c = el("div", `wcard ${KIND_CLASS[w.kind] ?? ""} ${r?.state ?? "planned"}`);
    const editable = d.phase === "planned";
    const top = el("div", "wtop");
    top.append(el("span", "wkind", w.kind), el("b", "grow", w.title), el("span", "wstate", r ? r.state.replace("-", " ") : "planned"));
    c.append(top);
    const who = el("div", "wwho");
    if (editable) {
      const m = el("select");
      ["haiku", "sonnet", "opus"].forEach((x) => m.append(Object.assign(el("option", "", x), { value: x })));
      m.value = w.model;
      m.onchange = () => { w.model = m.value; host.save(); };
      who.append(el("span", "", `${w.agent} ·`), m);
    } else who.append(el("span", "", `${w.agent} · ${r?.model ?? w.model}`));
    if (w.subagent) who.append(el("span", "wsub", `@${w.subagent}`));
    who.title = w.why;
    who.append(el("small", "hint", w.why));
    c.append(who);
    const chips = el("div", "wchips");
    w.tools.forEach((t) => chips.append(el("span", "wtool", t)));
    w.mcp.forEach((t) => chips.append(el("span", "wtool mcp", `mcp:${t}`)));
    if (w.depends_on.length) chips.append(el("span", "wdep", `after ${w.depends_on.join(", ")}`));
    if (w.verify) chips.append(el("span", "wverify", `✓ ${w.verify}`));
    c.append(chips);
    const det = el("details");
    det.append(el("summary", "", "Task"));
    if (editable) {
      const ta = el("textarea");
      ta.rows = 4;
      ta.value = w.task;
      ta.oninput = () => { w.task = ta.value; host.save(); };
      det.append(ta);
    } else det.append(el("p", "", w.task));
    c.append(det);
    if (r?.summary) c.append(el("p", "wsummary", r.summary));
    if (r?.note) c.append(el("p", "wnote", r.note));
    if (r?.diffStat) c.append(el("p", "wdiff", r.diffStat));
    const acts = el("div", "row wacts");
    const b = (label: string, on: () => void, cls = "") => { const x = el("button", cls, label); x.onclick = on; acts.append(x); };
    if (r?.nodeId && host.exists(r.nodeId)) b("Console", () => host.focus(r.nodeId!));
    if (r?.state === "verified" && d.run?.isolated && r.branch) {
      b("Diff", async () => host.showText(`${w.title} · ${r.branch}`, (await git(["diff", `${d.run!.base}...${r.branch}`])).stdout || "(no changes)",
        r.nodeId && host.exists(r.nodeId) ? { label: w.title, send: (text) => { r.pending = text; r.state = "needs-you"; d.phase = "running"; host.save(); render(); } } : undefined));
      if (d.compare) b("Keep this one", () => pick(w), "primary"); else b("Merge", () => merge(w), "primary");
    }
    if (r && ["blocked", "failed", "needs-you"].includes(r.state)) {
      const m = el("select");
      ["haiku", "sonnet", "opus"].forEach((x) => m.append(Object.assign(el("option", "", x), { value: x })));
      m.value = nextRung(LADDER, r.model) ?? (LADDER.includes(r.model) ? r.model : "opus");
      acts.append(m);
      b("Reassign", () => reassign(w, m.value));
    }
    if (r && ["verified", "failed", "blocked"].includes(r.state) && d.run?.isolated) b("Discard", () => discard(w));
    if (acts.childElementCount) c.append(acts);
    return c;
  }

  // After a restart the worker consoles are stopped: mark unfinished workers paused so the run can resume.
  if (d.run && d.phase === "running") {
    for (const r of Object.values(d.run.workers)) if (ACTIVE.includes(r.state)) r.state = "paused";
  }
  render();
  setTimeout(() => host.edges(), 50);
}
