// Checks what a sub-agent says about its own work. Pure. Reuses the GEA handoff rules (skills/engineering/verification/lib/handofflib.mjs).
// Rule: a report may say VERIFIED or PARTIALLY VERIFIED only with a GEA evidence record id (gea-YYYYMMDDT...). A full STATUS/OBJECTIVE/... handoff is checked field by field.
// Reports that open with something else (the tester's "pass"/"fail", the reviewer's "SPEC pass") are not judged here; evidence.ts reads those.
import { STATUS_WORDS, checkHandoff } from "../skills/engineering/verification/lib/handofflib.mjs";

const GEA_ID = /gea-\d{8}T\d+/;

/** The status word a report opens with, or undefined. Leading markdown marks and "Status:" are ignored. */
export function openingStatus(text: string): string | undefined {
  const t = String(text ?? "").replace(/^[\s*_#>`-]+/, "").replace(/^status\s*[:-]\s*/i, "").toUpperCase();
  return [...STATUS_WORDS].sort((a, b) => b.length - a.length).find((w) => t.startsWith(w) && !/[A-Z]/.test(t.charAt(w.length)));
}

/** Problems with a report, empty when it is fine or makes no status claim. */
export function reportProblems(text: string): string[] {
  const t = String(text ?? "");
  if (/^STATUS:/m.test(t)) return checkHandoff(t).errors.map((e) => `handoff: ${e}`);
  const s = openingStatus(t);
  if ((s === "VERIFIED" || s === "PARTIALLY VERIFIED") && !GEA_ID.test(t)) return [`claims ${s} without a GEA evidence record id`];
  return [];
}
