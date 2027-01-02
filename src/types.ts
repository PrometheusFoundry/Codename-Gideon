import { CLAUDE_DEFAULTS } from "./models.ts";
export type Kind = "console" | "note" | "git" | "usage" | "kanban" | "checklist" | "text" | "calendar" | "web" | "image"
  | "memory" | "code" | "file" | "vault" | "doc" | "diagram" | "figure" | "graphify" | "floorplan" | "agents" | "orchestrator" | "mission" | "subagent" | "automations" | "pipeline";

export interface Loop { prompt: string; every: number /* minutes; 0 = after each finished turn */; until: string; max: number;
  runs: number; on: boolean; match?: string /* regex: fire when new output matches */ }

export interface Node { id: string; kind: Kind; x: number; y: number; w: number; h: number; title: string;
  agent?: string; command?: string; resume?: string; env?: Record<string, string>; profile?: string;
  sessionId?: string; threadUrl?: string /* this console's page in the Claude app */; team?: string; role?: string; loop?: Loop; text?: string;
  cwd?: string /* a console's own folder, e.g. an orchestrator worker's git worktree */; label?: string /* short header line */;
  data?: any /* kind-specific state: kanban columns, checklist items, file path, url, … */ }

export interface Stroke { c: string; w: number; p: number[] }
export interface Board { id: string; name: string; cwd: string; view: { x: number; y: number; z: number }; nodes: Node[];
  ink?: Stroke[]; memory?: string; ws?: string /* workspace name */;
  links?: Link[] /* typed connections drawn between nodes */;
  root?: string /* a floor's git worktree: consoles here start in it */; floor?: { branch: string; base: string };
  handoffLog?: { id: string; from: string; to: string; at: number; status: string; note?: string; brief?: string }[] }
export type LinkType = "context" | "handoff" | "dependency" | "workflow" | "notes";
export interface Link { id: string; from: string; to: string; type: LinkType }
export interface Profile { id: string; agent: string; name: string; dir: string }
export interface Preset { name: string; consoles: { agent: string; profile?: string; team?: string; role?: string; title?: string }[] }

export interface Settings {
  autoApprove: boolean;
  claudeApp: boolean; // Claude consoles join Remote Control, so they show in the Claude app
  plannerEngine: "off" | "cli" | "http";
  plannerCli: string; // a headless CLI command that reads the prompt on stdin, e.g. "claude -p"
  plannerUrl: string; // OpenAI-compatible base URL, e.g. https://api.groq.com/openai/v1
  plannerModel: string;
  plannerKey: string;
  studioCli: string;
  voiceModel: string;
  speak: boolean;
  ttsVoice: string;      // Kokoro voice id, or "system" for the Windows voice
  dumpModel: string;     // sorts brain dumps: a router tier (light|general|strong), nv:<id>, local:<ollama> or a Claude model
  voiceBrain: string;    // answers what you say out loud: local:<ollama model> (free, on this PC), or empty to use the planner
  gpu: boolean;
  desktopNotify: boolean;
  shell: "powershell" | "pwsh" | "cmd" | "wsl"; // plain shell consoles on Windows; agents always start through cmd.exe
  projectsDir?: string; // where "New project" puts folders (last location used)
  background: "dots" | "grid" | "plain";
  theme: "system" | "light" | "dark"; // colour theme; "system" follows the OS
  reduceEffects: boolean; // no animations, shimmer or glows (also follows the OS reduced-motion setting)
  calmOverview: boolean; // Overview shows one status row and lists only when they have content; off brings back the five cards
  newLayout: boolean;    // UI redesign: one sidebar and one top bar on every screen; off brings back the old layout
  fontSize: string;      // terminal font size in px
  voice: boolean;        // push-to-talk and spoken replies at all
  announce: boolean;     // speak "done" / "needs you" / failures
  roles: string;         // role library, one per line: "Name: instructions"
  maxWorkers: number | string; // visible workers one orchestrator may run at once
  maxRetries: number | string; // fix-and-escalate attempts per Team worker before it needs you
  taskTokens: number | string; // Claude token cap per GIDEON task (fresh tokens; cached and free models not counted); 0 = no cap. Warns at 80%, raises one attention alert at 100%, never kills the task
  dailyTokens: number | string; // Claude token budget per day (fresh tokens of finished GIDEON tasks; free models not counted); 0 = no limit. Warn at 80%, refuse new tasks at 100%
  routeLight: string; routeGeneral: string; routeStrong: string; // model router tiers: nv:<id>, local:<ollama>, or a Claude model
  routeBrain: string;    // second brain: the model GIDEON asks for a second opinion, same forms as the tiers
  localBest: string;     // local tier tried first for read-only questions (src/localfirst.ts); "" = sherlock_prose
  localTiers: string;    // optional JSON merged over the local llama-server tiers (src/localtiers.ts); "" = defaults
  routeFallback: string; // free model used when a tier's model fails (never a paid one); in free mode it goes first
  haikuOnNvidia: boolean; // hybrid: Haiku calls of every claude process go to the free NVIDIA light model; Sonnet and Opus stay on Claude
  freeOnly: boolean; // every claude process runs on the router's free models, never on Claude
  requireIndependent: boolean; // a risky code change cannot count as verified when its reviewer is the coder's model family; off = a warning
  requireGea: boolean; // a code-changing task cannot count as verified without a trusted GEA record; off = a warning in the outcomes log and the summary
  claudeOpus: string; claudeSonnet: string; // Model routing: the default Opus and Sonnet (5.5). Pinned ids; a bare alias never reaches the CLI
  allowOpus56: boolean; allowSonnet56: boolean; // Model routing: may GIDEON escalate to the 5.6 model of that family (off by default; never a default or fallback)
  escThreshold: number | string; escMaxAttempts: number | string; escBudgetUsd: number | string; // Model routing: failures before capability counts, escalations per task, estimated USD per task above which none is allowed
  internalReview: boolean; // for big design decisions GIDEON asks one independent read-only challenger before accepting (src/internalreview.ts); off = unchanged
  engineeringLayer: boolean; // add capability briefs (src/capabilities) to what GIDEON sends; off = unchanged
  failover: boolean; // when Claude is capped or down, GIDEON moves to the free models on its own
  nvidiaModels: string;  // NVIDIA Build models the router may use, comma-separated (free endpoints only)
  langflowLinks: string; // Langflow workflows shown in GIDEON, one "Name: url" per line
  chatModel: string; // what answers the typed chat: auto (Opus, local, NVIDIA), or one of light, general, strong, nv:<id>, local:<model>, a Claude model
  langflowAuto: boolean; // start Langflow when a project's Workflows tab opens, and keep one Langflow project per Gideon project
  vaultPath: string;     // Obsidian vault: run logs and patterns are copied to <vault>/Gideon/Projects/<board>/
  shortcuts?: Record<string, string>;
  enabledCaps?: string[]; // engineering briefs the user switched on; missing = none
}
export const DEFAULT_SETTINGS: Settings = {
  autoApprove: false, claudeApp: true, plannerEngine: "cli", plannerCli: "claude -p", plannerUrl: "https://api.groq.com/openai/v1",
  plannerModel: "openai/gpt-oss-120b", plannerKey: "", studioCli: "claude -p", voiceModel: "Xenova/whisper-base", speak: true,
  ttsVoice: "af_heart", dumpModel: "light", voiceBrain: "local:qwen3.5:0.8b", // free NVIDIA tier, then the local fallback: works when Claude is capped
  gpu: true, desktopNotify: true, shell: "powershell", background: "dots", theme: "system", reduceEffects: false, newLayout: true, calmOverview: true, fontSize: "13", voice: true, announce: true, maxWorkers: 4, maxRetries: 2, dailyTokens: 0, taskTokens: 0,
  // Matrix 2026-10-24 (docs/gideon-directive-assessment.md §5): bolt-e4b 0.2-0.5 s, minimax-m3.1-flash 0.2-0.7 s, lightning 2-5 s, all PASS
  // (text, classify, JSON, tools). super-vl answers as private/nvidia/nemotron-3.5-super-120b-a12b, gpt-oss-20b 7-13 s: kept as options only.
  // deepseek-v4.1-flash and glm-5.3-flash timed out at 60 s.
  // Light: bolt-e4b answers 400 DEGRADED at NVIDIA (live check 2026-12-15); qwen4-35b-a3b 0.3-0.7 s, text and tool calls PASS.
  routeLight: "nv:qwen/qwen4-35b-a3b", routeGeneral: "nv:minimaxai/minimax-m3.1-flash", routeStrong: "nv:nvidia/nemotron-3.5-lightning-30b-a3b",
  freeOnly: false, claudeOpus: CLAUDE_DEFAULTS.opus, claudeSonnet: CLAUDE_DEFAULTS.sonnet, allowOpus56: false, allowSonnet56: false, escThreshold: 2, escMaxAttempts: 2, escBudgetUsd: 2, haikuOnNvidia: true, failover: true, requireGea: true, requireIndependent: true, engineeringLayer: false, internalReview: false,
  routeBrain: "nv:minimaxai/minimax-m3.1-flash", // sharpest free model on a real code review, 2026-10-31 trial (AGENTS.md)
  localBest: "",
  localTiers: "",
  routeFallback: "local:qwen3.5:0.8b", // PASS all four local cases 2026-10-24 (docs/olmatrix.mjs); qwen3.5:2b is no longer installed
  nvidiaModels: "nvidia/nemotron-3.5-bolt-e4b, minimaxai/minimax-m3.1-flash, nvidia/nemotron-3.5-lightning-30b-a3b, nvidia/nemotron-3.5-super-vl-120b-a12b, qwen/qwen4-35b-a3b", // gpt-oss-20b reached end of life 2026-11-18 (410)
  langflowLinks: "",
  chatModel: "auto",
  langflowAuto: true,
  vaultPath: "C:/Users/user/Documents/Obsidian Vault",
  roles: [
    "Architect: Plan the approach before any code: components, data flow, risks. Write the plan; don't implement unless asked.",
    "Frontend developer: Build UI changes with the project's existing components and styles. Run the dev server and check the page.",
    "Backend developer: Implement server and data changes with tests. Keep APIs backward compatible unless told otherwise.",
    "Test engineer: Write and run tests for the change. Report failures with the exact error; never weaken a test to make it pass.",
    "Code reviewer: Review the diff for bugs, security and simplicity. Report findings by severity; don't edit code.",
    "Bug investigator: Reproduce the bug, find the root cause, and report it with evidence before fixing.",
    "Documentation agent: Update README and docs to match the code. Keep them short and accurate.",
  ].join("\n"),
};

export interface AgileCard { id: string; title: string; notes: string; project: string /* board id or "" */; assignee: string /* tier, agent or "auto" */;
  priority: "P1" | "P2" | "P3"; status: "backlog" | "sent" | "done"; createdAt: number; sentAt?: number; missionNode?: string }
export interface ChatMsg { from: "you" | "gideon"; text: string; at: number; error?: boolean; model?: string; note?: string; report?: boolean /* console output: never sent to the chat model */ }
export interface Saved { version: 1; active: string; boards: Board[]; profiles?: Profile[]; presets?: Preset[];
  settings?: Partial<Settings>; memory?: string; ui?: { sidebar?: boolean; home?: boolean; shellW?: number /* new layout sidebar width */; shellRail?: boolean /* sidebar collapsed to icons */; dockOpen?: boolean /* GIDEON dock open (new layout) */; dockW?: number /* its width, 300-560 */; activity?: boolean; inspector?: boolean; sessionStart?: number; neuralProject?: string; chats?: Record<string, ChatMsg[]> /* by project folder; "" is the Overview chat */; chatFull?: boolean; langflow?: Record<string, { projectId: string; flowId: string; hash: string }> /* by project folder */; code?: Record<string, { model?: string; effort?: string; mode?: string; session?: string }> /* Code tab picks, by project folder */; vault?: { open?: string; view: "edit" | "preview" | "graph" } /* project Vault tab */ };
  templates?: { name: string; nodes: Node[]; links: Link[] }[]; automations?: any[];
  projectNames?: Record<string, string> /* display name per project folder */;
  archived?: string[] /* project folders hidden from the lists; nothing about them is deleted */;
  agile?: { cards: AgileCard[]; moved?: Record<string, { col: string; from: string; at: number }> /* board card id: dragged by the user */ } }

/** What node modules may use from the app, so they don't import main.ts. */
export interface Ctx {
  cwd: string;
  save(): void;
  addNode(p: Partial<Node> & { kind: Kind; title: string }): Node | undefined;
  send(id: string, text: string): Promise<boolean>;
  consoles(): Node[];
  settings(): Settings;
  memory: { get(scope: "global" | "repo"): string; set(scope: "global" | "repo", v: string): void };
}

export const uid = () => crypto.randomUUID().slice(0, 8);
export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
export const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};
