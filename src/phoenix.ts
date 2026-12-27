// PHOENIX, step 1 (read-only): after a crash, find the actions the run log shows as started and never finished, and let a person review them.
// Pure: the Tauri calls are passed in. Nothing here re-runs an action. "Reviewing" closes the row with effect_done, so it is listed once and never retried by the app.
import type { RunRow } from "./runlogio.ts";

export interface Open { task: string; id: string; type: string; destructive: boolean; action: "needs-review" | "may-retry"; ts: string; payload: Record<string, unknown> | null }
export interface Scan { rows: number; chainOk: boolean; error: string | null; interrupted: Open[] }
export type Invoke = (cmd: string, args: Record<string, unknown>) => Promise<unknown>;
export interface Found { repo: string; scan: Scan }

const sameRepo = (p: string) => p.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();

/** Scans each repo's run log once (the same folder written two ways counts once). Never throws, never writes.
 *  `before` is the time this app started: an action that began later is running now, not interrupted, so it is left out.
 *  A log that cannot be read is reported like a damaged one, never hidden. */
export async function phoenixScan(inv: Invoke, repos: string[], before = "9999"): Promise<Found[]> {
  const out: Found[] = [], seen = new Set<string>();
  for (const repo of repos.filter(Boolean)) {
    if (seen.has(sameRepo(repo))) continue;
    seen.add(sameRepo(repo));
    try {
      const scan = (await inv("runlog_scan", { repo })) as Scan;
      scan.interrupted = scan.interrupted.filter((o) => !o.ts || o.ts < before);
      if (scan.interrupted.length || !scan.chainOk) out.push({ repo, scan });
    } catch (e) { out.push({ repo, scan: { rows: 0, chainOk: false, error: `could not read it: ${String(e).slice(0, 200)}`, interrupted: [] } }); }
  }
  return out;
}

/** One plain sentence about an unfinished action. */
export function describe(o: Open): string {
  const what = o.type === "floor.land" ? "Landing a floor (merge into your branch)" : o.type === "floor.discard" ? "Discarding a floor" : `An action of type ${o.type}`;
  const branch = typeof o.payload?.branch === "string" ? ` (${o.payload.branch})` : "";
  return `${what}${branch} started ${o.ts || "at an unknown time"} and never finished. ${o.destructive ? "It changes files, so Gideon will not retry it by itself." : "It does not change files."}`;
}

/** The row that closes an open effect after a person has looked at it. Same task and id as the start, so the log keeps one story. */
export const closeRow = (o: Open): RunRow => ({ kind: "effect_done", task: o.task, id: o.id, type: o.type, payload: { result: "reviewed-by-user" } });

/** The start-up notice, or null when everything is clean. A broken chain comes first: nothing can be closed until a person has looked at the file. */
export function notice(found: Found[]): string | null {
  if (!found.length) return null;
  const bad = found.filter((f) => !f.scan.chainOk), n = found.reduce((s, f) => s + f.scan.interrupted.length, 0);
  const lines = [];
  if (n) lines.push(`${n} action${n === 1 ? "" : "s"} did not finish before Gideon last stopped. Open the command palette (Ctrl+Shift+P) and run "Review interrupted actions".`);
  for (const f of bad) lines.push(`The run log in ${f.repo} cannot be trusted (${f.scan.error}). Gideon will not add rows to it until you have looked at .paddock/gideon-runlog.jsonl.`);
  return lines.join("\n\n");
}
