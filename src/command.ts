import { invoke } from "@tauri-apps/api/core";
import { esc, uid, type AgileCard, type ChatMsg, type Ctx, type Node, type Saved, type Settings } from "./types";
import { md, mountVault } from "./studios";
import { PORT as LF_PORT, startProgress, pollEveryMs, flowUrl, isUp as lfIsUp, projectUrl, start as lfStart, stop as lfStop, dataDir as lfDataDir, freeGb, NEEDS_GB, syncProject, type Run } from "./langflow";
import { ask, message } from "@tauri-apps/plugin-dialog";
import { COLS, EXEC_LABEL, agentSummary, deriveBoard, elapsed as execElapsed, metrics, moveCard, parseOutcomes, parseWork, fmtAge, shortModel, toolSummary, type Card, type Col, type ExecState, type Input, type OutcomeIn, type WorkIn } from "./agile";
import { ROSTER, DEFAULT_ORCHESTRATOR, type MissionControl } from "./mission";
import { handleTyped, mountBox } from "./composerwire";
import type { Composer } from "./composer";
import type { Seg } from "./mentions";
import { openInBrowser } from "./nodes";
import { nvidiaReady, ollamaHas } from "./router";
import { CODE_EXT, buildGraph, vaultNoteFor, type NFile, type NGraph } from "./neural";
import { mountNeural, type NeuralView } from "./neuralview";
import { crewRecord, qualityStats, qualityTrend, type Quality, type Trend } from "./agentstats";
import { scoreboardHtml } from "./scoreboard";
import { routingStats, routingStatsHtml } from "./modelpolicy";
import { workflowStore, workflowIo } from "./workflowio";
import { startWorkflow, drive, recoverRuns, stepPrompt, stepVerdict, verifyStep, makeGuard } from "./workflowexec";
import { appendRun } from "./runlogio";
import { ready as wfReady } from "./workflow";
import { inventory } from "./agents";
import { runCli, runShell } from "./studios";
import { describeRun, type RunFile, checkSkills } from "./workflowstore";
import { approve as wfApprove } from "./workflow";
import { appendOutcome } from "./outlog";
import { NODE_W, NODE_H, crewView, deriveFlow, deriveHives, toLangflow, type Hive } from "./hive";
import { mountMatrix, portrait, type MatrixView } from "./matrix";
import { PERSONA, PERSONAS, personaModel } from "./personas";
import { sprite, orbHtml, gideonOrb } from "./sprites";
import { voiceState } from "./voicestate";
import { mountCode, pickSession } from "./codesession";
import { mountGit } from "./panels";
import { mountFileEdit } from "./fileedit";
import { budgetLevel, startOfLocalDay } from "./budget";
import { MODELS } from "./models";
import { memoryAll, openProposals } from "./memoryio";
import { memoryUserAction, userApproveProposal, userRejectProposal, migratePatterns } from "./memoryadmin";
import type { LProposal } from "./learning";
import type { Memory } from "./memory";
import { proposalView, actionsFor, bestSource, conflictGroups, filterNotes, projects as memProjects, scopeLabel, type MemAction } from "./memorytab.ts";
import { assuranceRow, assuranceHtml, sortRows, type AssuranceRow } from "./assurance";
import type { GeaRecord } from "./geaevidence";
import { NAV as NAV_ITEMS, SETTINGS as NAV_SETTINGS, digitFor, dockWidth, type NavId } from "./nav";
import { buildProcs, filterProcs, runningCount, type Proc } from "./procs";
import { COST_LABEL, HISTORY_DAYS, PERIODS, addTotals, dayBounds, liveLimits, rollup, sessionBlocks, type Bucket, type Period, type Totals, type UsageHistory, type UsageSummary } from "./usage";

// GIDEON command center: the landing view. It only reads app state through the context main.ts hands in;
// every value shown comes from that state, and anything not known is said plainly ("Not checked", "Unknown", ...).

export interface CommandCtx {
  state(): Saved;
  settings(): Settings;
  live(): Map<string, { status: string; last: number; running: boolean; since: number; started?: number }>;
  events(): { at: number; text: string; node?: string; kind: "info" | "warn" | "error" }[];
  notifs(): { id: string; node?: string; title: string; body: string; at: number; read: boolean }[];
  agentName(id?: string): string;
  detectAgents(): Promise<Set<string>>;
  submit(text: string): Promise<string>;
  chat(text: string, history: { from: string; text: string }[]): Promise<{ text: string; model: string; note: string }>;
  archive(cwd: string): Promise<boolean>;
  restore(cwd: string): void;
  remove(cwd: string): Promise<boolean>;
  rename(cwd: string, name: string): void;
  move(cwd: string): Promise<string | null>;
  listRemoved(): Promise<string[]>;
  restoreRemoved(file: string): Promise<number>;
  newProject(): void;
  openFolder(): void;
  newWorkspace(cwd: string): void;
  closeWorkspace(id: string): void;
  openBoard(id: string): void;
  status(): string;
  toggleVoice(): void;
  showText(title: string, text: string): void;
  openSettings(): void;
  goBoards(): void;
  switchBoard(id: string): void;
  goTo(nodeId: string): void;
  mission(cwd: string): MissionControl | undefined;
  missionBoard(cwd: string): string | undefined;
  /** Titles of the open consoles: a line that starts "@Title" goes to that console, so the composer's menu stays out of its way. */
  consoleTitles(): string[];
  moveToClaude(nodeId: string): Promise<void>;
  kill(nodeId: string): void;
  save(): void;
}
export interface CommandApi { show(page?: Page): void; nav(id: string): void; hide(): void; visible(): boolean; openProject(cwd: string): void; openCode(cwd: string, sessionId: string): void; heard(you: string, reply: string): void; report(cwd: string, text: string): void; runMigration(): Promise<void>;
  /** GIDEON dock (new layout): open, close or toggle it; send text to the global chat; live processes; stop one after asking. */
  dock(open?: boolean): void; ask(text: string): void; procs(): Proc[]; stop(id: string): Promise<void> }
export type Page = "overview" | "agile" | "tasks" | "agents" | "models" | "workflows" | "knowledge" | "activity" | "assurance" | "usage" | "processes" | "project";
type PTab = "overview" | "chat" | "code" | "git" | "threads" | "tasks" | "files" | "instructions" | "memory" | "vault" | "workflows" | "settings";
const PTABS: [PTab | "board", string][] = [["overview", "Overview"], ["chat", "Chat"], ["code", "Code"], ["git", "Git"], ["board", "Board"], ["threads", "Threads"], ["tasks", "Tasks"], ["files", "Files"], ["instructions", "Instructions"], ["memory", "Memory"], ["vault", "Vault"], ["workflows", "Workflows"], ["settings", "Settings"]];

const HOUR = 3600000, SESSION = 4 * HOUR, LOW = 3 * HOUR, HANDOFF = 3.75 * HOUR;
const I: Record<string, string> = {
  overview: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>', tasks: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h4"/>',
  agents: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6"/><path d="M16 4.5a3.5 3.5 0 010 7M18 14.5c2.3.7 3.5 2.6 3.5 5.5"/>',
  models: '<path d="M12 2l9 5v10l-9 5-9-5V7z"/><path d="M12 12l9-5M12 12L3 7M12 12v10"/>',
  workflows: '<circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="5.5" r="2.5"/><circle cx="18" cy="18.5" r="2.5"/><path d="M8.3 11l7.4-4M8.3 13l7.4 4"/>',
  knowledge: '<path d="M3 5.5C5.5 4 8.5 4 12 6c3.5-2 6.5-2 9-.5V19c-2.5-1.5-5.5-1.5-9 .5-3.5-2-6.5-2-9-.5z"/><path d="M12 6v13.5"/>',
  agile: '<rect x="3" y="4" width="5" height="16" rx="1"/><rect x="9.5" y="4" width="5" height="10" rx="1"/><rect x="16" y="4" width="5" height="13" rx="1"/>',
  usage: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>', assurance: '<path d="M12 3l8 3v6c0 4.5-3.2 7.8-8 9-4.8-1.2-8-4.5-8-9V6z"/><path d="M9 12l2 2 4-4"/>', processes: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M7 14h3l1.5-3 2 6 1.5-3H17"/>',
  activity: '<path d="M6 3h9l4 4v14H6z"/><path d="M9 12h7M9 16h7M9 8h3"/>', settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9L17 7M7 17l-2.1 2.1"/>',
  boards: '<rect x="3" y="3" width="7.5" height="7.5" rx="1.5"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="1.5"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="1.5"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.5"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0014 0M12 18v3"/>', at: '<circle cx="12" cy="12" r="3.5"/><path d="M15.5 8.5v5a2.5 2.5 0 005 0V12a8.5 8.5 0 10-3.4 6.8"/>',
  doc: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5"/>', play: '<path d="M7 4l13 8-13 8z" fill="currentColor"/>',
  alert: '<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18v.01"/>', clock: '<circle cx="12" cy="13" r="8"/><path d="M12 8.5V13l3 2M9.5 2h5"/>',
  heart: '<path d="M12 20s-8-4.7-8-10.5A4.5 4.5 0 0112 7a4.5 4.5 0 018 2.5C20 15.3 12 20 12 20z"/>', ext: '<path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/>',
  hex: '<path d="M12 2l8.5 5v10L12 22l-8.5-5V7z"/><circle cx="12" cy="12" r="2"/>', pulse: '<path d="M3 12h4l3-8 4 16 3-8h4"/>', check: '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l3 3 5-6"/>',
  fail: '<circle cx="12" cy="12" r="9"/><path d="M9 9l6 6M15 9l-6 6"/>', ban: '<circle cx="12" cy="12" r="9"/><path d="M5.6 5.6l12.8 12.8"/>', hand: '<path d="M12 4v8M8 7v6M16 7v6M5 11v3a7 7 0 0014 0v-3"/>',
  exit: '<path d="M9 4H5v16h4M16 8l4 4-4 4M20 12H9"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>', folder: '<path d="M3 6h6l2 2h10v11H3z"/>', info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8v.01"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>', chev: '<path d="M9 6l6 6-6 6"/>',
};
const svg = (n: string, s = 16) => `<svg class="gi" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[n] ?? ""}</svg>`;
// Old layout's own nav order (Boards and Settings at the foot); labels come from the shared list in nav.ts.
const label = (id: NavId) => [...NAV_ITEMS, NAV_SETTINGS].find((n) => n.id === id)!.label;
const NAV: [Page | "settings" | "boards", string][] = (["overview", "agile", "tasks", "agents", "models", "usage", "workflows", "knowledge", "activity", "assurance", "settings", "boards"] as NavId[]).map((id) => [id as Page | "settings" | "boards", label(id)]);

const navBtn = ([id, label]: [Page | "settings" | "boards", string], page: Page) => `<button data-nav="${id}" class="${id === page ? "on" : ""}"${id === page ? ' aria-current="page"' : ""}>${svg(id)}<span>${label}</span><i class="gdBadge" data-badge="${id}" hidden></i></button>`;
const pad = (n: number) => String(n).padStart(2, "0");
const hms = (ms: number) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${pad(Math.floor(s / 3600))}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`; };
const hm = (t: number) => { const d = new Date(t); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
function ago(t: number) {
  if (!t) return "Unknown";
  const s = Math.max(0, (Date.now() - t) / 1000);
  return s < 60 ? "just now" : s < 3600 ? `${Math.floor(s / 60)}m ago` : s < 86400 ? `${Math.floor(s / 3600)}h ago` : `${Math.floor(s / 86400)}d ago`;
}
const cache = new WeakMap<Element, string>();
/** Replace an element's HTML only when it changed, so a refresh never disturbs hover, focus or clicks. */
function patch(e: Element, html: string) { if (cache.get(e) !== html) { cache.set(e, html); e.innerHTML = html; } }

interface Task { id: string; project: string; title: string; sub: string; status: "Running" | "Waiting for approval" | "Completed" | "Stopped" | "Idle"; agent: string; at: number }
const pill = (s: Task["status"]) => `<span class="gdPill ${{ Running: "run", "Waiting for approval": "wait", Completed: "ok", Stopped: "bad", Idle: "dim" }[s]}">${s}</span>`;

export function mountCommand(ctx: CommandCtx): CommandApi {
  const root = document.getElementById("gideon")!;
  let codeSplit = "" /* second project shown beside the Code tab (split view) */, pOpen = "" /* file open in the Files tab's editor */, projCwd = "", projTab: PTab = "overview", projBranch = "", pFiles: string[] | null = null, pFilesFor = "", pFilter = "", showArchived = false, removedList: string[] = [], instr = { cwd: "", text: "", dirty: false, note: "" };
  let lf: "unknown" | "down" | "starting" | "up" | "failed" = "unknown", lfErr = "", lfStartedAt = 0, lfPolled = 0, lfBusy = false, lfTried = false, home = "";
  const thinking = new Set<string>(), mdHtml = new WeakMap<ChatMsg, string>();
  let wPolled = 0, wBusy = false;
  let mem: { notes: Memory[]; unreadable: number } | undefined, memVault = "", memMsg = "", memBad = false, memBusy = false, memProj = "all", memStatus = "all", memQ = "";
  let props: LProposal[] = [], propEdit = "";
  let page: Page = "overview", draft = "", nvKey: boolean | undefined, olOk: boolean | undefined, claudeFound: boolean | undefined, notes: string[] | "none" | undefined, notesFor = "", timer = 0, polled = 0, lastR = 0;
  // Usage (wave 4): rows come from the Rust scan of Claude transcripts plus llm-usage.jsonl; everything is derived in usage.ts.
  let uS: UsageSummary | undefined, uAt = 0, uTryAt = 0, uBusy = false, uTried = false; // uAt is set only together with uS
  const dismissed = new Set<string>();
  let procF: "running" | "all" = "running", tFilter = "all", tQuery = "", aFilter = "all", outcomes: OutcomeIn[] = [], work: WorkIn[] = [], view: "kanban" | "table" = "kanban", inspId: string | null = null, fModel = "", fState = "", fProj = "", fAgent = "", formFor: string | null = null /* "new" or a card id */, dragging = false, hiveProj = "";
  // Knowledge: one neural graph per project (a project = a board folder). Built on demand, kept until Rescan.
  let neural: NeuralView | null = null, nStatus = "", matrix: MatrixView | null = null;
  const nGraphs = new Map<string, { g: NGraph; abs: string[]; at: number }>(), nLoading = new Set<string>();
  const cardsStore = () => (ctx.state().agile ??= { cards: [] }).cards;
  const movesStore = () => ((ctx.state().agile ??= { cards: [] }).moved ??= {});
  const projLabel = (cwd: string) => ctx.state().projectNames?.[cwd] ?? (cwd.split(/[\\/]/).filter(Boolean).pop() || cwd);
  const boardLabel = (id: string) => { const b = ctx.state().boards.find((x) => x.id === id); return b ? projLabel(b.cwd) : ""; };
  function snapshot(): Input {
    const live = ctx.live(), st = ctx.state(), nodes: Input["nodes"] = [], pipelines: Input["pipelines"] = [];
    for (const b of st.boards) for (const n of b.nodes) {
      const project = projLabel(b.cwd), L = live.get(n.id);
      if (n.kind === "mission" && n.data?.current) {
        const c = n.data.current, s = c.status as string;
        nodes.push({ id: n.id, kind: "mission", url: urlOf(c.masterId), title: String(c.task || c.summary || n.title).slice(0, 120), project, agent: "GIDEON", model: String(c.model ?? ""), at: Math.max(c.endedAt ?? 0, c.sentAt ?? 0, c.startedAt ?? 0),
          queued: s === "starting" || !!c.pending, startedAt: c.startedAt, endedAt: c.endedAt, subs: (c.subs ?? []).map((x: any) => ({ type: String(x.type ?? "agent"), model: String(x.model ?? ""), description: String(x.description ?? ""), status: x.status === "done" ? "done" : "running", startedAt: x.startedAt ?? 0, endedAt: x.endedAt, tools: x.tools ?? {}, result: x.result, tokens: x.tokens })),
          status: s === "needs-you" ? "needs" : s === "starting" || s === "running" ? "working" : s === "stopped" ? "exited" : "idle" });
      } else if (n.kind === "subagent" && n.data) {
        const s = n.data;
        nodes.push({ id: n.id, kind: "worker", title: String(s.description || "(no brief)").slice(0, 120), project, agent: String(s.type ?? "agent"), model: String(s.model ?? ""), at: s.endedAt ?? s.startedAt ?? 0, status: s.status === "done" ? "idle" : "working", workerState: s.status === "done" ? "done" : undefined,
          startedAt: s.startedAt, endedAt: s.endedAt, tools: s.tools ?? {}, result: s.result, tokens: s.tokens, description: s.description });
      } else if (n.kind === "pipeline" && n.data?.run) {
        const r = n.data.run, last = Array.isArray(r.log) && r.log.length ? r.log[r.log.length - 1].at : r.sentAt ?? 0;
        const lastRound = Array.isArray(r.rounds) && r.rounds.length ? r.rounds[r.rounds.length - 1] : {}, verdicts: Record<string, string> = {};
        for (const [k, v] of Object.entries(lastRound as Record<string, any>)) if (v?.verdict) verdicts[k] = String(v.verdict);
        pipelines.push({ id: n.id, url: urlOf(r.builderId), title: String(n.data.request || n.title).slice(0, 120), project, stage: String(r.stage), at: last, model: n.data.models?.builder, models: n.data.models, log: Array.isArray(r.log) ? r.log : [],
          verdicts, approver: r.approver?.verdict, startedAt: Array.isArray(r.log) && r.log.length ? r.log[0].at : undefined });
      } else if (n.kind === "console" && L && (L.running || L.status === "exited")) {
        const w = n.data?.worker, status = L.status === "working" ? "working" : L.status === "needs" ? "needs" : L.status === "exited" ? "exited" : "idle";
        nodes.push({ id: n.id, kind: w ? "worker" : "console", url: n.threadUrl, title: n.title, project, agent: ctx.agentName(n.agent), model: "", status, workerState: w?.state, stoppable: L.running,
          at: L.last > 0 ? Date.now() - (performance.now() - L.last) : 0 });
      }
    }
    const backlog = cardsStore().map((k) => ({ ...k, project: boardLabel(k.project) }));
    return { now: Date.now(), sessionStart: ui().sessionStart, backlog, nodes, pipelines, outcomes, work, moved: movesStore() };
  }
  const agileCols = () => deriveBoard(snapshot());
  const passes = (c: Card) => (!fProj || c.project === fProj) && (!fAgent || c.agent === fAgent) && (!fModel || (c.exec?.models ?? [c.model]).some((m) => shortModel(m) === fModel)) && (!fState || c.exec?.state === fState);
  let wfRuns: { cwd: string; f: RunFile }[] = [], wfBad = 0, wfSpecs: { cwd: string; name: string }[] = [], wfGuard = makeGuard(), wfResumed = new Set<string>(); // one drive per project at a time; resumeAll once per project, before anything drives
  const wfBusy = new Set<string>(); // approvals in flight, so a double click is one approval and one audit row
  const ARCHIVE_BELOW = 50; // rows; a live log shorter than this was probably just rotated
  async function loadOutcomes() {
    const rows: OutcomeIn[] = [], seen = new Set<string>();
    for (const b of ctx.state().boards) {
      if (seen.has(b.cwd)) continue;
      seen.add(b.cwd);
      const dir = `${b.cwd}/.paddock`, txt = (await invoke<string>("read_text", { path: `${dir}/gideon-outcomes.jsonl` }).catch(() => "")) ?? "";
      const live = parseOutcomes(txt, projLabel(b.cwd));
      if (live.length < ARCHIVE_BELOW) { // the log just rotated: the scoreboard would lose its history, so add the newest archive (names sort by timestamp)
        const arch = (await invoke<{ name: string; path: string }[]>("list_dir", { path: dir }).catch(() => [])).filter((f) => /^gideon-outcomes-.+\.jsonl$/.test(f.name)).sort((a, b) => a.name.localeCompare(b.name)).pop();
        if (arch) rows.push(...parseOutcomes((await invoke<string>("read_text", { path: arch.path }).catch(() => "")) ?? "", projLabel(b.cwd)));
      }
      rows.push(...live);
    }
    outcomes = rows;
    const runs: { cwd: string; f: RunFile }[] = [], specs: { cwd: string; name: string }[] = []; let bad = 0; // built locally and assigned once, so overlapping loads cannot duplicate rows
    for (const cwd of seen) { if (!wfResumed.has(cwd) && !wfGuard.isDriving(cwd)) { wfResumed.add(cwd); await recoverAndResume(cwd); } const l = await workflowStore.list(cwd).catch(() => ({ runs: [], bad: [] })); runs.push(...l.runs.map((f) => ({ cwd, f }))); bad += l.bad.length; specs.push(...(await workflowStore.specs(cwd)).map((name) => ({ cwd, name }))); }
    wfRuns = runs; wfBad = bad; wfSpecs = specs;
    // Work running outside Gideon (Claude project threads) that the agents list in ~/.paddock/gideon-work.json.
    const home = await invoke<string>("home_dir").catch(() => "");
    work = home ? parseWork(await invoke<string>("read_text", { path: `${home}/.paddock/gideon-work.json` }).catch(() => "")) : [];
  }
  const urlOf = (id?: string) => allNodes().find(({ n }) => n.id === id)?.n.threadUrl;
  const ui = () => (ctx.state().ui ??= {});
  const openProjects = () => [...new Set(ctx.state().boards.map((b) => b.cwd))].filter((c) => !ctx.state().archived?.includes(c));
  const archivedProjects = () => [...new Set(ctx.state().boards.map((b) => b.cwd))].filter((c) => ctx.state().archived?.includes(c));
  const projBoards = (cwd = projCwd) => ctx.state().boards.filter((b) => b.cwd === cwd);
  const chatKey = () => (page === "project" ? projCwd : "");
  const chatMsgs = (key = chatKey()) => ((ui().chats ??= {})[key] ??= []);
  const board = () => { const s = ctx.state(); return s.boards.find((b) => b.id === s.active) ?? s.boards[0]; };
  const allNodes = () => ctx.state().boards.flatMap((b) => b.nodes.map((n) => ({ b, n })));

  // ----- session clock -----
  const elapsed = () => { const t = ui().sessionStart; return t ? Date.now() - t : -1; };
  const phase = () => { const e = elapsed(); return e < 0 ? "none" : e >= SESSION ? ([...ctx.live().values()].some((L) => L.status === "working" || L.status === "needs") ? "over" : "none") /* nothing is running: nothing has "ended", and GIDEON's own clock is the real limit */ : e >= HANDOFF ? "handoff" : e >= LOW ? "low" : "ok"; };

  // ----- data -----
  function tasks(): Task[] {
    const out: Task[] = [], live = ctx.live();
    for (const { b, n } of allNodes()) {
      const L = live.get(n.id), project = projLabel(b.cwd);
      if (n.kind === "mission" && n.data?.current) {
        const c = n.data.current;
        const st = { starting: "Running", running: "Running", "needs-you": "Waiting for approval", done: "Completed", stopped: "Stopped" }[c.status as string] as Task["status"] | undefined;
        if (st && (c.task || c.summary)) out.push({ id: n.id, project, title: String(c.task || c.summary).slice(0, 120), sub: "Mission", status: st, agent: `GIDEON (${c.model || "Claude"})`, at: c.endedAt ?? c.startedAt ?? 0 });
      } else if (n.kind === "subagent" && n.data) {
        const s = n.data;
        out.push({ id: n.id, project, title: String(s.description || "(no brief)").slice(0, 120), sub: "Sub-agent", status: s.status === "done" ? "Completed" : "Running", agent: `${s.type ?? "agent"} (${s.model ?? "model unknown"})`, at: s.endedAt ?? s.startedAt ?? 0 });
      } else if ((n.kind === "console" || n.kind === "pipeline") && L && (L.running || L.status === "exited")) {
        const st: Task["status"] = L.status === "working" ? "Running" : L.status === "needs" ? "Waiting for approval" : L.status === "exited" ? "Stopped" : L.since > 0 ? "Completed" : "Idle";
        out.push({ id: n.id, project, title: n.title, sub: n.label || (n.kind === "pipeline" ? "Pipeline" : "Console"), status: st, agent: ctx.agentName(n.agent), at: L.last > 0 ? Date.now() - (performance.now() - L.last) : 0 });
      }
    }
    return out.sort((a, b) => b.at - a.at);
  }
  function needing(): { id: string; who: string; what: string }[] {
    const out: { id: string; who: string; what: string }[] = [], live = ctx.live();
    for (const { n } of allNodes()) {
      const wait = n.kind === "mission" ? n.data?.current?.status === "needs-you" : live.get(n.id)?.status === "needs";
      if (!wait) continue;
      const note = ctx.notifs().find((x) => x.node === n.id && !x.read);
      out.push({ id: n.id, who: n.title, what: note?.body ? note.body.slice(0, 220) : "is waiting for your decision." });
    }
    return out;
  }
  const procs = () => buildProcs(ctx.state().boards, ctx.live(), projLabel, Date.now(), performance.now());
  function audit() {
    const rows: { at: number; text: string; sub: string; tone: string; kind: string }[] = [];
    for (const e of ctx.events()) rows.push({ at: e.at, text: e.text, sub: "", tone: e.kind === "error" ? "bad" : e.kind === "warn" ? "wait" : "info", kind: e.kind });
    for (const x of ctx.notifs()) rows.push({ at: x.at, text: x.title, sub: x.body.slice(0, 160), tone: "wait", kind: "alert" });
    for (const b of ctx.state().boards) for (const h of b.handoffLog ?? []) {
      const name = (id: string) => b.nodes.find((n) => n.id === id)?.title ?? id;
      rows.push({ at: h.at, text: `Handoff ${h.status}: ${name(h.from)} to ${name(h.to)}`, sub: h.note ?? "", tone: "info", kind: "handoff" });
    }
    return rows.sort((a, b) => b.at - a.at);
  }
  const routes = () => {
    const st = ctx.settings(), by: Record<string, { tiers: { tier: string; id: string }[] }> = {};
    const add = (m: string, tier: string) => {
      m = String(m ?? "").trim();
      if (!m) return;
      (by[m.startsWith("nv:") ? "NVIDIA" : m.startsWith("local:") ? "Ollama" : m.startsWith("agy:") ? "Antigravity" : "Claude"] ??= { tiers: [] }).tiers.push({ tier, id: m.replace(/^(nv|local|agy):/, "") });
    };
    add(st.routeLight, "Light"); add(st.routeGeneral, "General"); add(st.routeStrong, "Strong"); add(st.routeBrain, "Second brain"); add(st.routeFallback, "Fallback");
    by.Claude ??= { tiers: [] };
    by.NVIDIA ??= { tiers: [] };
    return by;
  };
  const links = () => String(ctx.settings().langflowLinks ?? "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => {
    const m = l.match(/^(.*?):\s*(https?:\/\/\S+)$/) ?? l.match(/^()(https?:\/\/\S+)$/);
    if (!m) return null;
    let name = m[1].trim();
    if (!name) { try { name = new URL(m[2]).host; } catch { name = m[2]; } }
    return { name, url: m[2] };
  }).filter(Boolean) as { name: string; url: string }[];

  async function poll() {
    polled = Date.now();
    nvKey = await nvidiaReady();
    const local = routes().Ollama?.tiers ?? [];
    olOk = local.length ? (await Promise.all(local.map((t) => ollamaHas(t.id)))).every(Boolean) : undefined;
    claudeFound = (await ctx.detectAgents().catch(() => undefined))?.has("claude");
    const vault = String(ctx.settings().vaultPath ?? "").trim();
    if (page === "knowledge" && vault) {
      notesFor = vault;
      notes = await invoke<string[]>("list_files", { root: `${vault}/Gideon`, ext: "md" }).then((l) => (l.length ? l : "none" as const)).catch(() => "none" as const);
    }
    if (page === "overview" || page === "agile" || page === "tasks" || page === "workflows" || page === "project") await loadOutcomes();
    if (page === "project") { const c = projCwd, br = await invoke<{ code: number; stdout: string }>("run_cmd", { cwd: c, program: "git", args: ["branch", "--show-current"], stdin: null }).then((r) => (r.code ? "" : r.stdout.trim()), () => ""); if (c === projCwd) projBranch = br; } // the project may have changed while git ran
    await lfTick();
    refresh();
  }

  // ----- Langflow: one local server, one Langflow project per Gideon project. Started only from a project's Workflows tab: measured 2026-10-31 at about 900 MB of RAM and 2.3 GB of commit. -----
  const lfRun: Run = (program, args, stdin) => invoke("run_cmd", { cwd: home, program, args, stdin: stdin ?? null });
  async function lfTick() {
    lfPolled = Date.now();
    home ||= await invoke<string>("home_dir").catch(() => "");
    if (!home || lfBusy) return;
    lfBusy = true;
    try {
      if (await lfIsUp(lfRun)) { lf = "up"; await lfSyncAll(); }
      else if (lf === "starting") {
        if (startProgress(lfStartedAt, Date.now()).timedOut) { lf = "failed"; lfErr = startProgress(lfStartedAt, Date.now(), await invoke<string>("read_text", { path: `${lfDataDir(home)}/server.err.log` }).catch(() => "")).message; }
      } else if (lf !== "failed") {
        lf = "down";
        if (ctx.settings().langflowAuto && !lfTried && page === "project" && projTab === "workflows") await lfBegin();
      }
    } catch (e) { lfErr = String(e).slice(0, 300); } finally { lfBusy = false; }
  }
  async function lfBegin(byHand = false) {
    lfTried = true; lfErr = "";
    const free = await freeGb(lfRun).catch(() => NaN);
    if (free < NEEDS_GB) {
      const said = `Only ${free.toFixed(1)} GB of memory is free and Langflow reserves about 2.5 GB.`;
      if (!byHand) { lf = "down"; lfErr = `Not started automatically. ${said} Close something or use Start Langflow.`; return; }
      if (!(await ask(`${said} Other apps and builds may fail while it runs. Start it anyway?`, { title: "Start Langflow", kind: "warning", okLabel: "Start" }))) return;
    }
    lf = "starting"; lfStartedAt = Date.now();
    const r = await lfStart(lfRun, home);
    if (r.code) { lf = "failed"; lfErr = String(r.stderr || r.stdout).slice(0, 400); }
  }
  async function lfSyncAll() {
    const hs = hives(), cards = filtered(), store = (ui().langflow ??= {}), now = Date.now();
    for (const cwd of openProjects()) {
      const name = projLabel(cwd), h = hs.find((x) => x.project === name);
      if (!h) continue;
      const done = await syncProject(lfRun, name, toLangflow(name, deriveFlow(h, cards, now), now), store[cwd]);
      if (store[cwd]?.hash !== done.hash) { store[cwd] = done; ctx.save(); }
    }
    lfErr = "";
  }

  // ----- panels -----
  const card = (title: string, count: string, body: string) => `<header class="gdHead"><h3>${title}</h3>${count ? `<span class="gdCount">${esc(count)}</span>` : ""}</header>${body}`;
  const empty = (t: string, action = "") => `<div class="gdEmpty">${esc(t)}${action ? `<div class="gdEmptyAct">${action}</div>` : ""}</div>`;

  const pageHead = (title: string, desc: string, action = "") => `<header class="gdPgHead"><div><h1 class="gdH1">${title}</h1><p>${esc(desc)}</p></div>${action ? `<div class="gdPgAct">${action}</div>` : ""}</header>`;
  const richEmpty = (icon: string, title: string, text: string, action = "") => `<div class="gdEmpty gdEmptyRich"><i class="gdEmptyIc">${svg(icon, 22)}</i><b>${esc(title)}</b><span>${esc(text)}</span>${action ? `<div class="gdEmptyAct">${action}</div>` : ""}</div>`;
  const dayLabel = (t: number) => { const d = new Date(t), s0 = startOfLocalDay(Date.now()); return t >= s0 ? "Today" : t >= s0 - 86400000 ? "Yesterday" : d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }); };

  // ----- Tasks page -----
  const TFILT: [string, string, (t: Task) => boolean][] = [["all", "All", () => true], ["run", "Running", (t) => t.status === "Running"], ["needs", "Needs you", (t) => t.status === "Waiting for approval"], ["done", "Done", (t) => t.status === "Completed"], ["fail", "Failed", (t) => t.status === "Stopped"]];
  const tMatch = (t: Task) => !tQuery || `${t.title} ${t.agent} ${t.project} ${t.sub}`.toLowerCase().includes(tQuery.toLowerCase());
  function tasksBar() {
    const ts = tasks().filter(tMatch);
    return TFILT.map(([id, label, f]) => { const n = ts.filter(f).length; return `<button class="gdSeg${tFilter === id ? " on" : ""}" data-tf="${id}">${label}<i>${n}</i></button>`; }).join("");
  }
  function tasksList() {
    const all = tasks(), f = TFILT.find((x) => x[0] === tFilter)![2], ts = all.filter((t) => f(t) && tMatch(t));
    if (!all.length) return richEmpty("tasks", "No tasks yet", "Describe a task on the Overview and GIDEON routes it to the cheapest model that fits.", '<button class="gdBtn primary" data-nav="overview">Go to Overview</button>');
    if (!ts.length) return richEmpty("search", "Nothing matches", "Try another filter or clear the search.");
    const cards = new Map(filtered().filter((c) => c.nodeId && c.exec).map((c) => [c.nodeId!, c.id])), groups = new Map<string, Task[]>();
    for (const t of ts) { const k = t.project || "No project"; if (!groups.has(k)) groups.set(k, []); groups.get(k)!.push(t); }
    return [...groups].map(([p, l]) => `<section class="gdCard gdGroup"><header class="gdHead"><h3>${esc(p)}</h3><span class="gdCount">${l.length}</span></header><div class="gdTable">${l.map((t) => { const cid = cards.get(t.id); return `<button class="gdTr gdTasks gdRow" ${cid ? `data-inspect="${esc(cid)}" title="Open details"` : `data-go="${esc(t.id)}" title="Open on the board"`}><span class="gdCell"><b>${esc(t.title)}</b><small>${esc(t.sub)}</small></span>${pill(t.status)}<span>${esc(t.agent)}</span><span class="mut">${esc(ago(t.at))}</span><span class="mut">${svg("chev", 14)}</span></button>`; }).join("")}</div></section>`).join("");
  }
  // ----- Models page -----
  const todaySpent = () => { const d0 = startOfLocalDay(Date.now()); return allNodes().reduce((n, { n: x }) => n + (x.kind === "mission" && x.data?.spent?.day === d0 ? Number(x.data.spent.tokens) || 0 : 0), 0); };
  function budgetCard() {
    const limit = Number(ctx.settings().dailyTokens) || 0, used = todaySpent(), lv = budgetLevel(used, limit), fmt = (n: number) => n.toLocaleString("en-US");
    const link = '<button class="gdLink gdLinkL" data-act="opensettings">Change in Settings ' + svg("chev", 12) + "</button>";
    if (!(limit > 0)) return `<section class="gdCard gdBudget"><header class="gdHead"><h3>Daily Claude token budget</h3><span class="gdPill dim">No limit</span></header><p class="gdBig2">${fmt(used)} <small>tokens used today</small></p><p class="mut">No daily limit is set. GIDEON accepts tasks until your Claude plan runs out. Free NVIDIA and local models are not counted.</p>${link}</section>`;
    const pct = Math.min(100, Math.round((used / limit) * 100));
    return `<section class="gdCard gdBudget ${lv}"><header class="gdHead"><h3>Daily Claude token budget</h3><span class="gdPill ${lv === "stop" ? "bad" : lv === "warn" ? "wait" : "ok"}">${lv === "stop" ? "Spent" : lv === "warn" ? "Over 80%" : "On track"}</span></header><p class="gdBig2">${fmt(used)} <small>of ${fmt(limit)} tokens · ${pct}%</small></p><div class="gdMeter" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><i style="width:${pct}%"></i></div><p class="mut">Warns at 80%, refuses new GIDEON tasks at 100%. Counts fresh Claude tokens of finished tasks; resets at local midnight.</p>${link}</section>`;
  }
  function providerCards() {
    const r = routes(), meta: Record<string, { free: boolean; cost: string; sub: string }> = { Claude: { free: false, cost: "Billed to your Claude plan", sub: "Anthropic, via the Claude CLI" }, NVIDIA: { free: true, cost: "Free endpoint, limits not published", sub: "NVIDIA Build, text only" }, Ollama: { free: true, cost: "Free, runs on this PC", sub: "Local models" } };
    r.Ollama ??= { tiers: [] };
    return ["Claude", "NVIDIA", "Ollama"].map((p) => {
      const v = r[p], m = meta[p];
      const avail = p === "Claude" ? (claudeFound === undefined ? "Not checked" : claudeFound ? "CLI found" : "Not found") : p === "NVIDIA" ? (nvKey === undefined ? "Not checked" : nvKey ? "Key set, not tested" : "No key") : (olOk === undefined ? (v.tiers.length ? "Not checked" : "Not used") : olOk ? "Running, model installed" : "Not found");
      const tone = avail === "Not found" || avail === "No key" ? "bad" : avail.startsWith("Not") ? "dim" : "ok";
      const tiers = v.tiers.length ? v.tiers.map((t) => `<div class="gdTier"><span>${esc(t.tier)}</span><code class="gdModel" title="${esc(t.id)}">${esc(shortModel(t.id))}</code></div>`).join("") : '<div class="gdTier none">No tier uses this provider</div>';
      return `<section class="gdProv"><header><i class="gdProvIc">${svg("models", 18)}</i><div><b>${p}</b><small>${m.sub}</small></div><span class="gdBadgeFP ${m.free ? "free" : "paid"}">${m.free ? "Free" : "Paid"}</span></header><div class="gdProvSt"><span class="gdPill ${tone}">${avail}</span></div><div class="gdTiers">${tiers}</div><small class="mut">${m.cost}</small></section>`;
    }).join("");
  }
  // ----- Knowledge page -----
  function knowHead() {
    const vault = String(ctx.settings().vaultPath ?? "").trim();
    return `<div class="gdVault">${svg("folder", 18)}<div><b>Obsidian vault</b><small class="mono" title="${esc(vault)}">${esc(vault || "Not configured")}</small></div><span class="grow"></span>${Array.isArray(notes) && notesFor === vault ? `<span class="gdCount">${notes.length} Gideon note${notes.length === 1 ? "" : "s"}</span>` : ""}<button class="gdBtn" data-act="opensettings">${vault ? "Change vault" : "Set vault"}</button></div>`;
  }
  // ----- Memory (Knowledge page) -----
  const MST = ["all", "proposed", "conflicted", "verified", "inferred", "superseded", "retracted"];
  const mVault = () => String(ctx.settings().vaultPath ?? "").trim();
  async function loadMem() {
    const v = mVault();
    props = v ? await openProposals(v).catch(() => []) : [];
    try { const r = await memoryAll(v); mem = r; memVault = v; } catch (e) { mem = { notes: [], unreadable: 0 }; memVault = v; memMsg = `Could not read memory: ${e instanceof Error ? e.message : String(e)}`; memBad = true; }
    refresh();
  }
  async function memAct(action: MemAction, id: string) {
    if (memBusy) return;
    const n = mem?.notes.find((x) => x.id === id);
    if ((action === "retract" || action === "undo") && !(await ask(`${action === "retract" ? "Retract" : "Undo the replacement by"} "${n?.subject ?? id}"? ${action === "retract" ? "Gideon will stop using it." : "The notes it replaced come back."}`, { title: "Memory", kind: "warning", okLabel: action === "retract" ? "Retract" : "Undo" }))) return;
    memBusy = true;
    try { memMsg = await memoryUserAction(mVault(), action, id, "user"); memBad = false; } catch (e) { memMsg = e instanceof Error ? e.message : String(e); memBad = true; }
    memBusy = false;
    await loadMem();
  }
  // Proposals (Phase 5): only these handlers approve a learned rule, and only on a click.
  async function propAct(act: string, id: string) {
    if (memBusy) return;
    if (act === "edit") { propEdit = propEdit === id ? "" : id; return refresh(); }
    memBusy = true;
    try {
      const edited = act === "save" ? (document.querySelector<HTMLTextAreaElement>("#gdPropEdit"))?.value : undefined;
      memMsg = act === "reject" ? await userRejectProposal(mVault(), id) : await userApproveProposal(mVault(), id, edited); memBad = false; propEdit = "";
    } catch (e) { memMsg = e instanceof Error ? e.message : String(e); memBad = true; }
    memBusy = false;
    await loadMem();
  }
  function propList() {
    if (!props.length) return "";
    return `<h4 class="gdUH">Proposals <small class="mut">${props.length}</small></h4>${props.map((p) => { const v = proposalView(p, mem?.notes ?? []); return `<div class="gdMemRow"><div class="gdMemTop"><span class="gdPill wait">${v.retire ? "retire" : "new rule"}</span><b>${esc(v.id)}</b><span class="grow"></span><span class="mut">${esc(v.label)}</span></div>${v.retire ? `<p>Retire <code>${esc(v.target)}</code>: ${esc(v.targetClaim)}</p>` : propEdit === p.id ? `<textarea id="gdPropEdit" rows="3" maxlength="2000" aria-label="Rule text">${esc(v.claim)}</textarea>` : `<p>${esc(v.claim)}</p>`}<small class="mut">${v.links.map(esc).join("<br>")}</small><div class="gdMemAct"><button class="gdBtn primary" data-prop="${propEdit === p.id ? "save" : "approve"}" data-id="${esc(p.id)}">${propEdit === p.id ? "Save and approve" : "Approve"}</button>${v.editable ? `<button class="gdBtn" data-prop="edit" data-id="${esc(p.id)}">${propEdit === p.id ? "Cancel" : "Edit"}</button>` : ""}<button class="gdBtn" data-prop="reject" data-id="${esc(p.id)}">Reject</button></div></div>`; }).join("")}`;
  }
  const mPill = (st: string) => `<span class="gdPill ${st === "verified" ? "ok" : st === "proposed" || st === "conflicted" ? "wait" : st === "retracted" ? "bad" : "dim"}">${esc(st)}</span>`;
  const mBtns = (n: Memory) => actionsFor(n, mem?.notes ?? []).map((b) => `<button class="gdBtn${b.action === "approve" || b.action === "keep" ? " primary" : ""}" data-mem="${b.action}" data-id="${esc(n.id)}">${esc(b.label)}</button>`).join("");
  const mSrc = (n: Memory) => { const s = bestSource(n); return s ? `${s.kind}${s.ref ? `: ${s.ref}` : ""}${s.agent ? ` (${s.agent})` : ""}` : "no source"; };
  const mRow = (n: Memory) => `<div class="gdMemRow"><div class="gdMemTop">${mPill(n.status)}<span class="gdPill">${esc(n.type)}</span><b>${esc(n.subject)}</b><span class="mut">${esc(scopeLabel(n.scope))}</span><span class="grow"></span><span class="mut" title="${esc(n.updated)}">${esc(ago(Date.parse(n.updated)))}</span></div><p>${esc(n.claim)}</p><small class="mut">${esc(mSrc(n))}${n.valid_from || n.valid_to ? ` · valid ${esc(n.valid_from ?? "any")} to ${esc(n.valid_to ?? "any")}` : ""}</small><div class="gdMemAct">${mBtns(n)}</div></div>`;
  function memBar() {
    if (!mVault()) return "";
    const all = mem?.notes ?? [], inProj = filterNotes(all, { project: memProj, status: "all", q: memQ });
    const ps = memProjects(all);
    return `<div class="gdSegs gdSegsBar">${MST.map((st) => `<button class="gdSeg${memStatus === st ? " on" : ""}" data-mst="${st}">${st === "all" ? "All" : st}<i>${st === "all" ? inProj.length : inProj.filter((n) => n.status === st).length}</i></button>`).join("")}</div><label class="gdFilter">Project<select id="gdMemProj"><option value="all">All</option>${ps.map((p) => `<option value="${esc(p)}"${p === memProj ? " selected" : ""}>${esc(scopeLabel(p))}</option>`).join("")}</select></label>`;
  }
  function memList() {
    if (!mVault()) return richEmpty("folder", "No vault set", "Memory is stored in your Obsidian vault. Set the vault in Settings to see it here.", '<button class="gdBtn primary" data-act="opensettings">Set vault</button>');
    if (!mem || memVault !== mVault()) return empty("Loading memory…");
    const warn = (mem.unreadable > 0 ? `<p class="gdMemWarn">${mem.unreadable} note${mem.unreadable === 1 ? " was" : "s were"} edited outside Gideon and cannot be read</p>` : "") + (memMsg ? `<p class="${memBad ? "gdMemWarn" : "gdMemOk"}" role="status">${esc(memMsg)}</p>` : "");
    const f = { project: memProj, status: "all", q: memQ }, scoped = filterNotes(mem.notes, f);
    const groups = conflictGroups(scoped);
    const proposed = scoped.filter((n) => n.status === "proposed");
    const waiting = groups.length || proposed.length ? `<h4 class="gdUH">Waiting for you</h4>${groups.map((g) => `<div class="gdMemGroup">${g.notes.map((n) => mRow(n)).join("")}</div>`).join("")}${proposed.map((n) => mRow(n)).join("")}` : "";
    const rows = filterNotes(mem.notes, { ...f, status: memStatus });
    const list = rows.length ? `<h4 class="gdUH">Notes <small class="mut">${rows.length}</small></h4>${rows.map((n) => mRow(n)).join("")}` : empty(mem.notes.length ? "No notes match this filter." : "No memory yet. Gideon proposes facts and lessons as it works; they show up here for your review.");
    return warn + propList() + waiting + list;
  }
  // ----- Activity page -----
  const AKIND: [string, string, string, string][] = [["all", "All", "activity", ""], ["error", "Errors", "fail", "bad"], ["warn", "Warnings", "alert", "wait"], ["alert", "Alerts", "hand", "wait"], ["handoff", "Handoffs", "doc", "info"], ["info", "Info", "pulse", "info"]];
  const aRows = () => audit().filter((r) => aFilter === "all" || r.kind === aFilter);
  function activityBar() {
    const all = audit();
    return AKIND.map(([id, label]) => `<button class="gdSeg${aFilter === id ? " on" : ""}" data-af="${id}">${label}<i>${id === "all" ? all.length : all.filter((r) => r.kind === id).length}</i></button>`).join("");
  }
  function activityList() {
    const rows = aRows().slice(0, 300);
    if (!rows.length) return richEmpty("activity", "No events", aFilter === "all" ? "Events, alerts and handoffs from GIDEON and your agents show up here." : "Nothing of this kind yet.");
    let last = "";
    return `<div class="gdTimeline">${rows.map((r) => { const d = dayLabel(r.at), head = d !== last ? `<h4 class="gdDay">${d}</h4>` : ""; last = d; const k = AKIND.find((x) => x[0] === r.kind) ?? AKIND[5]; return `${head}<div class="gdTl ${k[3]}"><i class="gdTlIc">${svg(k[2], 14)}</i><div><b>${esc(r.text)}</b>${r.sub ? `<small>${esc(r.sub)}</small>` : ""}</div><time title="${new Date(r.at).toLocaleString()}">${esc(ago(r.at))}<small>${hm(r.at)}</small></time></div>`; }).join("")}</div>`;
  }

  // ----- Usage page (wave 4) -----
  let uFail = false;
  async function usageScan() {
    if (uBusy) return;
    uBusy = true; uTryAt = Date.now(); // the timer waits from the last try, so a failing scan is not repeated every second
    try {
      const now = Date.now(); // the scan, the LLM log, the limits file and all sums run in the Rust core (usage_summary)
      const r = await invoke<UsageSummary>("usage_summary", { nowMs: now, todayStartMs: startOfLocalDay(now), days: dayBounds(now, 7) }).catch(() => null);
      uFail = r === null || r.scanFailed;
      if (r) { uS = r; uAt = Date.now(); }
    } finally { uBusy = false; uTried = true; refresh(); }
  }
  // Period views (Session / Day / Week / Month / Year): loaded on demand through usage_history (scan merged with the stored daily history), cached for 5 minutes.
  let uPeriod: Period = "session", uH: UsageHistory | undefined, uHAt = 0, uHBusy = false, uHFail = false;
  async function usageHistory(force = false) {
    if (uHBusy || (!force && uH && Date.now() - uHAt < 300000)) return;
    uHBusy = true;
    try {
      const now = Date.now();
      const r = await invoke<any>("usage_history", { nowMs: now, days: dayBounds(now, HISTORY_DAYS), maxSessions: 30 }).catch(() => null);
      uHFail = r === null || r.scanFailed === true;
      if (r) { uH = { scanFailed: r.scanFailed === true, nowMs: now, days: Array.isArray(r.days) ? r.days : [], sessions: sessionBlocks(r.sessions), limits: r.limits ?? { state: "none" } }; uHAt = Date.now(); }
    } finally { uHBusy = false; refresh(); }
  }
  const CLAUDE_ID = /claude|opus|sonnet|haiku/i, FAMILY = /opus|sonnet|haiku|fable/i;
  const sumT = (l: Totals[]): Totals => l.reduce((a, t) => ({ calls: a.calls + t.calls, fresh: a.fresh + t.fresh, cached: a.cached + t.cached, costUsd: a.costUsd + t.costUsd, unpriced: a.unpriced + t.unpriced }), { calls: 0, fresh: 0, cached: 0, costUsd: 0, unpriced: 0 });
  const nTok = (n: number) => n.toLocaleString("en-US");
  const kTok = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(n));
  const usd = (t: Totals) => `${t.costUsd > 0 && t.costUsd < 0.01 ? "<$0.01" : "$" + t.costUsd.toFixed(2)}${t.unpriced ? ` + ${t.unpriced} unpriced` : ""}`;
  const claudeToday = () => uS!.claudeToday;
  const limPct = (n: unknown) => Math.max(0, Math.min(100, Math.round(Number(n) || 0)));
  const usagePending = () => `<p class="mut">${uFail || (uTried && !uBusy) ? "Usage scan unavailable." : "Scanning…"}</p>`;
  function usagePill() {
    if (!uAt && ctx.settings().calmOverview !== false) return ""; // calm bar: no pill that only says "Unavailable" or "Scanning"
    const now = Date.now(), lv = uS ? liveLimits(uS.limits, uS.nowMs, now) : undefined, w = lv?.state === "ok" && lv.ageMs < 15 * 60000 ? (lv.fiveHour ?? lv.sevenDay) : undefined; // a stale file shows no live %
    const t = uAt ? claudeToday() : undefined, txt = t ? `${kTok(t.fresh)} · ~${usd(t)}${w ? ` · ${limPct(w.pct)}%` : ""}` : uFail ? "Unavailable" : "Scanning…";
    const tip = `Usage today: Claude fresh tokens and ${COST_LABEL}${w ? `; 5-hour plan limit from the status line, ${Math.round((lv as any).ageMs / 60000)} min old` : ""}. Click for details.`;
    return `<button class="gdStat gdUsePill" data-nav="usage" title="${esc(tip)}" aria-label="${esc(tip)}">${svg("usage", 15)}<span class="gdSLabel">Usage</span><b>${esc(txt)}</b></button>`;
  }
  function usageClaude() {
    if (!uAt) return `<section class="gdCard gdUsage">${card("Claude", "", usagePending())}</section>`;
    const now = Date.now(), tot = uS!.tot7, td = claudeToday(), w7 = uS!.w7, w5 = uS!.w5 && { ...uS!.w5, live: now < uS!.w5.endMs }, lv = liveLimits(uS!.limits, uS!.nowMs, now);
    const stat = (label: string, t: Totals | undefined, note = "") => `<div class="gdUStat"><small>${label}</small><b>${t ? nTok(t.fresh) : "No activity"}</b><span>${t ? esc(usd(t)) : ""}</span><small>${t ? `+ ${nTok(t.cached)} cached` : ""}${note ? ` · ${note}` : ""}</small></div>`;
    const fam = (n: string) => sumT(Object.entries(tot).filter(([k]) => /^claude-/i.test(k) && k.toLowerCase().includes(n)).map(([, t]) => t)), fams = ["opus", "sonnet", "haiku", "fable"].map((n) => [n, fam(n)] as const), max = Math.max(1, ...fams.map(([, t]) => t.fresh));
    const bars = fams.map(([n, t]) => `<div class="gdUBar"><span>${n[0].toUpperCase() + n.slice(1)}</span><div class="gdMeter"><i style="width:${Math.round((t.fresh / max) * 100)}%"></i></div><small>${nTok(t.fresh)} · ${esc(usd(t))}</small></div>`).join("");
    const at = (v: number) => { const ms = v < 1e12 ? v * 1000 : v, d = new Date(ms); return d.toDateString() === new Date().toDateString() ? hm(ms) : `${d.toLocaleDateString(undefined, { weekday: "short" })} ${hm(ms)}`; };
    const stale = lv.state === "ok" && lv.ageMs >= 15 * 60000; // the bridge only writes while a Claude Code terminal session runs the status line
    const meter = (label: string, x?: { pct: number; resetsAt: number }) => x ? `<div class="gdULim${stale ? " stale" : ""}"><span>${label}</span><div class="gdMeter ${!stale && limPct(x.pct) >= 90 ? "hot" : ""}" role="progressbar" aria-valuenow="${limPct(x.pct)}" aria-valuemin="0" aria-valuemax="100"><i style="width:${limPct(x.pct)}%"></i></div><b>${stale ? "~" : ""}${limPct(x.pct)}%</b><small>${stale ? "last seen · " : ""}resets ${at(x.resetsAt)}</small></div>` : "";
    const limits = lv.state === "ok" ? `<h4 class="gdUH">Plan limits <small class="mut">${stale ? `<b class="gdBadTxt">STALE</b> · last update ${esc(ago(now - lv.ageMs))}` : `as of ${esc(ago(now - lv.ageMs))}`}</small></h4>${meter("Session (5 h)", lv.fiveHour)}${meter("Weekly", lv.sevenDay)}${lv.fiveHour || lv.sevenDay ? "" : '<p class="mut">No active limit window in the file.</p>'}${stale ? '<p class="mut gdUNote">These percentages are not current. The status line file is only refreshed while a Claude Code session runs in a terminal; the Claude desktop app does not write it. Start one (claude in a terminal) to refresh.</p>' : ""}`
      : `<h4 class="gdUH">Plan limits</h4><p class="mut">Not connected. Gideon can show your plan limits once the status line bridge is installed (asks your OK).</p>`;
    const five = stat("Rolling 5 h (estimate)", w5?.total, w5 ? (w5.live ? `until ${hm(w5.endMs)}` : "ended") : "");
    return `<section class="gdCard gdUsage"><header class="gdHead"><h3>Claude</h3><span class="gdPill dim" title="${esc(COST_LABEL)}">cost: ${esc(COST_LABEL)}</span><span class="grow"></span><small class="mut">updated ${esc(ago(uAt))}</small></header><div class="gdUStats">${stat("Today", td)}${five}${stat("Last 7 days", w7)}</div><h4 class="gdUH">By model, last 7 days</h4>${bars}${limits}<p class="mut gdUNote">Tokens are fresh (input + output); cache reads and writes are shown apart. Claude chat on the web is not visible here.</p></section>`;
  }
  const PERIOD_LABEL: Record<Period, string> = { session: "Session", day: "Day", week: "Week", month: "Month", year: "Year" };
  function usagePeriods() {
    const tabs = `<div class="gdSegs gdSegsBar" role="tablist" aria-label="Usage period">${PERIODS.map((p) => `<button class="gdSeg${uPeriod === p ? " on" : ""}" role="tab" aria-selected="${uPeriod === p}" data-uperiod="${p}">${PERIOD_LABEL[p]}</button>`).join("")}</div>`;
    if (!uH) return `<section class="gdCard">${card("Usage by period", "Claude", tabs + `<p class="mut">${uHFail && !uHBusy ? "Usage history unavailable." : "Scanning…"}</p>`)}</section>`;
    const now = Date.now(), h = uH;
    let cols: { label: string; label2?: string; total: Totals; sub?: string; hot?: boolean }[], note: string;
    if (uPeriod === "session") {
      const lv = liveLimits(h.limits, h.nowMs, now), bridge = lv.state === "ok" && lv.ageMs < 15 * 60000 ? lv.fiveHour : undefined;
      cols = h.sessions.map((b) => ({ label: hm(b.startMs), label2: new Date(b.startMs).toLocaleDateString(undefined, { day: "numeric", month: "short" }), total: b.total, hot: b.live && now < b.endMs, sub: b.live && now < b.endMs ? (bridge ? `${limPct(bridge.pct)}% of limit · resets ${hm(bridge.resetsAt)}` : `until ${hm(b.endMs)}`) : "" }));
      note = "A session is a 5-hour block starting at the first Claude Code request, estimated from local transcripts. The live block shows the plan percentage from the Claude app status line when the bridge is connected; past blocks cannot, because the bridge only keeps the latest value.";
    } else {
      cols = rollup(h.days, uPeriod, now, uPeriod === "day" ? 30 : 12).map((b: Bucket) => ({ label: b.label, total: b.total }));
      note = "Daily totals are saved on this PC (usage-days.json) each time this tab loads, because Claude Code deletes its own transcripts after about 30 days. Time before Gideon first saw it shows as empty.";
    }
    const max = Math.max(1, ...cols.map((c) => c.total.fresh)), all = cols.reduce((a, c) => addTotals(a, c.total), { calls: 0, fresh: 0, cached: 0, costUsd: 0, unpriced: 0 });
    const body = cols.length ? `<div class="gdUChart gdUPeriod${uPeriod === "session" ? " sess" : ""}">${cols.map((c) => `<div class="gdUCol${c.hot ? " live" : ""}"><div class="gdUStack"><i class="c" style="height:${(c.total.fresh / max) * 100}%" title="${esc(`${c.label}: ${nTok(c.total.fresh)} tokens · ${usd(c.total)}`)}"></i></div><small>${esc(c.label)}</small>${c.label2 ? `<small class="mut">${esc(c.label2)}</small>` : ""}<small class="mut">${kTok(c.total.fresh)}</small></div>`).join("")}</div><p class="mut">${nTok(all.fresh)} fresh tokens · ${esc(usd(all))} (estimate) · ${all.calls} calls${cols.at(-1)?.sub ? ` · now: ${esc(cols.at(-1)!.sub!)}` : ""}</p>` : '<p class="mut">No Claude activity found yet.</p>';
    return `<section class="gdCard">${card("Usage by period", "Claude", tabs + body + `<p class="mut gdUNote">${esc(note)}${uHFail ? " The last scan failed; showing saved data." : ""}</p>`)}</section>`;
  }
  /** Which tiers and roles use a model right now, from settings only. */
  function activeFor(m: { id: string; provider: string }) {
    const st = ctx.settings(), out: string[] = [], fam = FAMILY.exec(m.id)?.[0].toLowerCase();
    const hit = (spec: unknown) => { const x = String(spec ?? "").trim(); return m.provider === "nvidia" ? x === `nv:${m.id}` : m.provider === "ollama" ? x === `local:${m.id}` : m.provider === "antigravity" ? x === m.id : !!fam && !/^(nv|local|agy):/.test(x) && FAMILY.exec(x)?.[0].toLowerCase() === fam; };
    for (const [spec, label] of [[st.routeLight, "Light"], [st.routeGeneral, "General"], [st.routeStrong, "Strong"], [st.routeFallback, "Fallback"], [st.chatModel, "Chat"]] as const) if (hit(spec)) out.push(label);
    if (m.provider === "claude" && fam) { // the mission consoles' own model family (default DEFAULT_ORCHESTRATOR)
      const mf = ctx.state().boards.flatMap((b) => b.nodes).filter((n) => n.kind === "mission").map((n) => FAMILY.exec(String(n.data?.model ?? DEFAULT_ORCHESTRATOR))?.[0].toLowerCase());
      if ((mf.length ? mf : [FAMILY.exec(DEFAULT_ORCHESTRATOR)?.[0].toLowerCase()]).includes(fam)) out.push("GIDEON orchestrator");
    }
    return out;
  }
  function usageModels() {
    if (!uAt) return card("Every model", "", usagePending());
    const F = uS!.facts, tot = uS!.tot7, used = new Set<string>();
    const fl = (id: string) => FAMILY.exec(id)![0].toLowerCase();
    const lastOf = (m: { id: string; provider: string }) => m.provider === "claude" ? Math.max(0, ...Object.entries(F).filter(([k]) => k.toLowerCase().includes(fl(m.id))).map(([, f]) => f.claudeLast7)) : F[m.id]?.llmLast7 ?? 0;
    type R = { name: string; provider: string; t: Totals; fail: number | undefined; free: boolean; last: number; active: string[]; reg: boolean };
    const rows: R[] = MODELS.map((m) => {
      const keys = Object.keys(tot).filter((k) => m.provider === "claude" ? k.toLowerCase().includes(fl(m.id)) : k === m.id);
      keys.forEach((k) => used.add(k));
      return { name: m.id, provider: m.provider, t: sumT(keys.map((k) => tot[k])), fail: m.provider === "claude" ? undefined : (F[m.id]?.llmFail7 ?? 0), free: m.free, last: lastOf(m), active: activeFor(m), reg: true };
    });
    for (const k of Object.keys(tot)) if (!used.has(k)) rows.push({ name: k, provider: CLAUDE_ID.test(k) ? "claude" : "unregistered", t: tot[k], fail: undefined, free: !CLAUDE_ID.test(k), last: Math.max(0, F[k]?.claudeLastAll ?? 0, F[k]?.llmLastAll ?? 0), active: [], reg: false });
    const PROV: Record<string, string> = { claude: "Claude", nvidia: "NVIDIA", ollama: "Ollama", antigravity: "Antigravity", unregistered: "Unregistered" };
    const body = rows.map((r) => `<div class="gdTr gdUseT"><span class="mut">${esc(PROV[r.provider] ?? r.provider)}${r.reg ? "" : " · unregistered"}</span><span class="gdCell"><b title="${esc(r.name)}">${esc(r.name)}</b></span><span>${r.active.length ? `<span class="gdPill ok">${esc(r.active.join(", "))}</span>` : '<span class="mut">No</span>'}</span><span>${r.t.calls}</span><span title="${nTok(r.t.cached)} cached">${nTok(r.t.fresh)}</span><span>${r.free ? "Free" : esc(usd(r.t))}</span><span class="${r.fail ? "gdBadTxt" : "mut"}">${r.fail === undefined ? "Not recorded" : r.fail}</span><span class="mut">Not recorded</span><span class="mut">${r.last ? esc(ago(r.last)) : "Never"}</span></div>`).join("");
    return card("Every model", "last 7 days", `<div class="gdTable gdUseTbl"><div class="gdTr gdTh gdUseT"><span>Provider</span><span>Model</span><span>Active now</span><span>Calls</span><span>Tokens</span><span>Cost</span><span>Failures</span><span>Fallbacks</span><span>Last used</span></div>${body}</div><p class="mut gdUNote">Claude cost is an ${esc(COST_LABEL)}; NVIDIA and Ollama are free; Antigravity calls are counted, but it reports no tokens or cost. Claude failures are not tracked and fallbacks are not recorded yet.</p>`);
  }
  // ----- Assurance: GEA evidence per project, read from each project's .gea/evidence (read-only) -----
  let asRows: AssuranceRow[] = [], asAt = 0, asBusy = false, asVerified = false, asErr = "";
  /** `verify` runs the project's own scripts/gea.mjs, so it only happens when the user presses "Verify chains": a repo you merely have open never gets code run by opening this page. */
  async function loadAssurance(verify = false) {
    if (asBusy) return;
    asBusy = true; asErr = "";
    try {
      const rows: AssuranceRow[] = [];
      for (const cwd of openProjects()) {
        try {
          const all = (await invoke<{ name: string; path: string }[]>("list_dir", { path: `${cwd}/.gea/evidence` }).catch(() => [])).filter((f) => f.name.endsWith(".json")).sort((a, b) => a.name.localeCompare(b.name));
          const recs: GeaRecord[] = [];
          for (const f of all.slice(-30)) { try { recs.push(JSON.parse(await invoke<string>("read_text", { path: f.path }))); } catch { /* unreadable: counted as no record */ } }
          let chain: AssuranceRow["chain"] = "unchecked";
          // Exit 1 also means "script missing" to node, so confirm the script is there before reading 1 as tampering.
          const hasScript = verify && recs.length > 0 && (await invoke<{ name: string }[]>("list_dir", { path: `${cwd}/scripts` }).catch(() => [])).some((f) => f.name === "gea.mjs");
          if (hasScript) { const r = await invoke<{ code: number }>("run_cmd", { cwd, program: "node", args: ["scripts/gea.mjs", "report", "--verify"], stdin: null, timeoutSecs: 20 }).catch(() => undefined); if (r && (r.code === 0 || r.code === 1)) chain = r.code === 0 ? "intact" : "broken"; }
          const row = assuranceRow(projLabel(cwd), cwd, recs, chain);
          row.records = Math.max(row.records, all.length);
          rows.push(row);
        } catch (e) { asErr = `${projLabel(cwd)}: ${String(e).slice(0, 120)}`; }
      }
      asRows = sortRows(rows); asAt = Date.now(); asVerified = verify;
    } catch (e) { asErr = String(e).slice(0, 160); asAt = Date.now(); }
    finally { asBusy = false; }
    if (page === "assurance") refresh();
  }
  function assurancePanel() {
    if (!asAt) return card("Verification evidence", "", `<p class="mut">${asBusy ? "Reading evidence" : "Not loaded yet"}.</p>`);
    const withData = asRows.filter((r) => r.latest);
    if (!withData.length) return card("Verification evidence", "", `<p class="mut">No evidence records in your open projects yet. In a project, run <code>node scripts/gea.mjs verify --profile quick</code>; this page shows only what is on disk.</p>`);
    return card("Verification evidence", `${withData.length} project${withData.length === 1 ? "" : "s"}`, assuranceHtml(asRows, esc, ago) + `<p class="gdBtns"><button class="gdBtn" data-act="asverify"${asBusy ? " disabled" : ""}>${asVerified ? "Re-verify chains" : "Verify chains"}</button><span class="mut"> Runs each project's own <code>scripts/gea.mjs</code> (20 s limit). Only do this for projects you trust.</span></p>${asErr ? `<p class="gdBadTxt">${esc(asErr)}</p>` : ""}`);
  }
  function usageDaily() {
    if (!uAt) return card("Daily tokens", "", usagePending());
    const { claude: c, nvidia: n, ollama: o } = uS!.days;
    const sum = (i: number) => c[i].total.fresh + (n[i]?.total.fresh ?? 0) + (o[i]?.total.fresh ?? 0), max = Math.max(1, ...c.map((_, i) => sum(i)));
    const seg = (cls: string, v: number, name: string) => v ? `<i class="${cls}" style="height:${(v / max) * 100}%" title="${name}: ${nTok(v)}"></i>` : "";
    const cols = c.map((d, i) => `<div class="gdUCol"><div class="gdUStack">${seg("o", o[i]?.total.fresh ?? 0, "Ollama")}${seg("n", n[i]?.total.fresh ?? 0, "NVIDIA")}${seg("c", d.total.fresh, "Claude")}</div><small>${esc(d.day.slice(5))}</small><small class="mut">${kTok(sum(i))}</small></div>`).join("");
    return card("Daily tokens", "last 7 days", `<div class="gdUChart">${cols}</div><div class="gdULegend"><span><i class="c"></i>Claude</span><span><i class="n"></i>NVIDIA</span><span><i class="o"></i>Ollama</span></div>`);
  }

  // ----- Processes page: every live agent process, with Open and Stop -----
  const PCHIP: Record<Proc["status"], [string, string]> = { working: ["run", "Working"], needs: ["wait", "Needs you"], idle: ["dim", "Idle"], stopped: ["bad", "Stopped"] };
  function procBar() {
    const all = procs();
    return ([["running", "Running", runningCount(all)], ["all", "All", all.length]] as const).map(([id, l, n]) => `<button class="gdSeg${procF === id ? " on" : ""}" data-pf="${id}">${l}<i>${n}</i></button>`).join("");
  }
  function procList() {
    const all = procs(), l = filterProcs(all, procF), now = Date.now();
    if (!l.length) return richEmpty("processes", all.length ? "Nothing is running" : "No processes yet", all.length ? 'Choose "All" to see the ones that stopped.' : "Start an agent on a board or give GIDEON a task. Live processes appear here.", '<button class="gdBtn primary" data-nav="boards">Open Boards</button>');
    const row = (p: Proc) => { const [c, t] = PCHIP[p.status];
      return `<div class="gdTr gdProc" role="row"><span class="gdCell" role="cell"><b>${esc(p.name)}</b></span><span role="cell">${esc(p.project)}</span><span role="cell">${p.kind}</span><span role="cell">${p.model ? esc(shortModel(p.model)) : "Unknown"}</span>
        <span role="cell"><span class="gdPill ${c}">${t}</span></span><span class="mut" role="cell">${p.status === "stopped" ? "Ended" : p.started ? fmtAge(now - p.started) : "Unknown"}</span><span class="mut" role="cell">${esc(ago(p.last))}</span>
        <span class="gdKActs" role="cell"><button data-go="${esc(p.go)}" aria-label="Open ${esc(p.name)}">Open</button><button data-act="stopnode" data-id="${esc(p.stop ?? "")}" aria-label="Stop ${esc(p.name)}"${p.stop ? "" : ` disabled title="${p.kind === "sub-agent" ? "A sub-agent runs inside its GIDEON mission: stop the mission" : "Already stopped"}"`}>Stop</button></span></div>`; };
    return `<div class="gdTable" role="table" aria-label="Processes"><div class="gdTr gdProc gdTh" role="row">${["Name", "Project", "Kind", "Model", "Status", "Uptime", "Last activity", ""].map((h) => `<span role="columnheader">${h}</span>`).join("")}</div>${l.map(row).join("")}</div>`;
  }

  function topbar() {
    const exited = [...ctx.live().values()].some((l) => l.status === "exited");
    const errs = ctx.events().some((e) => e.kind === "error" && Date.now() - e.at < 600000);
    const ring = errs ? "bad" : exited || needing().length ? "wait" : "ok";
    return `<div class="gdBrand"><svg class="gdRing ${ring}" viewBox="0 0 40 40" width="28" height="28" aria-hidden="true"><circle cx="20" cy="20" r="16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-dasharray="78 22" stroke-linecap="round"/><circle cx="20" cy="20" r="9" fill="none" stroke="currentColor" stroke-opacity=".45" stroke-width="1.5"/><circle cx="20" cy="20" r="3" fill="currentColor"/></svg><b>GIDEON</b></div>
      <span class="grow"></span>${statusCells()}`;
  }
  function statusCells() {
    const live = ctx.live(), exited = [...live.values()].filter((l) => l.status === "exited").length;
    const errs = ctx.events().filter((e) => e.kind === "error" && Date.now() - e.at < 600000).length;
    const health = errs ? { c: "bad", t: "Errors", s: `${errs} in the last 10 min` } : exited ? { c: "wait", t: "Attention", s: `${exited} stopped` } : { c: "ok", t: "No errors", s: "nothing probed; last 10 min" };
    const claude = claudeFound === undefined ? { c: "dim", t: "Not checked", s: "" } : claudeFound ? { c: "ok", t: "CLI found", s: "sign-in not checked" } : { c: "bad", t: "Claude CLI not found", s: "" };
    const nv = nvKey === undefined ? { c: "dim", t: "Not checked", s: "" } : nvKey ? { c: "ok", t: "Key set", s: "not tested" } : { c: "dim", t: "No NVIDIA key", s: "" };
    const ts = tasks(), busy = ts.some((t) => t.status === "Running" || t.status === "Waiting for approval");
    const ph = phase(), nRun = runningCount(procs()), calm = ctx.settings().calmOverview !== false; // calm bar: Claude and NVIDIA show only when something is wrong
    const sess = ph === "none" ? `<span class="gdSLabel">No session</span><button data-act="start" class="gdMini">Start session</button>`
      : `<span class="gdVal"><span data-clock class="${ph === "low" || ph === "handoff" || ph === "over" ? "amber" : ""}">--:--:--</span>${ph === "low" || ph === "handoff" ? '<span class="gdPill wait">Low</span>' : ""}${ph === "over" ? '<span class="gdPill bad">Over</span>' : ""}</span>
         <button data-act="reset" class="gdMini" title="Restart the 4-hour session clock">Restart clock</button>`;
    const tip = (label: string, t: string, sub: string) => `${label}: ${t}${sub ? ` (${sub})` : ""}`;
    const cell = (icon: string, label: string, c: string, t: string, s: string) => `<div class="gdStat" tabindex="0" title="${esc(tip(label, t, s))}" aria-label="${esc(tip(label, t, s))}">${svg(icon, 15)}<span class="gdSLabel">${label}</span><i class="gdDot ${c}"></i><b>${esc(t)}</b></div>`;
    return `${usagePill()}
      ${cell("agents", "GIDEON", busy ? "run" : "dim", busy ? "Active" : "Idle", "")}
      ${cell("heart", "Health", health.c, health.t, health.s)}
      ${([["Claude", claude], ["NVIDIA", nv]] as [string, { c: string; t: string; s: string }][]).map(([l, x]) => (calm && x.c !== "bad" ? "" : cell("models", l, x.c, x.t, x.s))).join("")}
      <div class="gdStat gdSession" title="Time left in the 4-hour session">${svg("clock", 15)}${sess}</div>
      ${nRun || ctx.settings().calmOverview === false ? `<button class="gdStat gdProcPill" data-nav="processes" title="Open Processes" aria-label="${nRun} running: open Processes"><i class="gdDot ${nRun ? "run" : "dim"}"></i><b>${nRun} running</b></button>` : ""}`;
  }
  function queue(full: boolean) {
    const ts = tasks();
    if (!ts.length) return card("Task Queue", "", empty("Nothing is running. Describe a task above and GIDEON will route it to the cheapest model that fits.", '<button class="gdBtn primary" data-act="focus">Start a task</button>'));
    const shown = full ? ts : ts.slice(0, 6);
    return card("Task Queue", `${ts.length} task${ts.length === 1 ? "" : "s"}`, `<div class="gdTable"><div class="gdTr gdTh gdTasks"><span>Task</span><span>Status</span><span>Assigned agent</span><span>Updated</span><span></span></div>
      ${shown.map((t) => `<button class="gdTr gdTasks gdRow" data-go="${esc(t.id)}" title="Open on the board"><span class="gdCell"><b>${esc(t.title)}</b><small>${esc(t.sub)}</small></span>${pill(t.status)}<span>${esc(t.agent)}</span><span class="mut">${esc(ago(t.at))}</span><span class="mut">${svg("chev", 14)}</span></button>`).join("")}</div>`);
  }
  function models() {
    const r = routes(), rows = Object.entries(r).map(([p, v]) => {
      const avail = p === "Claude" ? (claudeFound === undefined ? "Not checked" : claudeFound ? "CLI found" : "Not found") : p === "NVIDIA" ? (nvKey === undefined ? "Not checked" : nvKey ? "Key set, not tested" : "No key") : p === "Ollama" ? (olOk === undefined ? "Not checked" : olOk ? "Running, model installed" : "Not found") : "Not checked";
      const cost = p === "NVIDIA" ? "free endpoint, limits not published" : p === "Claude" ? "your Claude plan" : "Cost unknown";
      const use = v.tiers.length ? v.tiers.map((t) => `<span title="${esc(t.id)}">${esc(t.tier)} · ${esc(shortModel(t.id))}</span>`).join("") : "Not routed";
      return `<div class="gdTr gdModels"><span class="gdCell"><b>${p}</b></span><span class="gdPill ${avail === "Not found" || avail === "No key" ? "bad" : avail.startsWith("Not checked") ? "dim" : "ok"}">${avail}</span><span class="mut gdUse">${use}</span><span class="mut">${cost}</span></div>`;
    });
    return card("Models", `${rows.length} providers`, `<div class="gdTable"><div class="gdTr gdTh gdModels"><span>Provider</span><span>Available</span><span>Current use</span><span>Cost</span></div>${rows.join("")}</div>`);
  }
  const headOf = (cwd: string) => runShell(cwd, "git rev-parse HEAD").then((t) => t.trim(), () => "");
  const recovering = new Map<string, Promise<string>>(); // one recovery per project; a drive waits for it
  /** After a restart: settle steps the run log shows as finished, then put the rest back to pending. Returns why it could not check, and then changes nothing more. */
  function recoverAndResume(cwd: string): Promise<string> {
    let job = recovering.get(cwd);
    if (!job) recovering.set(cwd, (job = (async () => {
      try {
        const log = await invoke<{ chainOk: boolean; error: string | null; rows: Parameters<typeof recoverRuns>[2] }>("runlog_read", { repo: cwd, limit: 500 });
        if (!log.chainOk) return `the run log cannot be trusted (${log.error})`;
        await recoverRuns(workflowStore, cwd, log.rows, (row) => appendRun(cwd, row));
      } catch (e) { return String(e).slice(0, 200); }
      await workflowStore.resumeAll(cwd).catch(() => {});
      return "";
    })().finally(() => recovering.delete(cwd))));
    return job;
  }
  /** Drive a run one step at a time. Each step is one read-only `claude -p` call that gets the skill text and the earlier results; each is logged as a dispatch row, so the Matrix record counts it. */
  async function runWorkflow(cwd: string, id: string) {
    await recovering.get(cwd);
    if (!wfGuard.begin(cwd)) return; // the active drive re-reads the run after every step, so an Approve is picked up by it
    try {
      const run0 = (await workflowStore.load(cwd, id)).file;
      const cmds = run0 ? wfGuard.needsConsent(cwd, id, run0.spec) : [];
      if (cmds.length) { // the commands to run come from this run's own saved copy, so what you see is what runs
        const shown = cmds.slice(0, 6).map((c) => c.slice(0, 120)).join("\n") + (cmds.length > 6 ? `\n… and ${cmds.length - 6} more` : "");
        if (!(await ask(`Workflow "${run0!.spec.name}" will run ${cmds.length} check command${cmds.length === 1 ? "" : "s"} in ${projLabel(cwd)}:\n\n${shown}\n\nRun them?`, { title: "Workflow", kind: "warning" }))) return; // stays idle; Resume asks again
        wfGuard.grant(cwd, id, run0!.spec);
      }
      const inv = await inventory(cwd);
      for (let round = 0; round < 3; round++) {
        const end = await drive(workflowStore, cwd, id, async (step, info) => {
          const f = (await workflowStore.load(cwd, id)).file, k = inv.registry.skills.get(step.do), sk = inv.skills.find((x) => x.name === step.do);
          if (!f || !sk || !k || k.status !== "enabled") return { ok: false, result: `skill "${step.do}" is missing or not enabled` };
          const text = await invoke<string>("read_text", { path: sk.path }).catch(() => "");
          let v: { ok: boolean; result: string };
          try { v = stepVerdict(await runCli(cwd, "claude -p --model sonnet --allowedTools Read Grep Glob --strict-mcp-config", stepPrompt(step, { name: sk.name, text }, f.run))); }
          catch (e) { v = { ok: false, result: String(e instanceof Error ? e.message : e).slice(0, 600) }; }
          v = await verifyStep(step, v, (cmd) => runShell(cwd, cmd)); // Gideon's own check: the exit code decides, not the agent's claim
          await appendOutcome(cwd, { kind: "dispatch", role: "workflow", model: "sonnet", mission: f.spec.name, verdict: v.ok ? "ok" : "failed", note: `run ${id} step ${step.id} (${step.do}) attempt ${info.attempt}` });
          await loadOutcomes(); refresh();
          return v;
        }, (row) => appendRun(cwd, row));
        if (end === "interrupted") { ctx.showText("Workflow", "A step was stuck as running. Press Resume to run it again."); break; }
        const f = (await workflowStore.load(cwd, id)).file; // an Approve may have landed just as drive was finishing
        if (!f || !wfReady(f.spec, f.run).length) break;
      }
    } catch (e) { ctx.showText("Workflow", String(e)); } finally { wfGuard.end(cwd); }
    await loadOutcomes(); refresh();
  }
  // Workflow runs saved under <repo>/.paddock/workflows/runs. Approve is a click on this page only: the handler passes "user" itself, never anything an agent wrote.
  function wfRunsPanel(onlyProject = "") {
    const rows = wfRuns.filter((x) => !onlyProject || x.cwd === onlyProject).slice(0, 20);
    const pill: Record<string, string> = { running: "run", waiting: "wait", failed: "bad", done: "ok" }, sp: Record<string, string> = { pending: "dim", running: "run", "waiting-approval": "wait", ok: "ok", failed: "bad", skipped: "dim" };
    const specs = wfSpecs.filter((x) => !onlyProject || x.cwd === onlyProject);
    const live = (c: string, n: string) => wfRuns.some((r) => r.cwd === c && r.f.spec.name === n && (r.f.run.status === "running" || r.f.run.status === "waiting"));
    const startRows = specs.filter((x) => !live(x.cwd, x.name)).map((x) => `<div class="gdTr gdWfRun"><span class="gdCell"><b>${esc(x.name)}</b><small>${esc(projLabel(x.cwd))} · saved workflow</small></span><span class="gdPill dim">Not started</span><span><button class="gdBtn primary" data-wfstart="${esc(x.name)}" data-wfcwd="${esc(x.cwd)}">Start</button></span></div>`).join("");
    const body = startRows + (rows.length ? rows.map(({ cwd, f }) => {
      const v = describeRun(f);
      return `<div class="gdTr gdWfRun"><span class="gdCell"><b>${esc(v.name)}</b><small>${esc(projLabel(cwd))} · ${v.done}/${v.steps.length} steps</small></span><span class="gdPill ${pill[v.status] ?? "dim"}">${esc(v.status)}</span>${v.status === "running" && !wfGuard.isDriving(cwd) ? `<button class="gdBtn" data-wfresume="${esc(v.id)}" data-wfcwd="${esc(cwd)}">Resume</button>` : ""}
        <span class="gdWfSteps">${v.steps.map((s) => `<span class="gdPill ${sp[s.state]}" title="${esc(s.do)}${s.verify ? ` · verify: ${esc(s.verify)}` : " · no verify"}${s.attempts > 1 ? ` · attempt ${s.attempts}` : ""}">${esc(s.id)}: ${esc(s.state)}</span>${s.state === "waiting-approval" ? `<button class="gdBtn primary" data-wfapprove="${esc(v.id)}|${esc(s.id)}" data-wfcwd="${esc(cwd)}">Approve ${esc(s.id)}</button>` : ""}`).join(" ")}</span></div>`;
    }).join("") : startRows ? "" : empty("No workflows yet. Save one as .paddock/workflows/<name>.workflow.json in the project, then press Start here."));
    return card("Workflow runs", rows.length ? `${rows.length} shown` : "", `<div class="gdTable">${body}</div>${wfBad ? `<p class="mut gdPHint">${wfBad} run file${wfBad === 1 ? "" : "s"} could not be read and ${wfBad === 1 ? "was" : "were"} left alone.</p>` : ""}`);
  }
  function workflows() {
    const l = links();
    if (!l.length) return card("Workflows", "", empty("No Langflow workflows configured. Add them in Settings, one per line as Name: url."));
    return card("Workflows", `${l.length} configured`, `<div class="gdTable">${l.map((w, i) => `<button class="gdTr gdFlow gdRow" data-flow="${i}" title="${esc(w.url)}"><span class="gdCell"><b>${esc(w.name)}</b><small>Langflow</small></span><span class="gdPill dim">Not checked</span><span class="mut">${svg("ext", 14)}</span></button>`).join("")}</div>`);
  }
  // ----- workflows: honeycomb of agents per project + the auto-built flow -----
  const hives = () => deriveHives(filtered(), openProjects().map(projLabel), ROSTER, Date.now());
  // A chosen project wins; otherwise the busiest project (hives are sorted busiest first), so live work is never hidden behind the open board.
  const pickHive = (hs: Hive[]) => hs.find((h) => h.project === hiveProj) ?? (hs[0]?.active ? hs[0] : undefined) ?? hs.find((h) => h.project === (board() ? projLabel(board()!.cwd) : "")) ?? hs[0];
  // Command Matrix: the header (project filter) is a patched panel; the canvas lives in a fixed host and is fed through matrix.set().
  function hiveBar() {
    const hs = hives(), crew = Object.values(crewView(hs, hiveProj)), act = crew.filter((m) => m.state === "running").length, wait = crew.filter((m) => m.state === "waiting").length;
    const chip = (v: string, label: string, n: number) => `<button class="gdMxChip${hiveProj === v ? " on" : ""}" data-hive="${esc(v)}">${esc(label)}${n ? `<i>${n}</i>` : ""}</button>`;
    return `<h3>Command Matrix</h3><span class="gdCount">${act} working${wait ? ` · ${wait} need${wait === 1 ? "s" : ""} you` : ""}</span><span class="grow"></span>
      ${chip("", "All projects", hs.reduce((n, h) => n + h.active, 0))}${hs.map((h) => chip(h.project, h.project, h.active)).join("")}`;
  }
  let recFor: typeof outcomes | null = null, rec: ReturnType<typeof crewRecord> = {};
  const record = () => (recFor === outcomes ? rec : (rec = crewRecord((recFor = outcomes))));  // outcomes is only ever reassigned, so the array identity is a safe cache key
  let qFor: typeof outcomes | null = null, quality: Quality[] = [], trend: Record<string, Trend> = {};
  function scoreboardPanel() { // same cache rule as record(): recompute only when the outcomes array was replaced
    if (qFor !== outcomes) { quality = qualityStats(outcomes); trend = qualityTrend(outcomes, Date.now()); qFor = outcomes; }
    return card("Agent scoreboard", `${quality.length} agent${quality.length === 1 ? "" : "s"}`, scoreboardHtml(quality, trend, esc));
  }
  function routingPanel() { const st = routingStats(outcomes as never); return card("Model routing", st.tasks ? `${st.tasks} task${st.tasks === 1 ? "" : "s"}` : "", routingStatsHtml(st, esc)); }
  const pushCrew = () => matrix?.set(crewView(hives(), hiveProj, record()), ago);
  function flowPanel() {
    const sel = pickHive(hives());
    if (!sel) return "";
    const f = deriveFlow(sel, filtered(), Date.now()), at = (id: string) => f.nodes.find((n) => n.id === id)!;
    const path = (a: string, b: string) => { const p = at(a), q = at(b), x1 = p.x + NODE_W, y1 = p.y + NODE_H / 2, x2 = q.x, y2 = q.y + NODE_H / 2, m = (x1 + x2) / 2; return `M${x1} ${y1}C${m} ${y1} ${m} ${y2} ${x2} ${y2}`; };
    const edges = f.edges.map((e) => `<path class="${e.live ? "live" : ""}" d="${path(e.from, e.to)}"/>`).join("");
    const nodes = f.nodes.map((n) => `<button class="gdFNode k-${n.kind} s-${n.state}" style="left:${n.x}px;top:${n.y}px;width:${NODE_W}px;height:${NODE_H}px"${n.cardId ? ` data-inspect="${esc(n.cardId)}"` : ""} title="${esc(`${n.label}\n${n.sub}`)}">${n.who ? sprite(PERSONA[n.who], n.state, 34) : "<i></i>"}<span class="t"><b>${esc(n.label)}</b><small>${esc(n.sub)}</small></span></button>`).join("");
    return card(`Flow · ${esc(sel.project)}`, "Built automatically from live state", `<div class="gdFlowWrap"><div class="gdFlowCanvas" style="width:${f.width}px;height:${f.height}px"><svg width="${f.width}" height="${f.height}" aria-hidden="true">${edges}</svg>${nodes}</div></div>
      <div class="gdBtns"><button class="gdBtn" data-act="lfexport" title="Save this flow as a Langflow JSON file you can import">${svg("ext", 14)} Export to Langflow</button></div>`);
  }
  async function exportFlow() {
    const sel = pickHive(hives()), home = await invoke<string>("home_dir").catch(() => "");
    if (!sel || !home) return ctx.showText("Export to Langflow", "Nothing to export: no project, or the home folder could not be read.");
    const path = `${home}/.paddock/flows/${sel.project.replace(/[^\w.-]+/g, "-")}.langflow.json`;
    const json = JSON.stringify(toLangflow(sel.project, deriveFlow(sel, filtered(), Date.now()), Date.now()), null, 2);
    await invoke("write_file", { path, text: json }).then(() => ctx.showText("Export to Langflow", `Saved ${path}\n\nIn Langflow: New Flow > Import, then pick this file. It imports as a map of notes (task, GIDEON, TRANSCRIBER, SAFO, DISPATCH, specialists, verify, SCRIBE, outcome); it does not run in Langflow.`))
      .catch((e) => ctx.showText("Export to Langflow", `Could not save ${path}: ${e}`));
  }
  function roster() {
    const crew = crewView(hives(), "", record());
    const pill: Record<string, [string, string]> = { running: ["run", "Active"], waiting: ["wait", "Needs you"], queued: ["", "Queued"], failed: ["bad", "Failed"], done: ["ok", "Done"], idle: ["dim", "Idle"] };
    const calm = ctx.settings().calmOverview !== false;
    const one = (p: (typeof PERSONAS)[number], compact: boolean) => {
      const m = crew[p.id], st = m?.state ?? "idle", on = st === "running" || st === "waiting", model = m?.model || personaModel(p, ROSTER), tag = m?.cardId ? "button" : "div", attr = m?.cardId ? ` data-inspect="${esc(m.cardId)}" title="Open details"` : "";
      if (compact) return `<${tag} class="gdAgent gdAgentRow${p.ghost ? " ghost" : ""}"${attr}>${sprite(p, st, 28)}<b>${esc(p.name)}</b><small class="gdRole">${esc(p.title)}</small><small class="mono mut">${esc(model || "none")}</small></${tag}>`;
      return `<${tag} class="gdAgent${on ? " on" : ""}${p.ghost ? " ghost" : ""}"${attr}>${calm && portrait(p.id === "standby" ? "standby" : p.id) ? `<span class="agPort sm" style="--a:${p.accent}"><img src="${portrait(p.id)}" alt="" loading="lazy" /></span>` : sprite(p, st, 40)}<div class="gdAgentText"><div class="top"><b>${esc(p.name)}</b><span class="gdPill ${pill[st][0]}">${pill[st][1]}</span></div><small class="gdRole">${esc(p.title)}</small><small class="gdDesc" title="${esc(p.usage)}">${esc(p.usage)}</small><small class="mut">Current task: ${esc(m?.task || "none")}</small><small class="mut">Model: ${esc(model || "none")}</small></div></${tag}>`;
    };
    const g = crew.gideon?.state ?? "idle";
    if (calm) {
      // Grouped by state: agents that are doing something get the full card, the rest are one line each.
      const gid = PERSONAS.find((p) => p.id === "gideon"), gm = crew.gideon;
      const others = PERSONAS.filter((p) => p.id !== "gideon"), st = (p: (typeof PERSONAS)[number]) => crew[p.id]?.state ?? "idle";
      const act = others.filter((p) => !p.ghost && st(p) !== "idle" && st(p) !== "done"), idle = others.filter((p) => !p.ghost && !act.includes(p)), stand = others.filter((p) => p.ghost);
      const grp = (title: string, list: (typeof PERSONAS)[number][], compact: boolean) => list.length ? `<div class="gdAgGroup"><h4>${title} <small>${list.length}</small></h4><div class="gdAgents${compact ? " rows" : ""}">${list.map((p) => one(p, compact)).join("")}</div></div>` : "";
      const head = `<div class="gdOrbHead">${orbHtml(gideonOrb(crew, voiceState()), 44)}<span><b>GIDEON</b> <small class="mut">${esc(pill[g]?.[1] ?? "Idle")}</small><br><small class="mut">${esc(gid?.title ?? "")} · ${esc((gm?.model || (gid ? personaModel(gid, ROSTER) : "")) || "no model")}${gm?.task ? ` · ${esc(gm.task)}` : ""}</small></span></div>`;
      return card("Agent Roster", `${others.filter((p) => !p.ghost).length + 1} agents + Standby`, head + grp("Working", act, false) + grp("Idle", idle, true) + grp("Standby", stand, true));
    }
    const rows = PERSONAS.map((p) => one(p, false));
    return card("Agent Roster", `${PERSONAS.filter((p) => !p.ghost).length} agents + Standby`, `<div class="gdOrbHead">${orbHtml(gideonOrb(crew, voiceState()), 44)}<span><b>GIDEON</b> <small class="mut">${esc(pill[g]?.[1] ?? "Idle")}</small></span></div><div class="gdAgents">${rows.join("")}</div>`);
  }
  function auditPanel(full: boolean) {
    const rows = audit(), shown = rows.slice(0, full ? 150 : 8);
    return card("Recent Audit Events", rows.length ? `${Math.min(rows.length, full ? 150 : 8)} recent` : "", rows.length ? `<div class="gdAudit">${shown.map((r) => `<div class="gdEv"><span class="gdDot ${r.tone}"></span><time>${hm(r.at)}</time><div><b>${esc(r.text)}</b>${r.sub ? `<small>${esc(r.sub)}</small>` : ""}</div></div>`).join("")}</div>${full ? "" : '<button class="gdLink" data-nav="activity">View all logs ' + svg("chev", 12) + "</button>"}` : empty("No events yet"));
  }
  function approval() {
    const n = needing().filter((x) => !dismissed.has(x.id));
    if (!n.length) return "";
    const f = n[0];
    return `<button class="gdX" data-act="dismiss" data-id="${esc(f.id)}" title="Dismiss">${svg("close", 14)}</button><h3>${svg("alert", 16)} Approval Required${n.length > 1 ? ` <span class="gdCount">+${n.length - 1} more</span>` : ""}</h3>
      <p><b>${esc(f.who)}</b> ${esc(f.what)}</p><div class="gdBtns"><button data-go="${esc(f.id)}">Open</button></div>`;
  }
  function banner() {
    const ph = phase(), e = elapsed();
    if ((ph !== "low" && ph !== "handoff" && ph !== "over") || dismissed.has("banner:" + ph)) return "";
    const close = `<button class="gdX2" data-act="dismiss" data-id="banner:${ph}" title="Close" aria-label="Close">${svg("close", 14)}</button>`;
    const mins = Math.max(0, Math.ceil((SESSION - e) / 60000));
    const low = `<div class="gdBanLow">${svg("clock", 22)}<div><b>${ph === "over" ? "Session time is up" : "Session Time Low"}</b><small>${ph === "over" ? "The 4-hour session has ended." : `You have ${mins} minute${mins === 1 ? "" : "s"} remaining in this 4-hour session.`}</small></div></div>`;
    if (ph === "low") return low + close;
    const cur = tasks().find((t) => t.status === "Running" || t.status === "Waiting for approval");
    return low + `<div class="gdBanHand"><div>${svg("doc", 20)}</div><div class="grow"><b>Handoff Summary</b><small>Current task: ${esc(cur ? `${cur.title} (${cur.status.toLowerCase()})` : "none running")}</small><small>Next step: read HANDOFF.md, then continue in a new session.</small></div><button data-act="handoff">View HANDOFF.md ${svg("ext", 13)}</button></div>` + close;
  }
  function knowledge() {
    const vault = String(ctx.settings().vaultPath ?? "").trim();
    if (!vault) return card("Notes", "", richEmpty("folder", "Vault not configured", "Set the Obsidian vault folder in Settings to browse GIDEON's notes here.", '<button class="gdBtn primary" data-act="opensettings">Open Settings</button>'));
    if (notes === undefined || notesFor !== vault) return card("Notes", "", empty("Loading notes…"));
    if (notes === "none") return card("Notes", "", richEmpty("doc", "No notes yet", "Nothing under Gideon/ in this vault."));
    return card("Notes", `${notes.length} note${notes.length === 1 ? "" : "s"}`, `<div class="gdTable">${notes.map((f, i) => `<button class="gdTr gdFlow gdRow" data-note="${i}"><span class="gdCell"><b>${esc(f.replace(/\.md$/i, ""))}</b><small>Gideon/${esc(f)}</small></span><span class="mut">${svg("chev", 14)}</span></button>`).join("")}</div>`);
  }
  const neuralProjects = () => openProjects().filter(Boolean);
  const neuralProject = () => { const ps = neuralProjects(), want = ui().neuralProject; return want && ps.includes(want) ? want : board()?.cwd && ps.includes(board()!.cwd) ? board()!.cwd : ps[0] ?? ""; };
  function neuralBar() {
    const ps = neuralProjects(), cur = neuralProject(), got = nGraphs.get(cur);
    if (!ps.length) return `<h3>Neural map</h3>`;
    const st = got ? `${got.g.nodes.length} neurons · ${got.g.stats.links} links · ${got.g.stats.similar} similar` : (nLoading.has(cur) || nStatus.startsWith("Could not") ? nStatus : "") || "Not mapped yet";
    const key = (c: string, l: string) => `<span class="gdNKey"><i style="background:${c}"></i>${l}</span>`;
    return `<h3>Neural map</h3><label class="gdFilter">Project<select data-nproj>${ps.map((c) => `<option value="${esc(c)}" ${c === cur ? "selected" : ""}>${esc(projLabel(c))}</option>`).join("")}</select></label>
      <span class="gdCount">${esc(st)}</span><span class="grow"></span>
      ${key("#ffc460", "Vault")}${key("#ffe8c8", "Docs")}${key("#3ee2ce", "Code")}${key("#ff705c", "Tests")}<span class="gdNKey mut">bright = real links, faint = similar topics</span>
      <button class="gdMini" data-act="nfit" title="Fit the whole map (or double-click it)">Fit</button><button class="gdMini" data-act="nrescan" title="Read the project again">Rescan</button>`;
  }
  async function showGraph() {
    const cwd = neuralProject(), got = nGraphs.get(cwd);
    if (got) return void neural?.set(got.g, projLabel(cwd));
    neural?.set(null);
    if (!cwd || nLoading.has(cwd)) return;
    nStatus = "";
    nLoading.add(cwd);
    try {
      const built = await buildFor(cwd);
      nGraphs.set(cwd, built);
      nStatus = "";
      if (neuralProject() === cwd) neural?.set(built.g, projLabel(cwd));
    } catch (e) { nStatus = `Could not map: ${String(e).slice(0, 120)}`; }
    finally { nLoading.delete(cwd); refresh(); }
  }
  // Reads the project's docs and code plus the vault notes that belong to it. Capped so a huge repo stays responsive.
  async function buildFor(cwd: string) {
    const exts = new Set(["md", ...CODE_EXT]), say = (t: string) => { nStatus = t; patchNeuralBar(); };
    say("Listing files…");
    const own = (await invoke<string[]>("list_files", { root: cwd, ext: "*" }).catch(() => [] as string[]))
      .filter((f) => exts.has((f.split(".").pop() ?? "").toLowerCase()) && !/(^|\/)(build|out|coverage|vendor|\.?venv|gen)\//i.test(f) && !/\.min\.js$|\.d\.ts$/i.test(f))
      .sort((a, b) => Number(!a.endsWith(".md")) - Number(!b.endsWith(".md")) || a.split("/").length - b.split("/").length).slice(0, 700);
    const vault = String(ctx.settings().vaultPath ?? "").trim();
    const vnotes = vault ? (await invoke<string[]>("list_files", { root: `${vault}/Gideon`, ext: "md" }).catch(() => [] as string[])).slice(0, 400) : [];
    const files: NFile[] = [], abs: string[] = [], names: string[] = [projLabel(cwd), cwd.split(/[\\/]/).filter(Boolean).pop() ?? ""];
    let done = 0;
    const read = async (jobs: { rel: string; abs: string; vault: boolean }[]) => Promise.all(Array.from({ length: 8 }, async () => {
      for (let j = jobs.shift(); j; j = jobs.shift()) {
        const text = (await invoke<string>("read_text", { path: j.abs }).catch(() => "")).slice(0, 60000);
        if (++done % 25 === 0) say(`Reading ${done} of ${own.length + vnotes.length}…`);
        if (j.vault && !vaultNoteFor(names, j.rel.slice(6), text)) continue;
        files.push({ path: j.rel, text, vault: j.vault }); abs.push(j.abs);
      }
    }));
    await read(own.map((f) => ({ rel: f, abs: `${cwd}/${f}`, vault: false })));
    // A vault note belongs here if it names the project, its folder, or the README title (e.g. "Codename-Gideon" also matches "Gideon").
    const title = files.find((f) => /^readme\.md$/i.test(f.path))?.text.match(/^#\s+(.+)$/m)?.[1].trim() ?? "";
    if (title) names.push(title, ...title.split(/[-_:\s]+/).filter((w) => w.length >= 4));
    await read(vnotes.map((f) => ({ rel: `vault/${f}`, abs: `${vault}/Gideon/${f}`, vault: true })));
    say("Wiring synapses…");
    const order = files.map((_, i) => i).sort((a, b) => files[a].path.localeCompare(files[b].path));
    const g = buildGraph(order.map((i) => files[i]));
    return { g, abs: g.nodes.map((n) => abs[order[n.id]]), at: Date.now() };
  }
  const patchNeuralBar = () => { const e = root.querySelector<HTMLElement>('[data-panel="neuralBar"]'); if (e) patch(e, neuralBar()); };
  async function openNeuron(n: { id: number; path: string }) {
    const got = nGraphs.get(neuralProject()), path = got?.abs[n.id];
    if (!path) return;
    ctx.showText(n.path, await invoke<string>("read_text", { path }).catch(() => `Cannot read ${n.path}.`));
  }
  function sprint() {
    const inp = snapshot(), cols = deriveBoard(inp), m = metrics(inp, cols), ph = phase();
    const chip = (l: string, v: string, cls = "") => `<span class="gdSp ${cls}"><small>${l}</small><b>${esc(v)}</b></span>`;
    const sess = ph === "none" ? "No session started" : `${fmtAge(elapsed())} of 04:00`;
    return `<button class="gdSprint" data-nav="agile" title="Open the agile board"><span class="gdSpHead">${svg("agile", 16)}<b>Sprint</b><small>${esc(sess)}</small></span>
      ${chip("WIP", String(m.wip))}${chip("Needs you", String(m.needs), m.needs ? "wait" : "")}${chip("Done this session", m.doneInSession === null ? "No session started" : String(m.doneInSession))}
      ${chip("Review pass rate", m.reviewPass)}${chip("Tokens", m.tokens === null ? "Unknown" : m.tokens.toLocaleString("en-US"))}
      <span class="gdSpCols">${cols.map((c) => `<i title="${c.title}">${c.title} <b>${c.cards.length}</b></i>`).join("")}</span></button>`;
  }
  const greeting = () => { const h = new Date().getHours(); return `Good ${h < 5 ? "evening" : h < 12 ? "morning" : h < 18 ? "afternoon" : "evening"}. What should we work on?`; };
  const CHIPS: [string, string, string][] = [["doc", "Plan a feature", "Plan only: "], ["agile", "Review recent changes", "Review the latest changes in this project and list problems by severity."], ["pulse", "Fix a bug", "Find and fix this bug: "], ["knowledge", "Summarise the project", "Summarise this project: structure, state and what is next."]];
  const chips = () => CHIPS.map(([i, l, t]) => `<button class="gdChipB" data-act="chip" data-t="${esc(t)}">${svg(i, 14)}${esc(l)}</button>`).join("");
  /** Calm overview: one status row (GIDEON, needs you, running, usage) and lists only when they have something in them. Settings > "Calm overview" turns it off. */
  function homeCalm() {
    const ts = tasks(), run = ts.filter((t) => t.status === "Running"), need = needing(), busy = run[0] ?? ts.find((t) => t.status === "Waiting for approval"), done = ts.filter((t) => t.status === "Completed").slice(0, 3), inp = snapshot(), m = metrics(inp, deriveBoard(inp));
    const cell = (cls: string, label: string, value: string, sub: string, extra = "") => `<div class="gdSC ${cls}"><small>${label}</small><b>${value}</b><span class="mut">${sub}</span>${extra}</div>`;
    const row = (t: Task) => `<button class="gdHRow" data-go="${esc(t.id)}"><i class="gdDot ${t.status === "Running" ? "run" : t.status === "Waiting for approval" ? "wait" : "ok"}"></i><span>${esc(t.title)}</span><small>${esc(ago(t.at))}</small></button>`;
    const list = (title: string, rows: string) => `<div class="gdSL"><h4>${title}</h4>${rows}</div>`;
    const usage = uAt ? cell("", "Usage today", `${esc(kTok(claudeToday().fresh))} <small class="mut">tokens</small>`, `${esc(usd(claudeToday()))} estimate`, `<button class="gdLink" data-nav="usage">Details</button>`)
      : cell("dim", "Usage today", uFail ? "Not available" : "Scanning…", `Session tokens: ${m.tokens === null ? "unknown" : m.tokens.toLocaleString("en-US")}`);
    return `<section class="gdHC calm"><div class="gdSR">`
      + cell(busy ? (busy.status === "Running" ? "run" : "wait") : "", "GIDEON", busy ? (busy.status === "Running" ? "Working" : "Waiting for you") : "Idle", busy ? esc(busy.title) : "Ready for the next task", busy ? `<button class="gdLink" data-go="${esc(busy.id)}">Open</button>` : "")
      + cell(need.length ? "wait" : "", "Needs you", need.length ? String(need.length) : "None", need.length ? esc(need[0].who) : "Nothing is waiting on a decision", need.length ? `<button class="gdLink" data-go="${esc(need[0].id)}">Review</button>` : "")
      + cell(run.length ? "run" : "", "Running", String(run.length), run.length ? esc(run[0].title) : "No agents running")
      + usage + `</div>`
      + (run.length || done.length ? `<div class="gdSLs">${run.length ? list(`Running now · ${run.length}`, run.slice(0, 4).map(row).join("")) : ""}${done.length ? list("Recent work", done.map(row).join("")) : ""}</div>` : "")
      + `</section>`;
  }
  function homeCards() {
    if (ctx.settings().calmOverview !== false) return homeCalm();
    const ts = tasks(), run = ts.filter((t) => t.status === "Running"), need = needing(), busy = run[0] ?? ts.find((t) => t.status === "Waiting for approval"), done = ts.filter((t) => t.status === "Completed").slice(0, 3), inp = snapshot(), m = metrics(inp, deriveBoard(inp));
    const hc = (cls: string, icon: string, title: string, body: string) => `<section class="gdHC ${cls}"><h4>${svg(icon, 15)}${title}</h4>${body}</section>`;
    const row = (t: Task) => `<button class="gdHRow" data-go="${esc(t.id)}"><i class="gdDot ${t.status === "Running" ? "run" : t.status === "Waiting for approval" ? "wait" : "ok"}"></i><span>${esc(t.title)}</span><small>${esc(ago(t.at))}</small></button>`;
    return hc("g", "agents", "GIDEON", busy ? `<p class="gdBig">${busy.status === "Running" ? "Working" : "Waiting for you"}</p><p class="mut">${esc(busy.title)}</p><button class="gdBtn" data-go="${esc(busy.id)}">Open</button>` : `<p class="gdBig">Idle</p><p class="mut">Ready for the next task.</p><button class="gdBtn primary" data-act="focus">New task</button>`)
      + hc(need.length ? "n" : "", "alert", "Needs you", need.length ? `<p class="gdBig">${need.length}</p><p class="mut">${esc(need[0].who)}</p><button class="gdBtn primary" data-go="${esc(need[0].id)}">Review</button>` : `<p class="gdBig">All clear</p><p class="mut">Nothing is waiting on a decision.</p>`)
      + hc("", "pulse", `Running now · ${run.length}`, run.length ? run.slice(0, 4).map(row).join("") : `<p class="mut">No agents running.</p>`)
      + hc("", "check", "Recent work", done.length ? done.map(row).join("") : `<p class="mut">Finished work shows here.</p>`)
      + hc("", "usage", "Usage today", uAt ? `<p class="gdBig">${esc(kTok(claudeToday().fresh))} <small class="mut">tokens</small></p><p class="mut">${esc(usd(claudeToday()))} (estimate) · session ${m.tokens === null ? "unknown" : m.tokens.toLocaleString("en-US")}</p><button class="gdBtn" data-nav="usage">Open usage</button>` : `<p class="gdBig">${uFail ? "Unavailable" : "Scanning…"}</p><p class="mut">Session tokens: ${m.tokens === null ? "unknown" : m.tokens.toLocaleString("en-US")}</p>`);
  }
  const filtered = () => agileCols().flatMap((c) => c.cards);
  function agileBar() {
    const all = filtered(), projs = [...new Set(all.map((c) => c.project).filter(Boolean))], ags = [...new Set(all.map((c) => c.exec?.agent ?? c.agent).filter(Boolean))];
    const mods = [...new Set(all.flatMap((c) => c.exec?.models ?? (c.model ? [c.model] : [])).map(shortModel).filter(Boolean))];
    const sel = (name: string, label: string, opts: string[], v: string, lab?: (o: string) => string) => `<label class="gdFilter">${label}<select data-filter="${name}"><option value="">All</option>${opts.map((o) => `<option value="${esc(o)}" ${o === v ? "selected" : ""}>${esc(lab ? lab(o) : o)}</option>`).join("")}</select></label>`;
    return `<div class="gdBar"><div class="gdTabs"><button data-act="view" data-v="kanban" class="${view === "kanban" ? "on" : ""}">${svg("agile", 14)} Kanban</button><button data-act="view" data-v="table" class="${view === "table" ? "on" : ""}">${svg("activity", 14)} Table</button></div>
      <button class="gdSummary" data-act="view" data-v="${view === "table" ? "kanban" : "table"}" title="Toggle the table view">${svg("hex", 14)} ${esc(agentSummary(all))}</button><span class="grow"></span>
      ${sel("proj", "Project", projs, fProj)}${sel("agent", "Agent", ags, fAgent)}${sel("model", "Model", mods, fModel)}${sel("state", "State", ["running", "queued", "waiting", "completed", "failed", "cancelled", "exited"], fState, (o) => EXEC_LABEL[o as ExecState])}
      ${page === "project" ? `<button class="gdBtn primary" data-act="addcard">${svg("plus", 14)} New card</button>` : ""}</div>`;
  }
  const STATE_ICON: Record<ExecState, string> = { running: "pulse", queued: "clock", waiting: "hand", completed: "check", failed: "fail", cancelled: "ban", exited: "exit" };
  const stateHtml = (s: ExecState) => `<span class="gdSt ${s}">${svg(STATE_ICON[s], 13)}<span>${EXEC_LABEL[s]}</span></span>`;
  const modelBadge = (models: string[], one: string) => { const m = one || models[0] || "", n = Math.max(0, models.length - 1); return m ? `<code class="gdModel" title="${esc(models.join(", ") || m)}">${esc(shortModel(m))}${n ? ` +${n}` : ""}</code>` : '<code class="gdModel dim">model unknown</code>'; };
  function cardHtml(c: Card) {
    const e = c.exec, src = c.source.toLowerCase();
    const av = (n: string) => `<i class="gdAv src-${src}" aria-hidden="true">${esc((n || "?").trim().charAt(0).toUpperCase())}</i>`;
    const agentRow = e ? `<button class="gdAgentRow" data-inspect="${esc(c.id)}" title="Open details">${av(e.agent)}<b>${esc(e.agent || "Unknown")}</b>${modelBadge(e.models, e.model)}</button>`
      : c.owner ? `<div class="gdOwner">Owner: ${esc(c.owner)}${c.agent && c.agent !== "auto" ? `<small class="mut"> · assignee ${esc(c.agent)}</small>` : ""}</div>`
      : c.source === "Backlog" && !c.sent ? `<div class="gdOwner mut">Not assigned yet</div>`
      : `<div class="gdAgentRow static">${av(c.agent)}<b>${esc(c.agent || "Unknown")}</b>${modelBadge(c.model ? [c.model] : [], c.model)}</div>`;
    const multi = e && e.agents.length > 1 ? `<small class="mut" title="${esc(e.agents.join(", "))}">Agents: ${esc(e.agents.join(" + "))}</small><small class="mut">${e.running} running · ${e.done} done</small>` : "";
    const exec = e ? `<button class="gdExec ${e.state}" data-inspect="${esc(c.id)}" title="Open details">${stateHtml(e.state)}${e.activity ? `<span class="act">${esc(e.activity)}</span>` : ""}<time>${execElapsed(e, Date.now())}</time></button>` : "";
    const prog = e?.progress ? `<div class="gdProg" role="progressbar" aria-valuenow="${e.progress.pct}" aria-valuemin="0" aria-valuemax="100"><i style="width:${e.progress.pct}%"></i></div><small class="mut">${esc(e.progress.label)}</small>` : "";
    const move = c.url && c.nodeId ? `<button data-act="toclaude" data-id="${esc(c.nodeId)}" title="Add this session to the Claude desktop app's sidebar and continue it there">Move to Claude app</button>` : "";
    const thread = (c.url ? `<button data-url="${esc(c.url)}">Open thread</button>` : "") + move;
    const acts = c.backlogId
      ? thread + (c.col === "backlog" ? `<button data-act="runcard" data-id="${esc(c.backlogId)}">Run</button><button data-act="plancard" data-id="${esc(c.backlogId)}">Plan</button>` : "") +
        `<button data-act="editcard" data-id="${esc(c.backlogId)}">Edit</button>` + (c.nodeId ? `<button data-go="${esc(c.nodeId)}">Open</button>` : "") + `<button class="del" title="Delete" aria-label="Delete" data-act="delcard" data-id="${esc(c.backlogId)}">${svg("trash", 13)}</button>`
      : (c.nodeId ? `<button data-go="${esc(c.nodeId)}">Open</button>` : "") + thread;
    return `<article class="gdK${c.fail ? " bad" : ""}" ${c.draggable ? `draggable="true" data-drag="${esc(c.id)}"` : ""}><i class="gdBar2 src-${src}"></i>
      <div class="gdKTop">${c.priority ? `<span class="gdChip pr ${esc(c.priority.toLowerCase())}">${esc(c.priority)}</span>` : ""}${c.phase ? `<span class="gdChip ph-${c.phase.toLowerCase()}" title="${c.moved ? "Moved here by you" : "Status from live data"}">${c.phase.replace("_", " ")}</span>` : ""}<span class="grow"></span><small title="Age">${fmtAge(Date.now() - c.at)}</small></div>
      <b class="gdKTitle">${esc(c.title)}</b>${c.detail ? `<small>${esc(c.detail)}</small>` : ""}${agentRow}${multi}${exec}${prog}
      <small class="mut gdKFoot">${esc(c.project || "Any project")} · ${c.source}</small>${acts ? `<div class="gdKActs">${acts}</div>` : ""}</article>`;
  }
  function tablePanel() {
    const rows = filtered().filter((c) => c.exec && passes(c)).sort((a, b) => b.at - a.at);
    if (!rows.length) return empty("No agent executions yet");
    return `<div class="gdTable gdAgTable"><div class="gdTr gdTh gdAg"><span>Task</span><span>Agent</span><span>Model</span><span>State</span><span>Activity</span><span>Elapsed</span><span>Project</span></div>
      ${rows.map((c) => { const e = c.exec!; return `<button class="gdTr gdAg gdRow" data-inspect="${esc(c.id)}"><span class="gdCell"><b>${esc(c.title)}</b><small>${c.source}</small></span><span>${svg("hex", 13)} ${esc(e.agent)}</span><span>${modelBadge(e.models, e.model)}</span>${stateHtml(e.state)}<span class="mut">${esc(e.activity || "—")}</span><span class="mut mono">${execElapsed(e, Date.now())}</span><span class="mut">${esc(c.project || "Any project")}</span></button>`; }).join("")}</div>`;
  }
  const hmClock = (t?: number) => { if (!t) return "Unknown"; const d = new Date(t); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
  function inspector() {
    const c = inspId ? filtered().find((x) => x.id === inspId) : undefined;
    if (!c || !c.exec) return "";
    const e = c.exec, row = (k: string, v: string) => `<div class="gdIRow"><small>${k}</small><span>${v}</span></div>`;
    const evs = c.nodeId ? ctx.events().filter((x) => x.node === c.nodeId).slice(0, 20) : [];
    const subs = e.subs.length ? `<h4>Sub-agents</h4>${e.subs.map((s) => `<div class="gdISub"><div class="top"><b>${esc(s.type)}</b>${modelBadge([], s.model)}${stateHtml(s.status === "done" ? "completed" : "running")}</div><small class="mut">${esc(s.description.slice(0, 140))}</small><small class="mut">${esc(toolSummary(s.tools))}${s.tokens ? ` · ${s.tokens.toLocaleString("en-US")} tokens` : ""}</small></div>`).join("")}` : "";
    const stages = e.stages.length ? `<h4>Pipeline stages</h4>${e.stages.map((s) => `<div class="gdIStage"><span class="gdDot ${s.state === "done" ? "ok" : s.state === "running" ? "run" : s.state === "failed" ? "bad" : ""}"></span><b>${esc(s.label)}</b>${modelBadge([], s.model)}<small class="mut">${s.state}${s.verdict ? ` · ${esc(s.verdict)}` : ""}</small></div>`).join("")}` : "";
    const outs = e.subs.filter((s) => s.result).map((s) => `<div class="gdIOut"><small class="mut">${esc(s.type)}</small><p>${esc(s.result!.replace(/\s+/g, " ").slice(0, 300))}</p></div>`).join("");
    const ctl = [c.url ? `<button data-url="${esc(c.url)}">Open thread</button>` : "", c.url && c.nodeId ? `<button data-act="toclaude" data-id="${esc(c.nodeId)}">Move to Claude app</button>` : "", c.nodeId ? `<button data-go="${esc(c.nodeId)}">${e.kind === "pipeline" ? "Open pipeline" : "Open console"}</button>` : "", e.stoppable && c.nodeId ? `<button data-act="stopnode" data-id="${esc(c.nodeId)}">Stop</button>` : "",
      c.backlogId && c.col === "backlog" ? `<button data-act="runcard" data-id="${esc(c.backlogId)}">Run</button><button data-act="plancard" data-id="${esc(c.backlogId)}">Plan first</button>` : ""].join("");
    return `<header class="gdIHead"><span>${svg("hex", 16)}</span><b>${esc(e.agent)}</b><span class="grow"></span><button class="gdX2" data-act="closeinsp" title="Close" aria-label="Close">${svg("close", 14)}</button></header>
      <small class="mut">${esc(c.title)}</small>
      <h4>Agent</h4>${row("Role", esc(e.kind === "mission" ? "Orchestrator" : e.kind === "pipeline" ? "Review pipeline" : e.kind === "worker" ? "Worker / sub-agent" : e.kind === "console" ? "Console agent" : e.kind === "external" ? "Claude project thread" : "Assigned"))}${row("Status", stateHtml(e.state))}
      ${row("Current model", esc(e.model || "Unknown"))}${row("Models used", esc(e.models.join(", ") || "Unknown"))}
      <h4>Execution</h4>${row("Started", hmClock(e.startedAt))}${row("Elapsed", execElapsed(e, Date.now()))}${row("Activity", esc(e.activity || "—"))}${e.progress ? row("Progress", esc(e.progress.label)) : ""}${e.tokens ? row("Tokens", e.tokens.toLocaleString("en-US")) : ""}
      ${subs}${stages}
      <h4>Events</h4>${evs.length ? evs.map((x) => `<div class="gdIEv"><time>${hmClock(x.at)}</time><span>${esc(x.text)}</span></div>`).join("") : '<div class="gdEmpty">No events for this item</div>'}
      ${outs ? `<h4>Outputs</h4>${outs}` : ""}${ctl ? `<div class="gdBtns gdICtl">${ctl}</div>` : ""}`;
  }
  const colPanel = (id: string, head: boolean) => {
    const col = agileCols().find((x) => x.id === id)!, cs = col.cards.filter(passes);
    const EMPTY: Record<string, string> = { backlog: "Add a card, or drag one here", progress: "No agents working", needs: "Nothing needs a decision", review: "Nothing in review", done: "Nothing finished yet" };
    return head ? `<i class="gdColDot"></i><h3>${col.title}</h3><span class="gdCount">${cs.length}</span>` : cs.length ? cs.map(cardHtml).join("") : `<div class="gdColEmpty">${svg(id === "done" ? "check" : id === "needs" ? "hand" : "agile", 18)}<span>${EMPTY[id]}</span></div>`;
  };
  const panel = (name: string) => name === "chips" ? chips() : name === "homeCards" ? homeCards() : name.startsWith("col:") ? colPanel(name.slice(4), false) : name.startsWith("colh:") ? colPanel(name.slice(5), true) : name === "sprint" ? sprint() : name === "agileBar" ? agileBar() : name === "agileTable" ? tablePanel() : name === "neuralBar" ? neuralBar() : name === "tasksBar" ? tasksBar() : name === "tasksList" ? tasksList() : name === "procBar" ? procBar() : name === "procList" ? procList() : name === "budget" ? budgetCard() : name === "providers" ? providerCards() : name === "knowHead" ? knowHead() : name === "memBar" ? memBar() : name === "memList" ? memList() : name === "activityBar" ? activityBar() : name === "activityList" ? activityList() : name === "insp" ? inspector() : panel2(name);
  const panel2 = (name: string) => (({ projNav, shellNav, shellFoot, projHead, projArch, crumb, status: statusCells, pHead, pGideon, pOverview, pQueue, pThreads, pFilesPanel, pLangflow, pSettings, chatlog: () => chatLog(), dockLog: () => chatLog(""), dockApr, queue: () => queue(false), queueFull: () => queue(true), models, assurance: assurancePanel, scoreboard: scoreboardPanel, routing: routingPanel, usageClaude, usagePeriods, usageModels, usageDaily, workflows, wfRuns: () => wfRunsPanel(page === "project" ? projCwd : ""), roster, audit: () => auditPanel(false), auditFull: () => auditPanel(true), hiveBar, flow: flowPanel, knowledge, approval, banner, topbar }) as Record<string, () => string>)[name]?.() ?? "";

  function projHead() {
    return `<div class="gdPHead"><small>Projects</small><span class="grow"></span><button data-act="pnew" title="New project">+</button><button data-act="popen" title="Open an existing folder">${svg("doc", 13)}</button></div>`;
  }
  function projRows() {
    const live = ctx.live();
    const dot = (cwd: string) => { const st = projBoards(cwd).flatMap((b) => b.nodes).map((n) => live.get(n.id)?.status); return st.includes("needs") ? "wait" : st.includes("working") ? "run" : ""; };
    return openProjects().map((c) => `<button class="gdPRow${page === "project" && projCwd === c ? " on" : ""}" data-proj="${esc(c)}" title="${esc(c)}"><i class="gdDot ${dot(c)}"></i><span>${esc(projLabel(c))}</span></button>`).join("");
  }
  function projArch() {
    const arch = archivedProjects();
    const list = showArchived ? arch.map((c) => `<div class="gdPArch"><span title="${esc(c)}">${esc(projLabel(c))}</span><button class="gdMini" data-act="prestore" data-cwd="${esc(c)}">Restore</button></div>`).join("") +
      removedList.map((f) => `<div class="gdPArch"><span title="Removed: a copy kept in .paddock/removed">${esc(f.replace(/\.json$/, ""))}</span><button class="gdMini" data-act="punremove" data-file="${esc(f)}">Bring back</button></div>`).join("") + (arch.length || removedList.length ? "" : `<small class="gdPNone">Nothing archived</small>`) : "";
    return `<button class="gdPToggle" data-act="parchived">${showArchived ? "Hide archived" : `Archived${arch.length ? ` (${arch.length})` : ""}`}</button>${list}`;
  }
  // ----- projects: the list in the left nav, and each project's own tabbed page -----
  const projNav = () => projHead() + projRows() + projArch();
  // ----- the single sidebar of the new layout (#shell): same list as the palette and the number keys -----
  /** Which item is lit: the command center's page, or Boards when the canvas or the projects home is showing. */
  const navOn = (): string => root.hidden ? "boards" : page;
  const shellBtn = (n: { id: NavId; label: string }) => {
    const on = navOn() === n.id, k = digitFor(n.id);
    return `<button data-nav="${n.id}" class="${on ? "on" : ""}"${on ? ' aria-current="page"' : ""} title="${esc(n.label)}${k ? ` (${k})` : ""}">${svg(n.id, 18)}<span class="shLabel">${esc(n.label)}</span><i class="gdBadge" data-badge="${n.id}" hidden></i>${k ? `<kbd>${k}</kbd>` : ""}</button>`;
  };
  function shellNav() {
    let group = "";
    return NAV_ITEMS.map((n) => { const head = n.group && n.group !== group ? `<div class="shGroup">${esc(n.group)}</div>` : ""; group = n.group; return head + shellBtn(n); }).join("");
  }
  const shellFoot = () => shellBtn(NAV_SETTINGS);
  /** Where you are, for the top bar: "Gideon / Agile", or the project's name on its own page. */
  const crumb = () => `<span>Gideon</span><span class="crSep">/</span><b>${esc(page === "project" ? projLabel(projCwd) : label(page as NavId))}</b>`;
  const pStat = (l: string, v: string, cls = "") => `<span class="gdSp ${cls}"><small>${esc(l)}</small><b>${esc(v)}</b></span>`;
  function pHead() {
    const c = projCwd;
    return `<div class="gdPTitle"><h1 class="gdH1">${esc(projLabel(c))}</h1><small class="mono" title="${esc(c)}">${esc(c)}${projBranch ? ` · ⑂ ${esc(projBranch)}` : ""}${ctx.state().archived?.includes(c) ? " · Archived" : ""}</small></div>`;
  }
  function pGideon() {
    const v = ctx.mission(projCwd)?.view() ?? { tone: "dim", text: "GIDEON is not started", actions: ["start"] as const };
    const B: Record<string, string> = { start: `<button class="gdBtn" data-act="gstart">Start GIDEON</button>`, continue: `<button class="gdBtn primary" data-act="gcontinue">Continue from handoff</button>`,
      console: `<button class="gdBtn" data-act="gconsole">Open console</button>`, trust: `<button class="gdBtn primary" data-act="gtrust" title="Answers Claude Code's folder trust question for this project, now and later">Trust this folder</button>` };
    return `<div class="gdGideon"><span class="gdPill ${esc(v.tone)}">${esc(v.text)}</span><span class="grow"></span>${v.actions.map((a) => B[a]).join("")}</div>`;
  }
  function pOverview() {
    const live = ctx.live(), boards = projBoards(), nodes = boards.flatMap((b) => b.nodes), cons = nodes.filter((n) => n.kind === "console" || n.kind === "mission" || n.kind === "pipeline");
    const count = (s: string) => cons.filter((n) => live.get(n.id)?.status === s).length, open = cardsStore().filter((k) => boards.some((b) => b.id === k.project) && k.status !== "done").length;
    const ws = boards.map((b) => `<div class="gdPWs"><b>${esc(b.ws ?? "Workspace 1")}</b><small class="mut">${b.nodes.length} item${b.nodes.length === 1 ? "" : "s"}</small><span class="grow"></span><button data-act="pboard" data-id="${esc(b.id)}">Open</button>${boards.length > 1 ? `<button class="del" data-act="pclosews" data-id="${esc(b.id)}" title="Close this workspace (asks first, keeps a copy)">${svg("trash", 13)}</button>` : ""}</div>`).join("");
    return `<div class="gdSprint gdPStats">${pStat("Workspaces", String(boards.length))}${pStat("Agents", String(cons.length))}${pStat("Working", String(count("working")))}${pStat("Need you", String(count("needs")), count("needs") ? "wait" : "")}${pStat("Open cards", String(open))}</div>
      <section class="gdCard">${card("Workspaces", "", ws)}<div class="gdBtns"><button class="gdBtn" data-act="pws">+ New workspace</button></div></section>`;
  }
  function pQueue() {
    const ids = new Set(projBoards().flatMap((b) => b.nodes.map((n) => n.id))), ts = tasks().filter((t) => ids.has(t.id));
    return ts.length ? card("Recent work", `${ts.length}`, `<div class="gdTable">${ts.slice(0, 8).map((t) => `<button class="gdTr gdTasks gdRow" data-go="${esc(t.id)}"><span class="gdCell"><b>${esc(t.title)}</b><small>${esc(t.sub)}</small></span>${pill(t.status)}<span>${esc(t.agent)}</span><span class="mut">${esc(ago(t.at))}</span><span class="mut">${svg("chev", 14)}</span></button>`).join("")}</div>`) : card("Recent work", "", empty("Nothing has run in this project yet. Ask GIDEON for something in the Chat tab.", '<button class="gdBtn primary" data-ptab="chat">Open chat</button>'));
  }
  function pThreads() {
    const live = ctx.live(), rows = projBoards().flatMap((b) => b.nodes.filter((n) => n.kind === "console" || n.kind === "mission" || n.kind === "pipeline").map((n) => {
      const L = live.get(n.id), st = L?.status === "needs" ? ["wait", "Needs you"] : L?.status === "working" ? ["run", "Working"] : L?.running ? ["ok", "Idle"] : ["dim", "Stopped"];
      return `<div class="gdTr gdPThread"><span class="gdCell"><b>${esc(n.title)}</b><small>${esc(b.ws ?? "Workspace 1")} · ${esc(n.kind === "console" ? ctx.agentName(n.agent) : n.kind)}</small></span><span class="gdPill ${st[0]}">${st[1]}</span><span class="gdKActs">${n.threadUrl ? `<button data-url="${esc(n.threadUrl)}">Open thread</button><button data-act="toclaude" data-id="${esc(n.id)}">Move to Claude app</button>` : ""}<button data-go="${esc(n.id)}">Open</button></span></div>`;
    }));
    return card("Threads", rows.length ? String(rows.length) : "", rows.length ? `<div class="gdTable">${rows.join("")}</div>` : empty("No agents in this project yet. Open the Board to start one."));
  }
  function pFilesPanel() {
    if (pFiles === null) return empty("Reading the folder…");
    const f = pFilter.toLowerCase(), hit = pFiles.filter((x) => x.toLowerCase().includes(f));
    return (hit.length ? `<div class="gdTable">${hit.slice(0, 400).map((x) => `<button class="gdTr gdFlow gdRow" data-pfile="${esc(x)}"><span class="gdCell"><b>${esc(x)}</b></span><span class="mut">${svg("chev", 14)}</span></button>`).join("")}</div>` : empty(pFiles.length ? "No file matches." : "No files found.")) + (hit.length > 400 ? `<small class="mut">Showing 400 of ${hit.length}. Type to narrow it down.</small>` : "");
  }
  function pLangflow() {
    const u = ui().langflow?.[projCwd], s = lf === "up" ? ["ok", "Running"] : lf === "starting" ? ["wait", "Starting…"] : lf === "failed" ? ["bad", "Failed"] : lf === "down" ? ["dim", "Stopped"] : ["dim", "Not checked"];
    const open = lf === "up" && u ? `<button class="gdBtn primary" data-lf="${esc(projectUrl(u.projectId))}">${svg("ext", 14)} Open this project in Langflow</button>${u.flowId ? `<button class="gdBtn" data-lf="${esc(flowUrl(u.flowId))}">Open the live map</button>` : ""}` : "";
    const ctl = lf === "up" || lf === "starting" ? `<button class="gdBtn" data-act="lfstop">Stop Langflow</button>` : `<button class="gdBtn primary" data-act="lfstart">Start Langflow</button>`;
    const hint = lf === "up" ? (u ? `Gideon keeps a project and a live map for ${projLabel(projCwd)} in Langflow. Flows you build there are yours; Gideon only updates the map.` : "Setting up this project in Langflow…") : lf === "starting" ? `${startProgress(lfStartedAt, Date.now()).message} It uses about 900 MB of RAM and reserves 2.3 GB of memory while it runs.` : `Port ${LF_PORT}. It uses about 900 MB of RAM and reserves 2.3 GB of memory while it runs, so it only starts from this tab, and keeps running until you stop it.`;
    return card("Langflow", "", `<div class="gdVal"><span class="gdPill ${s[0]}">${s[1]}</span></div><p class="mut gdPHint">${esc(hint)}</p>${lfErr ? `<p class="gdPErr">${esc(lfErr)}</p>` : ""}<div class="gdBtns">${open}${ctl}</div>`);
  }
  function pSettings() {
    const c = projCwd, arch = ctx.state().archived?.includes(c);
    return `<section class="gdCard">${card("Project", "", `<label class="gdFilter gdPField">Name<input id="gdPName" value="${esc(projLabel(c))}" /></label><div class="gdBtns"><button class="gdBtn" data-act="prename">Save name</button></div><small class="mut mono">${esc(c)}</small><div class="gdBtns"><button class="gdBtn" data-act="pmove" title="Point this project at another folder">Change folder…</button></div>`)}</section>
      <section class="gdCard">${card("Archive", "", `<p class="mut gdPHint">Archive takes the project out of your lists. Nothing is deleted and running consoles keep running. Restore brings it back exactly as it was.</p><div class="gdBtns">${arch ? `<button class="gdBtn primary" data-act="prestore" data-cwd="${esc(c)}">Restore project</button>` : `<button class="gdBtn" data-act="parchive">Archive project</button>`}</div>`)}</section>
      <section class="gdCard gdPDanger">${card("Remove from Gideon", "", `<p class="mut gdPHint">Takes the project out of Gideon and stops its consoles. The folder stays on disk, and a copy of its boards is kept, so you can bring it back from Archived. You will be asked to type the name.</p><div class="gdBtns"><button class="gdBtn" data-act="premove">Remove project…</button></div>`)}</section>`;
  }
  function chatLog(key = chatKey()) {
    return chatMsgs(key).map((m) => {
      let html = mdHtml.get(m);
      if (html === undefined) { html = m.from === "gideon" && !m.error ? md(m.text) : esc(m.text); mdHtml.set(m, html); }
      return `<div class="gdMsg ${m.from}${m.error ? " err" : ""}"><div class="gdBubble">${html}</div><time>${hm(m.at)}${m.model ? ` · ${esc(shortModel(m.model))}${/^nv:/.test(m.model) ? " (third-party)" : ""}` : ""}</time>${m.note ? `<small class="gdMsgNote">${esc(m.note)}</small>` : ""}</div>`;
    }).join("") + (thinking.has(key) ? `<div class="gdMsg gideon"><div class="gdBubble gdTyping" aria-label="Gideon is thinking"><i></i><i></i><i></i></div></div>` : "");
  }
  const chatBox = (title: string, full: boolean) => `<div class="gdChat"><h1 class="gdH1 gdChatHero">${esc(title)}</h1>
      <header class="gdChatHead"><b>Chat</b><span class="grow"></span><button class="gdMini" data-act="chatnew" title="Start over; this thread is cleared">New chat</button>${full ? "" : `<button class="gdMini" data-act="chatfull">${ui().chatFull ? "Show dashboard" : "Full page"}</button>`}</header>
      <div class="gdChatLog" data-panel="chatlog"></div>
      <div class="gdCmd"><div id="gdText" class="gdComposerHost"></div><div data-slot="mcPlan" class="gdMcPlan"></div>
        <div class="gdCmdBar"><button data-act="mic" title="Speak (click again to stop)">${svg("mic", 18)}</button><button data-act="at" title="Direct work to an agent">${svg("at", 18)}</button>
          <span class="gdHint">Enter sends, Shift+Enter for a new line. @ adds an agent or a model</span><span class="grow"></span><span class="gdOut" data-out></span>
          <button data-act="plan" class="gdBtn">${svg("doc", 15)} Plan first</button>${page === "project" ? `<button data-act="ggive" class="gdBtn" title="Hands this to GIDEON, the orchestrator, as is: no chat model reads it first">Give to GIDEON</button>` : ""}<button data-act="run" class="gdBtn primary">${svg("play", 14)} Send</button></div></div></div>`;
  const kanban = () => `<div data-panel="agileBar"></div>${view === "table" ? '<section class="gdCard" data-panel="agileTable"></section>' : `<div class="gdKan">${COLS.map((k) => `<section class="gdCol" data-col="${k.id}"><header class="gdColH" data-panel="colh:${k.id}"></header>${k.id === "backlog" ? '<div data-slot="form"></div>' : ""}<div class="gdCards" data-panel="col:${k.id}"></div></section>`).join("")}</div>`}`;
  function projectLayout() {
    const tabs = PTABS.map(([id, label]) => `<button data-ptab="${id}" class="${id === projTab ? "on" : ""}">${esc(label)}</button>`).join("");
    const body: Record<PTab, () => string> = {
      overview: () => `<div class="gdFull"><section class="gdCard gdGideonCard" data-panel="pGideon"></section><div data-panel="pOverview" class="gdFull"></div><section class="gdCard" data-panel="pQueue"></section></div>`,
      chat: () => `<section class="gdCard gdGideonCard" data-panel="pGideon"></section>${chatBox(`What should we do in ${projLabel(projCwd)}?`, true)}`,
      code: () => {
        const others = openProjects().filter((c) => c !== projCwd);
        if (!others.includes(codeSplit)) codeSplit = "";
        return `<div class="cdSplitBar"><span class="grow"></span><label class="mut">Split view <select data-codesplit><option value="">Off</option>${others.map((c) => `<option value="${esc(c)}"${c === codeSplit ? " selected" : ""}>${esc(projLabel(c))}</option>`).join("")}</select></label></div>
          <div class="cdSplit${codeSplit ? " two" : ""}"><div class="gdCodeHost" data-code></div>${codeSplit ? '<div class="gdCodeHost" data-code2></div>' : ""}</div>`;
      },
      git: () => '<section class="gdCard gdFull gdGitHost" data-git></section>',
      threads: () => `<div class="gdFull"><section class="gdCard" data-panel="pThreads"></section></div>`,
      tasks: kanban,
      files: () => pOpen.startsWith(`${projCwd}/`) ? '<section class="gdCard gdFull gdPEdit" data-fedit></section>' : `<div class="gdFull"><label class="gdFilter gdPField">Find a file<input id="gdPFilter" value="${esc(pFilter)}" autocomplete="off" /></label><section class="gdCard" data-panel="pFilesPanel"></section></div>`,
      instructions: () => `<section class="gdCard gdFull gdPEdit"><header class="gdHead"><h3>Instructions</h3><span class="gdCount">CLAUDE.md</span><span class="grow"></span><small class="mut" data-instrnote></small><button class="gdBtn primary" data-act="instrsave">Save</button></header><small class="mut">Claude Code reads this file in every session started in this project.</small><textarea id="gdInstr" spellcheck="false"></textarea></section>`,
      memory: () => `<section class="gdCard gdFull gdPEdit"><header class="gdHead"><h3>Project memory</h3><span class="grow"></span><small class="mut">Saved as you type</small></header><small class="mut">The same notes as this project's Memory panel on the board.</small><textarea id="gdPMem" spellcheck="false"></textarea></section>`,
      vault: () => String(ctx.settings().vaultPath ?? "").trim() ? '<section class="gdCard gdFull gdVaultHost" data-vault></section>'
        : `<section class="gdCard gdFull">${empty("No Obsidian vault set. Add its folder in Settings to browse its notes here.", '<button class="gdBtn primary" data-act="opensettings">Open settings</button>')}</section>`,
      workflows: () => `<div class="gdFull"><section class="gdCard" data-panel="pLangflow"></section>${P("flow")}${P("wfRuns")}${P("workflows")}</div>`,
      settings: () => `<div class="gdFull" data-panel="pSettings"></div>`,
    };
    const DESC: Partial<Record<PTab, string>> = { threads: "Every agent console in this project.", tasks: "This project's cards by stage. Drag to move; moving never starts an agent.", instructions: "Rules Claude follows in every session here.", memory: "Notes GIDEON carries between sessions.", vault: "Your Obsidian vault's Gideon folder: run logs, patterns and project notes. Edits save to the vault as you type.", workflows: "Agents, the flow built from live state, and Langflow.", settings: "Name, folder, archive and removal." };
    return `<header class="gdPH" data-panel="pHead"></header><nav class="gdPTabs">${tabs}</nav>${DESC[projTab] ? `<p class="gdPDesc">${DESC[projTab]}</p>` : ""}${body[projTab]()}`;
  }

  // ----- shell -----
  const P = (name: string, cls = "") => `<section class="gdCard ${cls}" data-panel="${name}"></section>`;
  function layout() {
    if (page === "project") return projectLayout();
    if (page === "overview") return `${dockOn() ? `<h1 class="gdH1 gdChatHero">${esc(greeting())}</h1>` : chatBox(greeting(), false)}
      <div class="gdChips" data-panel="chips"></div>
      <div class="gdHome" data-panel="homeCards"></div>
      <div data-panel="sprint"></div>
      <div class="gdGrid"><div class="gdMain">${P("queue")}<div class="gdTwo">${P("models")}${P("workflows")}</div></div>
        <div class="gdSide"><div class="gdApproval" data-panel="approval"></div>${P("roster")}${P("audit")}</div></div>`;
    if (page === "agile") return `${pageHead("Agile", "Every card GIDEON and your agents are working, by stage. Drag to move a card; moving never starts an agent.", `<button class="gdBtn primary" data-act="addcard">${svg("plus", 14)} New card</button>`)}${kanban()}`;
    if (page === "tasks") return `${pageHead("Tasks", "Everything running or finished across your projects. Click a row for details.")}<div class="gdFull"><div class="gdTBar"><label class="gdSearch">${svg("search", 14)}<input id="gdTQ" type="search" placeholder="Search tasks, agents, projects" value="${esc(tQuery)}" autocomplete="off" aria-label="Search tasks" /></label><div class="gdSegs" data-panel="tasksBar"></div></div><div class="gdFull" data-panel="tasksList"></div></div>`;
    if (page === "processes") return `${pageHead("Processes", "Every live agent process across your projects. Open one, or stop it.")}<div class="gdFull"><div class="gdTBar"><div class="gdSegs" data-panel="procBar"></div></div><section class="gdCard gdFull" data-panel="procList"></section></div>`;
    if (page === "models") return `${pageHead("Models", "Which provider answers each tier, what it costs, and your daily Claude budget.", `<button class="gdBtn" data-act="opensettings">${svg("settings", 14)} Routing in Settings</button>`)}<div class="gdFull"><div data-panel="budget" class="gdFull"></div><div class="gdProvGrid" data-panel="providers"></div></div>`;
    if (page === "usage") return `${pageHead("Usage", "Claude tokens and estimated cost, plan limits, and every model Gideon can route to. Read-only; refreshes every minute.")}<div class="gdFull"><div data-panel="usageClaude" class="gdFull"></div><div data-panel="usagePeriods" class="gdFull"></div><section class="gdCard" data-panel="usageDaily"></section><section class="gdCard" data-panel="usageModels"></section></div>`;
    if (page === "assurance") return `${pageHead("Assurance", "Verification evidence from each project's .gea records: the latest verdict, what failed or did not run, and whether the evidence chain is intact. Read-only.")}<div class="gdFull"><section class="gdCard" data-panel="assurance"></section></div>`;
    if (page === "activity") return `${pageHead("Activity & Logs", "A timeline of events, alerts and handoffs, newest first.")}<div class="gdFull"><section class="gdCard"><div class="gdSegs gdSegsBar" data-panel="activityBar"></div><div data-panel="activityList"></div></section></div>`;
    if (page === "workflows") return `<h1 class="gdH1">Workflows</h1><div class="gdFull"><section class="gdCard gdMxSec"><header class="gdHead gdMxBar" data-panel="hiveBar"></header><div data-matrix></div>
      <div class="gdLegend">${(["running", "waiting", "queued", "failed", "done", "idle"] as const).map((s) => `<span class="s-${s}"><i></i>${{ running: "Working", waiting: "Needs you", queued: "Queued", failed: "Failed", done: "Done", idle: "Standby" }[s]}</span>`).join("")}<span class="mut">Hover an agent for its task and model · click to inspect</span></div></section>${P("scoreboard")}${P("routing")}${P("flow")}${P("wfRuns")}${P("workflows")}</div>`;
    if (page === "knowledge") return `${pageHead("Knowledge", "Your vault and the project's code and docs, wired into one map. Click a neuron to read it.")}<div class="gdFull"><section class="gdCard gdVaultCard" data-panel="knowHead"></section><section class="gdCard gdNeuralCard"><header class="gdHead gdNeuralBar" data-panel="neuralBar"></header><div class="gdNeural" data-neural></div></section>${P("knowledge")}<section class="gdCard gdMemCard"><header class="gdHead"><h3>Memory</h3><span class="grow"></span><label class="gdSearch">${svg("search", 14)}<input id="gdMemQ" type="search" placeholder="Search memory" value="${esc(memQ)}" autocomplete="off" aria-label="Search memory" /></label><button class="gdBtn" data-mem="refresh">Refresh</button></header><div class="gdTBar" data-panel="memBar"></div><div data-panel="memList"></div></section></div>`;
    const one = ({ agents: P("roster"), workflows: P("workflows") } as Record<string, string>)[page];
    return `<h1 class="gdH1">${NAV.find((n) => n[0] === page)![1]}</h1><div class="gdFull">${one}</div>`;
  }
  function shell() {
    root.innerHTML = `<header class="gdTop" data-panel="topbar"></header>
      <nav class="gdNav">${NAV.slice(0, -2).map((n) => navBtn(n, page)).join("")}<div class="gdProjNav" data-panel="projNav"></div>${NAV.slice(-2).map((n) => navBtn(n, page)).join("")}</nav>
      <main class="gdPage"><div class="gdBody${page === "project" && (projTab === "chat" || projTab === "code" || projTab === "vault" || projTab === "instructions" || projTab === "memory") || (page === "overview" && ui().chatFull && !dockOn()) ? " chatFull" : ""}">${layout()}</div></main><footer class="gdBanner" data-panel="banner"></footer><aside class="gdInsp" data-panel="insp" hidden></aside>`;
    neural?.destroy(); neural = null; matrix?.destroy(); matrix = null;
    const mh = root.querySelector<HTMLElement>("[data-matrix]");
    if (mh) matrix = mountMatrix(mh, { open: (id) => { inspId = id; refresh(); } });
    const nh = root.querySelector<HTMLElement>("[data-neural]");
    if (nh) { neural = mountNeural(nh, { open: openNeuron }); showGraph(); }
    mainBox?.destroy(); mainBox = null;
    const th = root.querySelector<HTMLElement>("#gdText");
    if (th) mainBox = bindBox(th, false);
    const mq = root.querySelector<HTMLInputElement>("#gdMemQ");
    if (mq) mq.oninput = () => { memQ = mq.value; refresh(); };
    const tq = root.querySelector<HTMLInputElement>("#gdTQ");
    if (tq) tq.oninput = () => { tQuery = tq.value; refresh(); };
    mountProjectTab();
    refresh();
  }
  /** Inputs of the project tabs live outside the patched panels, so a refresh never eats what is being typed. */
  function mountProjectTab() {
    if (page !== "project") return;
    if (projTab === "git") { const h = root.querySelector<HTMLElement>("[data-git]"); if (h) mountGit(h, projCwd); }
    if (projTab === "code") {
      const projects = () => openProjects().map((c) => ({ cwd: c, label: projLabel(c) }));
      const h = root.querySelector<HTMLElement>("[data-code]"); if (h) mountCode(h, { cwd: projCwd, ui: (ui().code ??= {}), save: () => ctx.save(), projects, go: (c) => openProject(c, "code") });
      // One session per project, so the second pane is another project; picking a session there keeps the split.
      const h2 = root.querySelector<HTMLElement>("[data-code2]"); if (h2) mountCode(h2, { cwd: codeSplit, ui: (ui().code ??= {}), save: () => ctx.save(), projects, go: (c) => { codeSplit = c === projCwd ? "" : c; shell(); } });
      const sp = root.querySelector<HTMLSelectElement>("[data-codesplit]"); if (sp) sp.onchange = () => { codeSplit = sp.value; shell(); };
    }
    if (projTab === "files") {
      const fe = root.querySelector<HTMLElement>("[data-fedit]");
      if (fe) return mountFileEdit(fe, pOpen, pOpen.slice(projCwd.length + 1), () => { pOpen = ""; shell(); });
      if (pFilesFor !== projCwd) { pFiles = null; pFilesFor = projCwd; invoke<string[]>("list_files", { root: projCwd, ext: "*" }).then((l) => { pFiles = l; refresh(); }, () => { pFiles = []; refresh(); }); }
      const f = root.querySelector<HTMLInputElement>("#gdPFilter");
      if (f) f.oninput = () => { pFilter = f.value; refresh(); };
    }
    if (projTab === "instructions") {
      const t = root.querySelector<HTMLTextAreaElement>("#gdInstr")!;
      const show = () => { t.value = instr.text; const n = root.querySelector<HTMLElement>("[data-instrnote]"); if (n) n.textContent = instr.note; };
      const c0 = projCwd; // the read below belongs to this project even if the user switches before it returns
      if (instr.cwd === projCwd && instr.dirty) show();
      else invoke<string>("read_text", { path: `${c0}/CLAUDE.md` }).then((x) => ({ text: x, note: "" }), () => ({ text: "", note: "No CLAUDE.md yet. Save creates it." })).then((r) => { if (c0 !== projCwd) return; instr = { cwd: c0, dirty: false, ...r }; show(); });
      t.oninput = () => { instr.text = t.value; instr.dirty = true; };
    }
    if (projTab === "memory") {
      const t = root.querySelector<HTMLTextAreaElement>("#gdPMem")!, b = projBoards()[0];
      t.value = b?.memory ?? "";
      t.oninput = () => { if (b) { b.memory = t.value; ctx.save(); } };
    }
    if (projTab === "vault") {
      const h = root.querySelector<HTMLElement>("[data-vault]"), dir = `${String(ctx.settings().vaultPath ?? "").trim().replace(/[\\/]+$/, "")}/Gideon`;
      // ponytail: mountVault only reads cwd and save from its Ctx, so a two-field stand-in is enough.
      if (h) mountVault(h, { data: (ui().vault ??= { view: "preview" }) } as unknown as Node, { cwd: dir, save: () => ctx.save() } as unknown as Ctx);
    }
    if (projTab === "tasks") { fProj = projLabel(projCwd); renderForm(); }
    if (projTab === "workflows") hiveProj = projLabel(projCwd);
  }
  function openProject(cwd: string, tab?: PTab) {
    const same = page === "project";
    if (cwd !== projCwd) projBranch = ""; // never show the last project's branch under this one
    projCwd = cwd;
    if (tab) projTab = tab;
    show("project");
    if (same) shell();
  }
  /** Sidebar, breadcrumb and status of the new layout: patched on every refresh, and every few seconds while the canvas shows. */
  function refreshShell() {
    outside().flatMap((o) => [o, ...o.querySelectorAll<HTMLElement>("[data-panel]")]).filter((e) => e.dataset.panel && (dockOn() || !e.closest("#gdock"))).forEach((e) => {
      const near = e.scrollHeight - e.scrollTop - e.clientHeight < 90;
      patch(e, panel(e.dataset.panel!));
      if (e.dataset.panel === "dockLog" && near) e.scrollTop = e.scrollHeight;
    });
    badges();
  }
  function refresh() {
    if (dragging) return;
    refreshShell();
    if (root.hidden) return;
    root.querySelectorAll<HTMLElement>("[data-panel]").forEach((e) => {
      const html = panel(e.dataset.panel!);
      if (e.dataset.panel === "chatlog") {
        const near = e.scrollHeight - e.scrollTop - e.clientHeight < 90;
        patch(e, html);
        if (near) e.scrollTop = e.scrollHeight;
        e.closest(".gdChat")?.classList.toggle("has", !!html);
        return;
      }
      patch(e, html);
      if (e.dataset.panel === "approval") e.hidden = !html;
      if (e.dataset.panel === "insp") { e.hidden = !html; root.classList.toggle("insp", !!html); }
      if (e.dataset.panel === "banner") { e.hidden = !html; e.classList.toggle("hand", phase() === "handoff"); }
    });
    pushCrew();
    badges();
    tick();
  }
  function badges() {
    const ts = tasks(), n: Record<string, number> = { overview: needing().length, processes: runningCount(procs()), tasks: ts.filter((t) => t.status === "Running").length, agile: ts.filter((t) => t.status === "Waiting for approval").length };
    [root, ...outside()].flatMap((r) => [...r.querySelectorAll<HTMLElement>("[data-badge]")]).forEach((e) => { const v = n[e.dataset.badge!] ?? 0, t = v ? String(v) : ""; e.hidden = !v; e.classList.toggle("wait", e.dataset.badge !== "tasks" && e.dataset.badge !== "processes"); if (e.textContent !== t) e.textContent = t; });
  }
  function tick() {
    if (root.hidden) return;
    const c = root.querySelector<HTMLElement>("[data-clock]");
    if (c) c.textContent = hms(SESSION - elapsed());
    const o = root.querySelector<HTMLElement>("[data-out]");
    // Only progress goes here. Answers are in the chat, where they can be read.
    if (o) { const s = ctx.status(), p = /^(Listening|Planning|Transcribing|Downloading|Sorting|…)/.test(s) ? s : ""; if (o.textContent !== p) o.textContent = p; }
    if (phase() === "low" || phase() === "handoff") { /* banner re-render is string-diffed: only changes per minute */ patchBanner(); }
  }
  const patchBanner = () => { const e = root.querySelector<HTMLElement>('[data-panel="banner"]'); if (e) { const h = banner(); patch(e, h); e.hidden = !h; e.classList.toggle("hand", phase() === "handoff"); } };

  /** The typed-token composer of the Chat and of the dock. Tokens are kept while the page stays up; a page change keeps the text only. */
  let mainBox: Composer | null = null, dockBox: Composer | null = null, draftSegs: Seg[] | null = null; // draftSegs keeps the tokens across a page change
  function bindBox(host: HTMLElement, viaDock: boolean): Composer {
    host.replaceChildren();
    const c = mountBox(host, { placeholder: viaDock ? "Message GIDEON, or describe a task. @ adds an agent or a model." : "Message Gideon, describe a task, or give a command. @ adds an agent or a model.", consoles: () => ctx.consoleTitles(), onText: (t, segs) => { if (!viaDock) { draft = t; draftSegs = segs; } }, onSend: (plan) => void run(plan, viaDock) });
    if (!viaDock && draftSegs) c.setSegs(draftSegs); else if (!viaDock && draft) c.setText(draft);
    return c;
  }
  /** Send to GIDEON's chat. viaDock: the dock's box and the global chat (key ""), whatever page is up; `said`: text given instead of the box (palette). */
  async function run(planFirst: boolean, viaDock = false, said?: string) {
    const box = viaDock ? dockBox : mainBox, text = (said ?? box?.text() ?? draft).trim(), logSel = `[data-panel="${viaDock ? "dockLog" : "chatlog"}"]`, host = viaDock ? dock : root;
    if (!text) return;
    // A message with typed @agent / @model tokens: preview, or Run through GIDEON's mission (handleTyped). Plain text, including "@console ...", takes the path below unchanged.
    const preview = host?.querySelector<HTMLElement>('[data-slot="mcPlan"]');
    if (said === undefined && box && preview) {
      const cwd = board()?.cwd ?? "";
      const handled = await handleTyped(box, { planFirst, preview, repo: cwd, give: async (task, brief) => {
        const k = viaDock ? "" : chatKey(), m = chatMsgs(k), bid = ctx.missionBoard(cwd) ?? projBoards(cwd)[0]?.id;
        if (bid && ctx.state().active !== bid) ctx.switchBoard(bid);
        const answer = (await ctx.mission(cwd)?.give(task, true, brief)) ?? "GIDEON is not started. Press Start GIDEON first.";
        if (brief.delivered) { m.push({ from: "you", text: task, at: Date.now() }); if (!viaDock) { draft = ""; draftSegs = null; } } // a refused task stays in the box, not in the chat
        m.push({ from: "gideon", text: answer, at: Date.now() });
        m.splice(0, Math.max(0, m.length - 200)); ctx.save(); refresh();
      } });
      if (handled) return;
    }
    const key = viaDock ? "" : chatKey(), msgs = chatMsgs(key), history = msgs.filter((m) => !m.report).map((m) => ({ from: m.from, text: m.text })); // reports are console output: they stay off the chat model
    msgs.push({ from: "you", text, at: Date.now() });
    if (said === undefined) { if (!viaDock) draft = ""; draftSegs = null; box?.clear(); }
    thinking.add(key);
    const log = host?.querySelector<HTMLElement>(logSel);
    if (log) log.scrollTop = log.scrollHeight;
    refresh();
    if (log) log.scrollTop = log.scrollHeight;
    // A project's chat acts on that project's board.
    if (key && board()?.cwd !== key) { const b = projBoards(key)[0]; if (b) ctx.switchBoard(b.id); }
    try { const r = await ctx.chat(planFirst ? `Plan only, don't implement: ${text}` : text, history); if (!key && board()) viaGlobal.add(board()!.cwd); if (chatMsgs(key) === msgs) msgs.push({ from: "gideon", text: r.text || "Done.", at: Date.now(), model: r.model, note: r.note }); }
    catch (e) { if (chatMsgs(key) === msgs) msgs.push({ from: "gideon", text: `I could not get an answer: ${String(e).slice(0, 400)}`, at: Date.now(), error: true }); }
    thinking.delete(key);
    { const m = chatMsgs(key); m.splice(0, Math.max(0, m.length - 200)); } // re-read: "New chat" may have replaced the array while waiting
    ctx.save();
    refresh();
    host?.querySelector<HTMLElement>(logSel)?.scrollTo({ top: 1e9 });
  }
  /** Buttons of the GIDEON row and "Give to GIDEON". A mission only starts its console while its board is the active one, so switch first (switchBoard keeps this page up). */
  async function gideonAct(what: string) {
    const id = ctx.missionBoard(projCwd) ?? projBoards()[0]?.id;
    if (id && ctx.state().active !== id) ctx.switchBoard(id);
    const mc = ctx.mission(projCwd), say = (from: "you" | "gideon", text: string) => { const m = chatMsgs(projCwd); m.push({ from, text, at: Date.now() }); m.splice(0, Math.max(0, m.length - 200)); };
    if (what === "gstart") mc?.start();
    else if (what === "gtrust") mc?.trust();
    else if (what === "gconsole") { const con = mc?.masterId(); if (con) ctx.goTo(con); }
    else if (what === "gcontinue") say("gideon", (await mc?.carryOn()) ?? "GIDEON is not started. Press Start GIDEON first.");
    else if (what === "ggive") {
      if (mainBox?.request().mentions.length) return void run(false); // typed tokens go through the plan and audit gate, never as plain "@Name" text
      const text = (mainBox?.text() ?? draft).trim();
      if (!text) return;
      draft = ""; draftSegs = null; mainBox?.clear();
      say("you", text);
      say("gideon", (await mc?.give(text, true)) ?? "GIDEON is not started. Press Start GIDEON first.");
    }
    ctx.save(); refresh();
  }
  async function handoff() {
    const b = board();
    if (!b) return ctx.showText("HANDOFF.md", "No project is open, so there is no HANDOFF.md to read.");
    const txt = await invoke<string>("read_text", { path: `${b.cwd}/HANDOFF.md` }).catch(() => "");
    ctx.showText("HANDOFF.md", txt || `No HANDOFF.md found in ${b.cwd}.`);
  }

  const ASSIGN = ["auto", "light", "general", "strong", ...Object.keys(ROSTER)];
  function renderForm() {
    const slot = root.querySelector<HTMLElement>('[data-slot="form"]');
    if (!slot) return;
    if (formFor === null) { slot.innerHTML = ""; return; }
    const k = formFor === "new" ? undefined : cardsStore().find((x) => x.id === formFor);
    const opt = (v: string, l: string, cur?: string) => `<option value="${esc(v)}" ${v === cur ? "selected" : ""}>${esc(l)}</option>`;
    slot.innerHTML = `<form class="gdForm"><input name="title" placeholder="Card title" value="${esc(k?.title ?? "")}" maxlength="200" />
      <textarea name="notes" rows="2" placeholder="Notes (sent with the task)">${esc(k?.notes ?? "")}</textarea>
      <div class="gdFormRow"><select name="project" title="Project">${opt("", "Any project", k?.project)}${ctx.state().boards.map((b) => opt(b.id, `${projLabel(b.cwd)} · ${b.ws ?? "Workspace"}`, k?.project)).join("")}</select>
        <select name="assignee" title="Assignee">${ASSIGN.map((a) => opt(a, a, k?.assignee ?? "auto")).join("")}</select>
        <select name="priority" title="Priority">${["P1", "P2", "P3"].map((p) => opt(p, p, k?.priority ?? "P2")).join("")}</select></div>
      <div class="gdBtns"><button class="gdBtn primary" data-act="savecard">${k ? "Save" : "Add"}</button><button data-act="cancelcard">Cancel</button></div></form>`;
    slot.querySelector<HTMLFormElement>(".gdForm")!.addEventListener("submit", (e) => e.preventDefault());
    slot.querySelector<HTMLInputElement>("input[name=title]")!.focus();
  }
  function saveForm() {
    const f = root.querySelector<HTMLFormElement>(".gdForm");
    if (!f) return;
    const v = (n: string) => (f.elements.namedItem(n) as HTMLInputElement).value.trim();
    if (!v("title")) return void (f.elements.namedItem("title") as HTMLInputElement).focus();
    const k = formFor && formFor !== "new" ? cardsStore().find((x) => x.id === formFor) : undefined;
    const data = { title: v("title"), notes: v("notes"), project: v("project"), assignee: v("assignee") || "auto", priority: (v("priority") || "P2") as AgileCard["priority"] };
    if (k) Object.assign(k, data); else cardsStore().push({ id: uid(), status: "backlog", createdAt: Date.now(), ...data });
    formFor = null; ctx.save(); renderForm(); refresh();
  }
  async function runCard(id: string, planFirst: boolean) {
    const k = cardsStore().find((x) => x.id === id);
    if (!k) return;
    const hint = k.assignee && k.assignee !== "auto" ? `Use ${k.assignee} for this: ` : "";
    const text = `${hint}${k.title}${k.notes ? `\n${k.notes}` : ""}`;
    const b = ctx.state().boards.find((x) => x.id === k.project) ?? board();
    k.status = "sent"; k.sentAt = Date.now(); k.missionNode = b?.nodes.find((n) => n.kind === "mission")?.id;
    ctx.save(); refresh();
    if (b && b.id !== ctx.state().active) ctx.switchBoard(b.id);
    await ctx.submit(planFirst ? `Plan only, don't implement: ${text}` : text);
  }
  root.addEventListener("change", (e) => {
    const mp = (e.target as HTMLElement).closest<HTMLSelectElement>("#gdMemProj");
    if (mp) { memProj = mp.value; return refresh(); }
    const np = (e.target as HTMLElement).closest<HTMLSelectElement>("[data-nproj]");
    if (np) { ui().neuralProject = np.value; ctx.save(); showGraph(); return refresh(); }
    const s = (e.target as HTMLElement).closest<HTMLSelectElement>("[data-filter]");
    if (!s) return;
    { const f = s.dataset.filter; if (f === "proj") fProj = s.value; else if (f === "agent") fAgent = s.value; else if (f === "model") fModel = s.value; else fState = s.value; }
    refresh();
  });
  root.addEventListener("dragstart", (e) => { const d = (e.target as HTMLElement).closest<HTMLElement>("[data-drag]"); if (d) { dragging = true; e.dataTransfer?.setData("text/plain", d.dataset.drag!); } });
  const dropMark = (on?: Element | null) => root.querySelectorAll(".gdCol.drop").forEach((x) => x !== on && x.classList.remove("drop"));
  root.addEventListener("dragend", () => { dragging = false; dropMark(); refresh(); });
  root.addEventListener("dragover", (e) => { const c = (e.target as HTMLElement).closest<HTMLElement>("[data-col]"); dropMark(c); if (dragging && c) { e.preventDefault(); c.classList.add("drop"); } });
  root.addEventListener("drop", (e) => {
    const c = (e.target as HTMLElement).closest<HTMLElement>("[data-col]")?.dataset.col as Col | undefined, id = e.dataTransfer?.getData("text/plain");
    const card = filtered().find((x) => x.id === id), k = card?.backlogId ? cardsStore().find((x) => x.id === card.backlogId) : undefined;
    dragging = false; dropMark();
    if (!card || !c) return refresh();
    e.preventDefault();
    // Backlog and Done are a backlog card's own statuses. Any other drop only changes where the card shows: it never starts an agent.
    if (k && (c === "backlog" || c === "done")) {
      k.status = c === "done" ? "done" : "backlog";
      if (c === "backlog") { delete k.sentAt; delete k.missionNode; }
      delete movesStore()[card.id];
    } else moveCard(movesStore(), card, c, Date.now());
    ctx.save(); refresh();
  });
  const onClick = async (e: MouseEvent) => {
    const t = e.target as HTMLElement, q = (s: string) => t.closest<HTMLElement>(s);
    // Links in a chat answer open in the browser; the app's own window must never navigate away.
    const link = q(".gdBubble a[href]");
    if (link) { e.preventDefault(); const h = link.getAttribute("href") ?? ""; if (/^https?:\/\//.test(h)) openInBrowser(h).catch(() => ctx.showText("Link", h)); return; }
    const nav = q("[data-nav]")?.dataset.nav;
    if (nav) return goNav(nav);
    const prj = q("[data-proj]")?.dataset.proj;
    if (prj) return openProject(prj);
    const ptab = q("[data-ptab]")?.dataset.ptab;
    if (ptab) {
      if (ptab === "board") { const b = projBoards().find((x) => x.id === ctx.state().active) ?? projBoards()[0]; if (b) ctx.openBoard(b.id); return; }
      projTab = ptab as PTab;
      if (projTab !== "tasks") fProj = "";
      shell();
      if (ptab === "workflows") void lfTick().then(refresh);
      return;
    }
    const pf = q("[data-pfile]")?.dataset.pfile;
    if (pf) { pOpen = `${projCwd}/${pf}`; return shell(); }
    const lfu = q("[data-lf]")?.dataset.lf;
    if (lfu) return void openInBrowser(lfu).catch(() => ctx.showText("Langflow", lfu));
    const hv = q("[data-hive]")?.dataset.hive;
    if (hv !== undefined) hiveProj = hv;
    const tf = q("[data-tf]")?.dataset.tf;
    if (tf) { tFilter = tf; return refresh(); }
    const up = q("[data-uperiod]")?.dataset.uperiod as Period | undefined;
    if (up && PERIODS.includes(up)) { uPeriod = up; void usageHistory(); return refresh(); }
    const pf2 = q("[data-pf]")?.dataset.pf;
    if (pf2) { procF = pf2 === "all" ? "all" : "running"; return refresh(); }
    const pact = q("[data-prop]");
    if (pact) return void propAct(pact.dataset.prop!, pact.dataset.id!);
    const mact = q("[data-mem]");
    if (mact) { const a = mact.dataset.mem!; if (a === "refresh") { memMsg = ""; return void loadMem(); } return void memAct(a as MemAction, mact.dataset.id!); }
    const mst = q("[data-mst]")?.dataset.mst;
    if (mst) { memStatus = mst; return refresh(); }
    const af = q("[data-af]")?.dataset.af;
    if (af) { aFilter = af; return refresh(); }
    const insp = q("[data-inspect]")?.dataset.inspect;
    if (insp) { inspId = insp; return refresh(); }
    if (hv !== undefined) return refresh();
    const go = q("[data-go]")?.dataset.go;
    if (go) return ctx.goTo(go);
    const url = q("[data-url]")?.dataset.url;
    if (url && /^https:\/\//.test(url)) return void openInBrowser(url).catch(() => ctx.showText("Thread link", url));
    const wfa = q("[data-wfapprove]");
    if (wfa) { // the only place a step is approved: a click here, with "user" supplied by this handler
      const [rid, sid] = wfa.dataset.wfapprove!.split("|"), cwd = wfa.dataset.wfcwd!;
      const key = `${cwd}|${rid}`;
      if (wfBusy.has(key)) return;
      wfBusy.add(key);
      try {
        const done = await workflowStore.update(cwd, rid, (f) => wfApprove(f.spec, f.run, sid, "user")); // load, approve and save in one queued job
        await appendOutcome(cwd, { kind: "approval", role: "user", model: "none", who: "user", verdict: "approve", mission: done.spec.name, note: `workflow run ${rid}: approved step ${sid}` });
      } catch (e) { ctx.showText("Workflow", String(e)); } finally { wfBusy.delete(key); }
      await loadOutcomes(); refresh();
      void runWorkflow(cwd, rid); // carry on after the approval; a run that is already driving just returns
      return;
    }
    const wfr = q("[data-wfresume]");
    if (wfr) { // Resume: a run left as running (for example after a restart) is picked up again
      const cwd = wfr.dataset.wfcwd!, rid = wfr.dataset.wfresume!;
      if (wfGuard.isDriving(cwd)) return;
      const why = await recoverAndResume(cwd);
      if (why) {
        if (!(await ask(`Gideon cannot check which steps already finished: ${why}\n\nResume anyway? A finished step may run again.`, { title: "Workflow", kind: "warning" }))) return;
        await workflowStore.resumeAll(cwd).catch(() => {});
      }
      const f = (await workflowStore.load(cwd, rid)).file;
      if (f) { // check the saved state against the project before carrying on
        const bad = checkSkills(f.spec, (await inventory(cwd)).registry);
        if (bad.length) return void ctx.showText("Workflow", `Cannot resume:\n${bad.join("\n")}`);
        if (f.head && (await headOf(cwd)) !== f.head && !(await ask(`The project has changed since "${f.spec.name}" started (different commit). Results from earlier steps may be out of date.\n\nResume anyway?`, { title: "Workflow", kind: "warning" }))) return;
      }
      await loadOutcomes(); refresh();
      void runWorkflow(cwd, rid);
      return;
    }
    const wfs = q("[data-wfstart]");
    if (wfs) { // Start: check the saved spec against the enabled skills, write the run file, then drive it
      const name = wfs.dataset.wfstart!, cwd = wfs.dataset.wfcwd!, key = `${cwd}|start:${name}`;
      if (wfBusy.has(key) || wfGuard.isDriving(cwd)) return;
      wfBusy.add(key);
      try {
        const inv = await inventory(cwd);
        const r = await startWorkflow(workflowIo, workflowStore, cwd, name, inv.registry, new Date(), await headOf(cwd));
        if (!r.id) return void ctx.showText("Workflow", `Cannot start "${name}":\n${r.errors.join("\n")}`);
        await loadOutcomes(); refresh();
        void runWorkflow(cwd, r.id);
      } catch (e) { ctx.showText("Workflow", String(e)); } finally { wfBusy.delete(key); }
      return;
    }
    const flow = q("[data-flow]")?.dataset.flow;
    if (flow !== undefined) { const w = links()[+flow]; if (w) openInBrowser(w.url).catch(() => ctx.showText(w.name, w.url)); return; }
    const note = q("[data-note]")?.dataset.note;
    if (note !== undefined && Array.isArray(notes)) {
      const f = notes[+note], vault = String(ctx.settings().vaultPath ?? "").trim();
      return ctx.showText(f, await invoke<string>("read_text", { path: `${vault}/Gideon/${f}` }).catch(() => `Cannot read ${f}.`));
    }
    const act = q("[data-act]");
    if (!act) return;
    switch (act.dataset.act) {
      case "opensettings": return ctx.openSettings();
      case "asverify": return void loadAssurance(true);
      case "run": return void run(false);
      case "plan": return void run(true);
      case "mic": return ctx.toggleVoice();
      case "focus": return void (mainBox ?? dockBox)?.focus();
      case "chip": { const b = mainBox ?? dockBox; if (b) { b.setText(act.dataset.t ?? ""); draft = b.text(); b.focus(); } return; }
      case "at": { if (mainBox) { mainBox.focus(); mainBox.insertText("@"); } return; }
      case "start": ui().sessionStart = Date.now(); ctx.save(); return refresh();
      case "reset": return void (async () => {
        if (!(await ask("Start a new 4-hour session? The clock restarts from zero.", { title: "Restart clock", kind: "warning", okLabel: "Restart clock" }))) return;
        ui().sessionStart = Date.now(); ctx.save(); refresh();
      })();
      case "handoff": return void handoff();
      case "lfexport": return void exportFlow();
      case "view": view = act.dataset.v === "table" ? "table" : "kanban"; shell(); return renderForm();
      case "closeinsp": inspId = null; return refresh();
      case "toclaude": return void ctx.moveToClaude(act.dataset.id!);
      case "stopnode": return void stopProc(act.dataset.id!);
      case "dockrun": return void run(false, true);
      case "dockclose": toggleDock(false); return void dockBtn?.focus();
      case "dockchatnew": if (chatMsgs("").length && await ask("Clear the GIDEON chat and start a new one?", { kind: "warning", okLabel: "New chat" })) { (ui().chats ??= {})[""] = []; ctx.save(); } return refresh();
      case "addcard": formFor = formFor === "new" ? null : "new"; return renderForm();
      case "cancelcard": formFor = null; return renderForm();
      case "savecard": return saveForm();
      case "editcard": formFor = act.dataset.id!; return renderForm();
      case "delcard": { const k = cardsStore().find((x) => x.id === act.dataset.id); if (k && await ask(`Delete the card "${k.title}"?`, { kind: "warning" })) { ctx.state().agile!.cards = cardsStore().filter((x) => x !== k); ctx.save(); refresh(); } return; }
      case "runcard": return void runCard(act.dataset.id!, false);
      case "plancard": return void runCard(act.dataset.id!, true);
      case "dismiss": dismissed.add(act.dataset.id!); return refresh();
      case "chatnew": if (chatMsgs().length && await ask("Clear this chat and start a new one?", { kind: "warning", okLabel: "New chat" })) { (ui().chats ??= {})[chatKey()] = []; ctx.save(); } return refresh();
      case "chatfull": ui().chatFull = !ui().chatFull; ctx.save(); return shell();
      case "pnew": return ctx.newProject();
      case "popen": return ctx.openFolder();
      case "parchived": showArchived = !showArchived; removedList = showArchived ? await ctx.listRemoved() : []; return refresh();
      case "prestore": ctx.restore(act.dataset.cwd!); return refresh();
      case "punremove": { const n = await ctx.restoreRemoved(act.dataset.file!); ctx.showText("Bring back", n ? `Restored ${n} workspace(s).` : "Those workspaces are already in Gideon, so nothing changed."); return refresh(); }
      case "parchive": if (await ctx.archive(projCwd)) show("overview"); return;
      case "premove": if (await ctx.remove(projCwd)) show("overview"); return;
      case "pmove": { const to = await ctx.move(projCwd); if (to) { projCwd = to; shell(); } return; }
      case "prename": ctx.rename(projCwd, root.querySelector<HTMLInputElement>("#gdPName")?.value ?? ""); return shell();
      case "pboard": return ctx.openBoard(act.dataset.id!);
      case "gstart": case "gcontinue": case "gconsole": case "gtrust": case "ggive": return void gideonAct(act.dataset.act);
      case "pws": return void ctx.newWorkspace(projCwd);
      case "pclosews": return ctx.closeWorkspace(act.dataset.id!);
      case "instrsave": {
        const note = root.querySelector<HTMLElement>("[data-instrnote]");
        if (instr.cwd !== projCwd) { if (note) note.textContent = "Not saved: these instructions belong to another project. Reopen this tab."; return; }
        await invoke("write_file", { path: `${projCwd}/CLAUDE.md`, text: instr.text }).then(() => { instr.dirty = false; instr.note = "Saved."; }, (x) => { instr.note = `Not saved: ${x}`; });
        if (note) note.textContent = instr.note;
        return;
      }
      case "lfstart": await lfBegin(true); return refresh();
      case "lfstop": lfTried = true; lfErr = ""; await lfStop(lfRun); lf = "down"; return refresh();
      case "nrescan": nGraphs.delete(neuralProject()); return showGraph();
      case "nfit": return neural?.fit();
    }
  };
  root.addEventListener("click", onClick);
  // The new layout's sidebar and top bar live outside #gideon, so they stay on the canvas too; their buttons use the same handler.
  const outside = () => [document.getElementById("shell"), document.getElementById("barStatus"), document.getElementById("crumb"), document.getElementById("gdock")].filter((x): x is HTMLElement => !!x);
  outside().forEach((x) => x.addEventListener("click", onClick));

  // ----- GIDEON dock (new layout): the global chat and what waits for you, beside every screen, Boards included -----
  const dock = document.getElementById("gdock"), dockBtn = document.getElementById("dockBtn");
  /** Open and in the new layout; the Overview drops its own chat then, so the thread shows once. */
  function dockOn() { return document.body.classList.contains("nl") && !!ui().dockOpen; }
  function dockApr() {
    const n = needing();
    return n.length ? `<h3>${svg("alert", 14)} Waiting for you <span class="gdCount">${n.length}</span></h3>${n.map((f) => `<div class="gdkRow"><p><b>${esc(f.who)}</b> ${esc(f.what)}</p><button class="gdMini" data-go="${esc(f.id)}" aria-label="Open ${esc(f.who)}">Open</button></div>`).join("")}` : '<p class="mut gdkNone">Nothing is waiting on you.</p>';
  }
  function applyDock() {
    document.body.classList.toggle("dockOpen", !!ui().dockOpen);
    document.body.style.setProperty("--dock-full", `${dockWidth(ui().dockW ?? NaN)}px`);
    dockBtn?.setAttribute("aria-expanded", String(!!ui().dockOpen));
    dockBtn?.classList.toggle("on", !!ui().dockOpen);
  }
  function toggleDock(open = !ui().dockOpen) {
    if (!document.body.classList.contains("nl")) return;
    ui().dockOpen = open; ctx.save(); applyDock();
    if (!root.hidden && page === "overview") shell(); else refreshShell();
    window.dispatchEvent(new Event("resize")); // the canvas and its terminals refit
    if (open) dockBox?.focus();
  }
  function askGideon(text: string) { toggleDock(true); void run(false, true, text); }
  async function stopProc(id: string) {
    const name = procs().find((p) => p.stop === id)?.name ?? "this agent";
    // Re-checked after the confirm: the process may have ended while the dialog was open, and a second kill re-marks a dead console.
    if (id && await ask(`Stop "${name}"?`, { kind: "warning" }) && ctx.live().get(id)?.running) ctx.kill(id);
  }
  if (dock) {
    dock.innerHTML = `<div class="gdkGrip" role="separator" aria-orientation="vertical" aria-label="Resize the GIDEON panel" aria-valuemin="300" aria-valuemax="560" tabindex="0" title="Drag to resize"></div>
      <header class="gdkHead"><h2>GIDEON</h2><span class="grow"></span><button class="gdMini" data-act="dockchatnew" title="Start over; this thread is cleared">New chat</button><button class="gdkX" data-act="dockclose" aria-label="Close the GIDEON panel" title="Close (Esc)">${svg("close", 14)}</button></header>
      <div class="gdkApr" data-panel="dockApr"></div>
      <div class="gdkLog" data-panel="dockLog" role="log" aria-label="GIDEON chat"></div>
      <div class="gdCmd"><div data-slot="mcPlan" class="gdMcPlan"></div><div id="gdDockText" class="gdComposerHost"></div>
        <div class="gdCmdBar"><span class="gdHint">Enter sends, Shift+Enter for a new line</span><span class="grow"></span><button class="gdBtn primary" data-act="dockrun" aria-label="Send to GIDEON">${svg("play", 14)} Send</button></div></div>`;
    dockBox = bindBox(dock.querySelector<HTMLElement>("#gdDockText")!, true);
    dock.addEventListener("keydown", (e) => { if (e.key === "Escape" && !(e.target as HTMLElement).closest("dialog")) { e.stopPropagation(); toggleDock(false); dockBtn?.focus(); } });
    // Drag the left edge to resize, like the sidebar; the arrow keys do the same from the keyboard.
    const grip = dock.querySelector<HTMLElement>(".gdkGrip")!, setW = (px: number) => { ui().dockW = dockWidth(px); applyDock(); };
    grip.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      e.preventDefault(); grip.setPointerCapture(e.pointerId); document.body.classList.add("dockDragging");
      const move = (m: PointerEvent) => setW(window.innerWidth - m.clientX);
      const up = () => { grip.removeEventListener("pointermove", move); document.body.classList.remove("dockDragging"); ctx.save(); window.dispatchEvent(new Event("resize")); };
      grip.addEventListener("pointermove", move);
      grip.addEventListener("pointerup", up, { once: true }); grip.addEventListener("pointercancel", up, { once: true });
    });
    grip.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      e.preventDefault(); setW(dockWidth(ui().dockW ?? NaN) + (e.key === "ArrowLeft" ? 20 : -20)); ctx.save(); window.dispatchEvent(new Event("resize"));
    });
    dockBtn?.addEventListener("click", () => toggleDock());
    applyDock();
  }

  /** Open a navigation item: a command-center page, the canvas (Boards) or Settings. Sidebar, palette and number keys all come here. */
  function goNav(nav: string) {
    if (nav === "processes" && !document.body.classList.contains("nl")) return; // the page belongs to the new layout
    if (nav === "settings") return ctx.openSettings();
    if (nav === "boards") { ctx.goBoards(); return refreshShell(); }
    if (page === "project") { fProj = ""; hiveProj = ""; }
    show(nav as Page);
  }
  let shellTimer = 0;
  function show(p: Page = page) {
    clearInterval(shellTimer); shellTimer = 0;
    const was = page;
    page = p;
    root.hidden = false;
    document.body.classList.add("ongideon");
    if (!root.firstElementChild || was !== p) shell(); else refresh();
    if (!timer) timer = window.setInterval(() => { tick(); if (Date.now() - lastR > 2000) { lastR = Date.now(); refresh(); } if ((Date.now() - uTryAt > 60000 || startOfLocalDay(Date.now()) !== startOfLocalDay(uTryAt)) && !uBusy) void usageScan(); if (Date.now() - wPolled > 5000 && !wBusy && ["overview", "agile", "tasks", "workflows", "project"].includes(page)) { wPolled = Date.now(); wBusy = true; void loadOutcomes().then(refresh).finally(() => { wBusy = false; }); } /* the work ledger and outcomes change outside Gideon: re-read them every 5 s */ if (Date.now() - polled > 30000) poll(); else if (lf === "starting" && Date.now() - lfPolled > pollEveryMs(true)) void lfTick().then(refresh); }, 1000);
    poll();
    if (p === "knowledge" && was !== p) { memMsg = ""; void loadMem(); }
    if (p === "usage" || !uTried) void usageScan();
    if (p === "usage") void usageHistory();
    if (p === "assurance" && (was !== p || Date.now() - asAt > 30000)) void loadAssurance();
  }
  function hide() {
    root.hidden = true;
    document.body.classList.remove("ongideon");
    clearInterval(timer); timer = 0;
    refreshShell();
    if (!shellTimer) shellTimer = window.setInterval(() => { if (!document.hidden) refreshShell(); }, 3000);
  }
  const heard = (you: string, reply: string) => { if (root.hidden) return; const m = chatMsgs(); m.push({ from: "you", text: you, at: Date.now() }); if (reply) m.push({ from: "gideon", text: reply, at: Date.now() }); ctx.save(); refresh(); };
  const viaGlobal = new Set<string>(); // projects the global chat acted on: their reports show there too
  const report = (cwd: string, text: string) => { const m = chatMsgs(cwd); m.push({ from: "gideon", text, at: Date.now(), report: true }); if (viaGlobal.delete(cwd)) { const g = chatMsgs(""); g.push({ from: "gideon", text: `**${cwd.split(/[\/]/).pop()}:** ${text}`, at: Date.now(), report: true }); g.splice(0, Math.max(0, g.length - 200)); } m.splice(0, Math.max(0, m.length - 200)); ctx.save(); refresh(); };
  return { show, hide, nav: goNav, visible: () => !root.hidden, openProject: (cwd) => openProject(cwd), openCode: (cwd, id) => { pickSession(cwd, id); openProject(cwd, "code"); }, heard, report, dock: toggleDock, ask: askGideon, procs, stop: stopProc,
    // Command palette "Migrate patterns": a dry run first, then the user decides whether to write.
    async runMigration() {
      const v = mVault();
      if (!v) return void (await message("No Obsidian vault is set (Settings).", { kind: "warning" }));
      try {
        const dry = await migratePatterns(v, false);
        if (!(await ask(`${dry}

Write these as pattern memories?`, { title: "Migrate patterns", kind: "info", okLabel: "Write" }))) return;
        await message(await migratePatterns(v, true), { title: "Migrate patterns", kind: "info" });
        await loadMem();
      } catch (e) { await message(e instanceof Error ? e.message : String(e), { title: "Migrate patterns", kind: "error" }); }
    } };
}
