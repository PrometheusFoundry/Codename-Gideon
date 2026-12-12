// Ten completion gates. Pure: takes plain facts, always evaluates all ten, and never reads a missing fact as a pass.
import type { Evidence, Verdict } from "../evidence.ts";
import type { Level } from "./select.ts";

export type GateResult = "PASS" | "FAIL" | "BLOCKED" | "NOT APPLICABLE";
export interface Gate { n: number; name: string; result: GateResult; evidence: string }
export interface GateFacts {
  requirementsApproved?: boolean; planApproved?: boolean; branch?: string; isWorktree?: boolean; evidence?: Evidence;
  securityVerdict?: "pass" | "fail" | "none"; fullTestAfterLastEdit?: boolean; verdict?: Verdict; cleanTree?: boolean;
  merging: boolean; mergeApprovedByUser?: boolean; riskPathChanged?: boolean;
}

const NAMES = ["Requirements approved", "Plan approved", "Isolated branch or worktree", "Tests", "Security", "Independent review", "Regression", "Evidence", "PR readiness", "Merge authorised by the user"];
const SETS: Record<Level, number[]> = { 0: [3, 8], 1: [3, 4, 7, 8], 2: [1, 2, 3, 4, 6, 7, 8, 9], 3: [1, 2, 3, 4, 5, 6, 7, 8, 9] };
type R = [Exclude<GateResult, "NOT APPLICABLE">, string];
const missing = (what: string): R => ["BLOCKED", `no ${what} recorded`];

export function evaluateGates(level: Level, f: GateFacts): Gate[] {
  const mand = new Set(SETS[level]);
  if (level === 2 && f.riskPathChanged) mand.add(5);
  if (f.merging) mand.add(10);
  const e = f.evidence;
  const flag = (v: boolean | undefined, what: string): R => v ? ["PASS", `${what} recorded`] : missing(what);
  const one: Record<number, () => R> = {
    1: () => flag(f.requirementsApproved, "requirements approval"),
    2: () => flag(f.planApproved, "plan approval"),
    3: () => !f.branch ? missing("branch") : /(^|\/)(main|master)$/i.test(f.branch) ? ["FAIL", `on ${f.branch}`] : f.branch.toUpperCase() === "HEAD" ? ["BLOCKED", "detached HEAD: no branch"] : ["PASS", `on ${f.branch}${f.isWorktree ? " (worktree)" : ""}`],
    4: () => !e ? missing("tests") : e.tests === "pass" ? ["PASS", "tester verdict pass"] : e.tests === "fail" ? ["FAIL", "tester verdict fail"] : missing("tester verdict"),
    5: () => f.securityVerdict === "pass" ? ["PASS", "security verdict pass"] : f.securityVerdict === "fail" ? ["FAIL", "security verdict fail"] : missing("security verdict"),
    6: () => !e ? missing("review") : e.review === "pass" ? ["PASS", "reviewer verdict pass"] : e.review === "fail" ? ["FAIL", "reviewer verdict fail"] : e.codeChanged === false ? ["PASS", "no code changed"] : missing("reviewer verdict"),
    7: () => f.fullTestAfterLastEdit === undefined ? missing("full test run") : f.fullTestAfterLastEdit ? ["PASS", "full test run after the last edit"] : ["FAIL", "an edit came after the last full test run"],
    8: () => !f.verdict ? missing("verdict") : f.verdict === "verified" ? ["PASS", "verdict verified"] : f.verdict === "failed" ? ["FAIL", "verdict failed"] : ["BLOCKED", "verdict unverified"],
    10: () => f.mergeApprovedByUser ? ["PASS", "the user approved the merge"] : ["BLOCKED", "waiting for the user's merge click"],
  };
  const out: Gate[] = [];
  for (let n = 1; n <= 10; n++) {
    const name = NAMES[n - 1];
    if (!mand.has(n)) { out.push({ n, name, result: "NOT APPLICABLE", evidence: `not required at R${level}${n === 10 ? " without a merge" : ""}` }); continue; }
    if (n === 9) {
      const prior = out.filter((g) => g.result !== "NOT APPLICABLE");
      const [result, evidence]: R = prior.some((g) => g.result === "FAIL") || f.cleanTree === false ? ["FAIL", f.cleanTree === false ? "working tree is not clean" : "a mandatory gate failed"]
        : prior.some((g) => g.result !== "PASS") ? ["BLOCKED", "a mandatory gate is not PASS"] : f.cleanTree === undefined ? missing("tree state") : ["PASS", "all mandatory gates pass and the tree is clean"];
      out.push({ n, name, result, evidence });
      continue;
    }
    const [result, evidence] = one[n]();
    out.push({ n, name, result, evidence });
  }
  return out;
}

/** May the task read as complete: every gate is PASS or NOT APPLICABLE. */
export const gatesVerdict = (g: Gate[]): boolean => g.every((x) => x.result === "PASS" || x.result === "NOT APPLICABLE");
