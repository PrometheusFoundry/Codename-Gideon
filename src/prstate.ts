// Live GitHub PR state vs the Agile board. Pure: no I/O. Treat every input as untrusted.
import type { WorkIn } from "./agile.ts";

export interface PrLive { url: string; state: "OPEN" | "MERGED" | "CLOSED"; draft: boolean; ci: "green" | "red" | "pending" | "none"; review: string; head: string }

const RED = new Set(["FAILURE", "ERROR", "CANCELLED", "TIMED_OUT", "ACTION_REQUIRED", "STARTUP_FAILURE"]);
const str = (v: unknown) => (typeof v === "string" ? v : "");

export function isPrUrl(url: unknown): boolean { return typeof url === "string" && /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+$/.test(url); }

export function ciVerdict(rollup: unknown): PrLive["ci"] {
  const items = (Array.isArray(rollup) ? rollup : []).filter((x) => x && typeof x === "object") as Record<string, unknown>[];
  if (items.some((x) => RED.has(str(x.conclusion)) || RED.has(str(x.state)))) return "red";
  if (items.some((x) => (x.status !== undefined && x.status !== "COMPLETED") || x.state === "PENDING" || x.state === "EXPECTED")) return "pending";
  return items.length ? "green" : "none";
}

export function parsePr(json: string): PrLive | undefined {
  let j: any;
  try { j = JSON.parse(String(json ?? "")); } catch { return undefined; }
  if (!j || typeof j !== "object" || !["OPEN", "MERGED", "CLOSED"].includes(j.state)) return undefined;
  return { url: str(j.url), state: j.state, draft: j.isDraft === true, ci: ciVerdict(j.statusCheckRollup), review: str(j.reviewDecision), head: str(j.headRefOid) };
}

export function drift(rows: WorkIn[], live: Record<string, PrLive>) {
  const out: { id: string; title: string; board: string; live: string; problem: string }[] = [];
  for (const r of rows) {
    const p = r.url ? live[r.url] : undefined; if (!p) continue;
    const add = (problem: string) => out.push({ id: r.id, title: r.title, board: r.status, live: p.state, problem });
    const active = !["done", "cancelled", "failed"].includes(r.status);
    if (r.status === "done" && p.state === "OPEN") add("board says done, PR still open");
    if (r.status === "done" && p.state === "CLOSED") add("board says done, PR closed without merge");
    if ((r.status === "done" || r.status === "review") && p.ci === "red") add("CI is red");
    if (active && p.state === "MERGED") add("PR merged, board not updated");
    if (active && p.state === "CLOSED") add("PR closed, board still active");
  }
  return out;
}
