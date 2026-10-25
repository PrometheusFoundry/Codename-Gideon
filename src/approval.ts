// Pure merge gate for the review pipeline. No imports, erasable TS only.
export interface MergeInput {
  /** Parsed approver JSON, or null when it could not be parsed. */
  approver: unknown;
  /** Verdicts of every review in the final round. */
  reviews: Record<string, string>;
  /** Builder/tester exit code if one was recorded; undefined means none recorded (not checked). */
  gateExit?: number | null;
}

/** Absent or empty is fine; anything present that is not high, medium or a number >= 0.7 counts as low. */
export const isLowConfidence = (c: unknown) => {
  if (c === undefined || c === null || (typeof c === "string" && !c.trim())) return false;
  if (typeof c === "number") return !(c >= 0.7);
  if (typeof c !== "string") return true;
  const s = c.trim().toLowerCase();
  return !(s === "high" || s === "medium" || Number(s) >= 0.7);
};

export function mergeDecision(input: MergeInput): { action: "merge" | "human"; reasons: string[] } {
  const reasons: string[] = [];
  const a = input.approver && typeof input.approver === "object" && !Array.isArray(input.approver) ? input.approver as Record<string, unknown> : null;
  if (!a || typeof a.verdict !== "string") reasons.push("approver output unparseable");
  else if (a.verdict !== "approve") {
    reasons.push(a.verdict === "human" ? "approver unsure" : `approver verdict "${a.verdict.slice(0, 40)}" is not approve`);
    if (Array.isArray(a.issues)) reasons.push(...a.issues.map(String));
  } else if (isLowConfidence(a.confidence)) reasons.push("approver confidence low");
  const rv = Object.entries(input.reviews);
  if (!rv.length) reasons.push("no review verdicts recorded");
  for (const [k, v] of rv) if (v !== "pass") reasons.push(`review ${k} requested changes`);
  if (input.gateExit !== undefined && input.gateExit !== 0) reasons.push(`tests/gate failed (exit ${input.gateExit === null ? "unknown" : input.gateExit})`);
  return { action: reasons.length ? "human" : "merge", reasons };
}
