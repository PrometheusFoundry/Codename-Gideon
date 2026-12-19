// Pipeline or mission state -> gate facts -> gates. Pure, no model, no I/O. A fact the app does not record stays undefined, so its gate reads BLOCKED.
// Gates only add caution: nothing here can turn a "human" decision into a merge.
import { classifyTask } from "../classify.ts";
import { humanPathHits } from "../approval.ts";
import { gatherEvidence, missionVerdict, type Check, type Evidence, type SubRecord } from "../evidence.ts";
import { evaluateGates, type Gate, type GateFacts } from "./gates.ts";
import { redGreen } from "./checks.ts";
import { riskLevel, type Level } from "./select.ts";

export interface Gated { level: Level; gates: Gate[] }
const NOTE = { proven: "red-green shown", unproven: "claimed without both runs", "not claimed": "" } as const;

/** Pipeline run: branch and worktree, the four review verdicts of the last round, changed files (null/undefined = not listed), and who asks to merge.
 *  `gateExit`: exit code of the pipeline's own gate command (0 = tests pass); undefined = no gate set, so the tests fact stays unrecorded.
 *  Not recorded by the pipeline: requirements and plan approval, tester verdict, tree state, completion verdict. */
export function pipelineGates(p: { request: string; branch: string; reviews: Record<string, string>; files?: string[] | null; merging: boolean; byUser: boolean; gateExit?: number | null }): Gated {
  const files = p.files ?? undefined, v = Object.entries(p.reviews);
  const check = (k: string): Check => p.reviews[k] === "pass" ? "pass" : p.reviews[k] ? "fail" : "none";
  const review: Check = !v.length ? "none" : v.some(([, x]) => x !== "pass") ? "fail" : "pass";
  const level = riskLevel(classifyTask(p.request), files, p.request);
  const f: GateFacts = {
    branch: p.branch, isWorktree: true, evidence: { tests: p.gateExit === undefined ? "none" : p.gateExit === 0 ? "pass" : "fail", review, codeChanged: files?.length !== 0 },
    securityVerdict: check("security") === "none" ? "none" : check("security") === "pass" ? "pass" : "fail",
    riskPathChanged: files ? humanPathHits(files).length > 0 : undefined, merging: p.merging, mergeApprovedByUser: p.byUser,
  };
  return { level, gates: evaluateGates(level, f) };
}

/** `covered`: the git snapshot taken at the task's start exists, so `wrote` also covers shell edits by any sub-agent. Without it "no code changed" cannot be read as a pass.
 *  Finished mission: the recorded sub-agent reports give evidence and verdict. The mission records no branch, tree state, security verdict or approvals, so those stay BLOCKED.
 *  Red-green is read from the tester and coder reports and only adds a note to gate 4. */
export function missionGates(m: { task: string; subs: SubRecord[]; wrote?: boolean; covered?: boolean; acIds?: string[]; files?: string[] }): Gated {
  const ev = gatherEvidence({ subs: m.subs }), evidence: Evidence = { ...ev, codeChanged: ev.codeChanged || !!m.wrote || !m.covered };
  const level = riskLevel(classifyTask(m.task), m.files, m.task);
  // No sub-agent reports means no recorded evidence: a chat answer's "verified" is not evidence, so gate 8 stays BLOCKED.
  let gates = evaluateGates(level, { evidence, verdict: m.subs.length ? missionVerdict(m.subs, m.wrote, m.acIds ?? []) : undefined, merging: false });
  if (!m.subs.some((s) => s.type === "reviewer" && s.status === "done" && s.result)) gates = gates.map((x) => x.n === 6 && x.result === "BLOCKED" ? { ...x, evidence: "reviewer did not run (no finished reviewer report recorded)" } : x);
  const text = m.subs.filter((s) => (s.type === "tester" || s.type === "coder") && s.status === "done" && s.result).map((s) => s.result).join("\n");
  const note = NOTE[redGreen(text)];
  return { level, gates: note ? gates.map((x) => x.n === 4 && x.result !== "NOT APPLICABLE" ? { ...x, evidence: `${x.evidence}; ${note}` } : x) : gates };
}

/** One reason for a person when any mandatory gate is FAIL or BLOCKED; [] when none is open. */
export function gateReasons(gates: Gate[]): string[] {
  const open = gates.filter((g) => g.result === "FAIL" || g.result === "BLOCKED");
  return open.length ? [`completion gates open: ${open.map((g) => `${g.n} ${g.name} ${g.result} (${g.evidence})`).join("; ")}`] : [];
}

/** Gates may add reasons, never remove one: a "human" decision stays "human". */
export function withGates(dec: { action: "merge" | "human"; reasons: string[] }, gates: Gate[]): { action: "merge" | "human"; reasons: string[] } {
  const add = gateReasons(gates);
  return dec.action === "human" || add.length ? { action: "human", reasons: [...dec.reasons, ...add] } : dec;
}

/** "Gates R2: 5 pass, 1 fail (Tests), 2 blocked (Regression, PR readiness)". Not-applicable gates are left out. */
export function gateLine({ level, gates }: Gated): string {
  const part = (r: Gate["result"]) => { const x = gates.filter((g) => g.result === r); return x.length ? `${x.length} ${r.toLowerCase()} (${x.map((g) => g.name).join(", ")})` : ""; };
  return `Gates R${level}: ${gates.filter((g) => g.result === "PASS").length} pass${[part("FAIL"), part("BLOCKED")].filter(Boolean).map((s) => ", " + s).join("")}`;
}
