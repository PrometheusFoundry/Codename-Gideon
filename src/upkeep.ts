// Weekly upkeep of the reference repositories: the app side. The work itself is `scripts/refwatch.mjs` (plain Node, no model); this file
// reads its status, decides when to run it, asks a READ-ONLY model for the analysis, and shows the result in Activity & Logs.
// Pure apart from the injected `io`: tests pass fakes. Nothing here pushes, installs or edits production code.
import { pinModel } from "./models.ts";

export interface RepoStatus { name: string; status: string; commits: number; critical: number; prev: string | null; cur: string | null; error: string | null }
export interface Upkeep {
  state: "due" | "missed" | "retry" | "running" | "not-due"; slot: string; scheduledFor: string; next: string; lastSuccessAt: string | null; repoCount: number;
  referenceDir: string; registryOk: boolean; registryProblems: string[];
  current: { slot: string; finishedAt: string | null; missed: boolean; repos: RepoStatus[] } | null;
  analysisPending: { slot: string; attempts: number } | null;
  history: { slot: string; startedAt: string; finishedAt: string; missed?: boolean; repos: number; failed: number; skipped: number; commits: number; critical: number; report: string }[];
}
export const SCRIPT = "scripts/refwatch.mjs";
const MODELS = new Set(["sonnet", "opus", "haiku"]);

export function parseStatus(text: string): Upkeep | null {
  try { const o = JSON.parse(text); return o && typeof o === "object" && typeof o.state === "string" && Array.isArray(o.history) ? (o as Upkeep) : null; } catch { return null; }
}
/** Run when a slot is due, missed or worth a retry, or an analysis is waiting. Never while a run is already in progress or the registry is broken. */
export function shouldRun(st: Upkeep | null, busy: boolean): boolean {
  if (!st || busy || !st.registryOk || st.state === "running") return false;
  return st.state === "due" || st.state === "missed" || st.state === "retry" || !!(st.analysisPending && st.analysisPending.attempts < 3);
}

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString() : "never");
export interface UpkeepLine { text: string; tone: "info" | "warn" | "error" }
/** Plain lines for the Upkeep tab: what runs next, the last good run, each repository, what needs a person, then past runs. */
export function describeUpkeep(st: Upkeep | null): UpkeepLine[] {
  if (!st) return [{ text: "Upkeep status is not available here. It needs the Gideon project folder open (scripts/refwatch.mjs).", tone: "warn" }];
  const out: UpkeepLine[] = [];
  out.push({ text: `Next weekly upkeep: ${when(st.next)} (Sunday 02:00 local time)${st.state === "missed" ? `; this week's run was missed and will run at the next chance` : st.state === "running" ? "; a run is in progress" : st.state === "retry" ? "; retrying failed repositories" : st.state === "due" ? "; due now" : ""}`, tone: st.state === "missed" || st.state === "retry" ? "warn" : "info" });
  out.push({ text: `Last successful upkeep: ${when(st.lastSuccessAt)}`, tone: st.lastSuccessAt ? "info" : "warn" });
  if (!st.registryOk) out.push({ text: `Repository list problem: ${st.registryProblems[0] ?? "empty"}`, tone: "error" });
  const c = st.current;
  if (c) {
    const commits = c.repos.reduce((a, r) => a + r.commits, 0), crit = c.repos.reduce((a, r) => a + r.critical, 0), failed = c.repos.filter((r) => r.status === "failed");
    out.push({ text: `This run (${c.slot}): ${c.repos.length} of ${st.repoCount} repositories, ${commits} new upstream commit${commits === 1 ? "" : "s"}, ${crit} security finding${crit === 1 ? "" : "s"}, ${failed.length} failed`, tone: failed.length || crit ? "warn" : "info" });
    for (const r of c.repos) out.push({ text: `${r.name}: ${r.status}${r.commits ? `, ${r.commits} new commits` : ""}${r.prev && r.cur && r.prev !== r.cur ? ` (${r.prev}..${r.cur})` : ""}${r.critical ? `, ${r.critical} finding(s)` : ""}${r.error ? `, ${r.error}` : ""}`, tone: r.status === "failed" ? "error" : r.critical || r.status === "skipped" ? "warn" : "info" });
  }
  if (st.analysisPending) out.push({ text: `Recommendations for Gideon are being written (attempt ${st.analysisPending.attempts + 1} of 3)`, tone: "info" });
  for (const h of st.history) out.push({ text: `Run ${h.slot}${h.missed ? " (ran late)" : ""}: ${h.repos} repos, ${h.commits} commits, ${h.failed} failed, ${h.skipped} skipped, ${h.critical} findings. Report: ${h.report}`, tone: h.failed || h.critical ? "warn" : "info" });
  return out;
}

export interface UpkeepIo {
  exec(program: string, args: string[], stdin?: string, timeoutSecs?: number): Promise<{ code: number; stdout: string; stderr: string }>;
  claude(cwd: string, model: string, prompt: string): Promise<string>;   // read-only tools only (Read, Grep, Glob)
  log(text: string, tone?: "info" | "warn" | "error"): void;
  notify(title: string, body: string, alert: boolean): void;
}
const node = (io: UpkeepIo, args: string[], stdin?: string, timeout = 600) => io.exec("node", [SCRIPT, ...args], stdin, timeout);

export async function readStatus(io: UpkeepIo, _cwd?: string): Promise<Upkeep | null> {
  const r = await io.exec("node", [SCRIPT, "status", "--json"], undefined, 30).catch(() => null);
  return r && r.code === 0 ? parseStatus(r.stdout) : null;
}

/** One cycle: run the check when it is due, then the analysis when one is waiting. Errors are logged, never thrown; a failed step is never reported as success. */
export async function runCycle(io: UpkeepIo, cwd: string, opts: { force?: boolean } = {}): Promise<void> {
  const st0 = await readStatus(io, cwd);
  if (!opts.force && !shouldRun(st0, false)) return;
  if (st0?.state !== "running" || opts.force) {
    if (!(st0?.analysisPending && !opts.force && st0.state === "not-due")) {
      io.log(`Weekly upkeep started${st0?.state === "missed" ? " (missed slot, running late)" : ""}`);
      const r = await node(io, ["run", ...(opts.force ? ["--force"] : [])]).catch((e) => ({ code: 99, stdout: "", stderr: String(e) }));
      if (r.code === 2) { io.log(`Weekly upkeep did not start: ${(r.stderr || r.stdout).trim().slice(0, 160)}`, "warn"); return; }
      if (r.code !== 0 && r.code !== 1) { io.log(`Weekly upkeep failed: ${(r.stderr || r.stdout).trim().slice(0, 160)}`, "error"); return; }
    }
  }
  const p = await node(io, ["prompt", "--json"], undefined, 30).catch(() => null);
  let job: { pending?: boolean; model?: string; reason?: string; prompt?: string; refDir?: string } = {};
  try { job = JSON.parse(p?.stdout ?? "{}"); } catch { /* none */ }
  if (job.pending && job.prompt && job.refDir && job.model && MODELS.has(job.model)) {
    const model = pinModel(job.model);
    io.log(`Weekly upkeep analysis on ${model}${job.model === "opus" ? ` (stronger model: ${String(job.reason).slice(0, 120)})` : ""}`);
    try {
      const text = await io.claude(job.refDir, model, job.prompt);
      const a = await node(io, ["annotate", "--stdin", "--model", job.model], text);
      if (a.code !== 0) io.log("Weekly upkeep analysis could not be stored", "warn");
    } catch (e) {
      await node(io, ["annotate", "--stdin", "--fail"], "").catch(() => null);
      io.log(`Weekly upkeep analysis stopped (it will be tried again): ${String(e).slice(0, 160)}`, "warn");
    }
  }
  const st = await readStatus(io, cwd);
  const c = st?.current;
  if (!c?.finishedAt) return;
  const failed = c.repos.filter((r) => r.status === "failed"), crit = c.repos.filter((r) => r.critical > 0), commits = c.repos.reduce((a, r) => a + r.commits, 0);
  io.log(`Weekly upkeep finished: ${c.repos.length} repositories, ${commits} new commits, ${failed.length} failed, ${crit.length} with findings`, failed.length || crit.length ? "warn" : "info");
  // Notify only for what needs a person; a routine update stays in the log.
  if (crit.length) io.notify("Weekly upkeep: findings need attention", `${crit.map((r) => r.name).join(", ")} (see the weekly report)`, true);
  const gone = failed.filter((r) => /not found|removed|renamed/i.test(r.error ?? ""));
  if (gone.length) io.notify("Weekly upkeep: a repository is unavailable", gone.map((r) => r.name).join(", "), true);
}
