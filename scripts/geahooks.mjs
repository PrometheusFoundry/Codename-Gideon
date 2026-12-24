// GEA event hooks, propose-only. An event (a failed CI run, a pull-request event, a gardening schedule) becomes a PROPOSAL file under
// .gea/proposals/. Nothing here runs a command, spawns a process or changes code: a proposal is text that a person approves or rejects,
// and GIDEON picks up an approved one as a normal task. Event fields are untrusted text; they are shown, never executed.
import { createHash } from "node:crypto";

export const PROPOSAL_SCHEMA = "gea.proposal/1";
export const EVENTS = {
  "ci-failure": { title: (e) => `CI failed${e.ref ? ` on ${e.ref}` : ""}${e.check ? ` (${e.check})` : ""}: reproduce and diagnose`, command: "node scripts/gea.mjs verify --profile standard", playbook: "gideon-debug" },
  "pr-event": { title: (e) => `Pull request ${e.number ? `#${e.number} ` : ""}${e.action || "updated"}: verify and review`, command: "node scripts/gea.mjs verify --profile standard", playbook: "gideon-review" },
  "garden-due": { title: () => "Scheduled gardening pass: report drift and cleanup candidates", command: "node skills/engineering/verification/gideon-verify.mjs garden", playbook: "gideon-refactor" },
};
/** The command is fixed per event kind and never built from event input. */
export const KINDS = Object.keys(EVENTS);

const clean = (v, n = 120) => String(v ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
const sha = (s) => createHash("sha256").update(s).digest("hex");

/** Build a proposal for an event. Throws on an unknown kind. `now` is injectable for tests. */
export function buildProposal(kind, raw = {}, now = new Date()) {
  const def = EVENTS[kind];
  if (!def) throw new Error(`unknown event kind "${kind}"; use ${KINDS.join(", ")}`);
  const full = [raw.ref, raw.number, raw.check, raw.url].map((v) => String(v ?? ""));
  if (kind !== "garden-due" && !full.some((v) => v.trim())) throw new Error(`${kind} needs at least one of --ref, --number, --check, --url so separate events stay separate`);
  const e = { ref: clean(raw.ref, 80), check: clean(raw.check, 60), number: /^\d{1,7}$/.test(String(raw.number ?? "")) ? String(raw.number) : "", action: clean(raw.action, 40), url: /^https:\/\/[^\s]{1,200}$/.test(String(raw.url ?? "")) ? String(raw.url) : "" };
  // One open proposal per distinct event: the garden one per day, the others per ref/number/check.
  const dedupeKey = sha([kind, kind === "garden-due" ? now.toISOString().slice(0, 10) : full.join("|")].join(":")).slice(0, 16);
  return {
    schema: PROPOSAL_SCHEMA, id: `prop-${now.toISOString().replace(/[-:.TZ]/g, "").slice(0, 17)}-${kind}-${dedupeKey.slice(0, 6)}`, kind, dedupeKey,
    title: def.title(e), detail: [e.url && `Source: ${e.url}`, e.action && `Action: ${e.action}`].filter(Boolean).join("\n"),
    command: def.command, playbook: def.playbook,
    status: "proposed", autoRun: false, requiresApproval: true, createdAt: now.toISOString(),
  };
}

/** True for a well-formed proposal that still cannot run by itself. */
export function validProposal(p) {
  return !!p && p.schema === PROPOSAL_SCHEMA && KINDS.includes(p.kind) && p.autoRun === false && p.requiresApproval === true
    && ["proposed", "approved", "rejected"].includes(p.status) && p.command === EVENTS[p.kind].command && typeof p.id === "string" && /^prop-[\w-]+$/.test(p.id);
}

/** Skip a new proposal when an open one with the same dedupeKey exists. */
export const isDuplicate = (existing, p) => existing.some((x) => x.dedupeKey === p.dedupeKey && x.status === "proposed");

/** Record a human decision. Only a proposed item can be decided; this never executes anything. */
export function decide(p, decision, by, now = new Date()) {
  if (!validProposal(p)) throw new Error("not a valid proposal");
  if (p.status !== "proposed") throw new Error(`already ${p.status}`);
  if (decision !== "approved" && decision !== "rejected") throw new Error('decision must be "approved" or "rejected"');
  if (!clean(by, 60)) throw new Error("name who decided (--by)");
  return { ...p, status: decision, decidedBy: clean(by, 60), decidedAt: now.toISOString() };
}
