// Learning proposals: the shapes the Memory tab shows and `clean`, the one text filter the UI runs synchronously. The learning pass itself runs in Rust (gideon-core learning.rs, learningio.rs).
import { SECRETS } from "./outcomes.ts";
import { redactMore } from "./memory.ts";

export type Signal = { id: string; kind: "correction" | "failure" | "self-assessment"; key: string; text: string; task: string; session: string; at: string; ref: string };
export type Evidence = { task: string; session: string; ref: string };
export type LProposal = { id: string; kind: "raise" | "retire"; status: "open" | "approved" | "rejected"; created: string; key: string; rule: string; evidence: Evidence[]; target?: string };

// ---- intake ----
/** Zero-width and bidi controls are stripped so the text shown is the text stored. */
const INVISIBLE = /[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g;
export const clean = (s: string) => redactMore(SECRETS.reduce((t, re) => t.replace(re, "[redacted]"), String(s))).replace(INVISIBLE, "").replace(/[\x00-\x1f\x7f]/g, " ").replace(/\s+/g, " ").trim();
