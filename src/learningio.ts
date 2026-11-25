// Phase 5 wiring: where learning state, intake and proposals live in the vault, and the user's Approve / Edit / Reject.
// I/O comes in as an argument (the MemoryIo that memoryio.ts builds from the Tauri commands), so node tests can run it.
// Every write stays under <vault>/Gideon/. The approve and reject functions are called only from the Knowledge page (command.ts):
// no mission, agent CLI or orchestrator code may import them (tests/learningio.test.ts checks this).
import { memoryAll, memoryApprovedWrite, memoryUserAction, type MemoryIo } from "./memorycli.ts";
import { emptyState, learningPass, failureSignals, proposalToMemory, renderProposal, setStatus, detectCorrection, conflictsWith, recordApplied, recordViolation, clean, LEARN_EVERY, type LearningState, type LProposal, type Signal } from "./learning.ts";
import { hasSecret, hashOf, mdSafe, redactMore, validateProposal, type Memory } from "./memory.ts";

export const STATE_FILE = "Gideon/Memory/Inbox/learning-state.json";
export const proposalPath = (id: string) => `Gideon/Proposals/${id}.md`;
export const inboxPath = (date: string) => `Gideon/Memory/Inbox/${date}.md`;

/** Every write goes through this: the path must be inside <vault>/Gideon/ with no way out. */
export function guardPath(vault: string, path: string): string {
  const root = `${vault.replace(/[\\/]+$/, "")}/Gideon/`;
  if (!vault || !path.startsWith(root) || /(^|[\\/])\.\.([\\/]|$)/.test(path.slice(root.length)) || /[\x00-\x1f]/.test(path)) throw new Error(`Refused: ${path} is outside the vault's Gideon folder.`);
  return path;
}
const guarded = (io: MemoryIo, vault: string): MemoryIo => ({ ...io, write: (p, t) => io.write(guardPath(vault, p), t) });

let lock: Promise<unknown> = Promise.resolve();
const serial = <T>(f: () => Promise<T>): Promise<T> => { const p = lock.then(f, f); lock = p.catch(() => {}); return p; };

const ID_OK = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,100}$/;
export const MAX_SIGNALS = 500, MAX_PROPOSALS = 200, MAX_SUPPRESSED = 500, MAX_EVIDENCE = 200;
const str = (v: unknown, max: number): string | null => (typeof v === "string" && v.length <= max ? v : null);
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const goodSignal = (v: unknown): v is Signal => isObj(v) && typeof v.id === "string" && ID_OK.test(v.id) && ["correction", "failure", "self-assessment"].includes(v.kind as string)
  && [v.key, v.text, v.task, v.session, v.at, v.ref].every((x) => str(x, 600) !== null);
const goodEvidence = (v: unknown) => isObj(v) && [v.task, v.session, v.ref].every((x) => str(x, 600) !== null);
const goodProposal = (v: unknown): v is LProposal => isObj(v) && typeof v.id === "string" && ID_OK.test(v.id) && ["raise", "retire"].includes(v.kind as string) && ["open", "approved", "rejected"].includes(v.status as string)
  && [v.created, v.key, v.rule].every((x) => str(x, 2000) !== null) && (v.target === undefined || (typeof v.target === "string" && ID_OK.test(v.target)))
  && Array.isArray(v.evidence) && v.evidence.length <= MAX_EVIDENCE && v.evidence.every(goodEvidence);
/** Reads the state file. Malformed entries are dropped, not fatal; only unparseable JSON throws (so a bad file is never overwritten silently). */
export function sanitizeState(raw: unknown): LearningState {
  const r = isObj(raw) ? raw : {}, st = emptyState();
  st.signals = (Array.isArray(r.signals) ? r.signals.filter(goodSignal) : []).slice(-MAX_SIGNALS);
  st.proposals = (Array.isArray(r.proposals) ? r.proposals.filter(goodProposal) : []).slice(-MAX_PROPOSALS);
  if (isObj(r.suppressed)) for (const [k, v] of Object.entries(r.suppressed).slice(0, MAX_SUPPRESSED)) if (k.length <= 600 && typeof v === "number" && Number.isInteger(v) && v >= 0 && k !== "__proto__") st.suppressed[k] = v;
  if (isObj(r.applied)) for (const [k, v] of Object.entries(r.applied).slice(0, MAX_SUPPRESSED)) {
    if (!ID_OK.test(k) || !isObj(v)) continue;
    const violated = (Array.isArray(v.violated) ? v.violated : []).filter((x): x is { task: string; session: string; at: string } => isObj(x) && [x.task, x.session, x.at].every((y) => str(y, 600) !== null)).slice(-50);
    st.applied[k] = { applied: typeof v.applied === "number" && Number.isInteger(v.applied) && v.applied >= 0 ? v.applied : 0, violated };
  }
  if (typeof r.missions === "number" && Number.isInteger(r.missions) && r.missions >= 0) st.missions = r.missions;
  return st;
}
export async function loadState(io: MemoryIo, vault: string): Promise<LearningState> {
  const text = await io.read(`${vault}/${STATE_FILE}`);
  if (!text.trim()) return emptyState();
  try { return sanitizeState(JSON.parse(text)); } catch { throw new Error("learning-state.json is damaged; fix or remove it."); }
}
const saveState = (io: MemoryIo, vault: string, s: LearningState) => io.write(`${vault}/${STATE_FILE}`, JSON.stringify(s, null, 1) + "\n");
async function writeNotes(io: MemoryIo, vault: string, ps: LProposal[]) {
  for (const p of ps) { const r = renderProposal(p); if (r.ok) await io.write(`${vault}/${proposalPath(p.id)}`, r.value); }
}

/** Intake note, one line per signal: redacted and Markdown-safe. */
export async function appendIntake(io: MemoryIo, vault: string, sigs: Signal[], date: string) {
  const path = `${vault}/${inboxPath(date)}`, old = await io.read(path);
  const rows = sigs.map((s) => `- ${s.at} ${s.kind} task=${mdSafe(redactMore(s.task)).slice(0, 80)} session=${mdSafe(redactMore(s.session)).slice(0, 80)}: ${mdSafe(redactMore(s.text)).replace(/\s+/g, " ").slice(0, 300)}`);
  await io.write(path, (old || `# Learning signals ${date}\n\n`) + rows.join("\n") + "\n");
}

/** A user chat message to GIDEON: a high-confidence correction becomes a signal (ambiguous ones wait for a light-model check, not run here). */
export function correctionSignal(text: string, task: string, session: string, at: string, rand = Math.random): Signal | null {
  const c = detectCorrection(text);
  if (!c || c.confidence !== "high") return null;
  return { id: `sig-${hashOf(`${at}|${task}|${c.rule}`).slice(0, 8)}-${Math.floor(rand() * 1e6).toString(36)}`, kind: "correction", key: c.rule, text: c.rule, task, session, at, ref: `chat:${session}:${task}` };
}
export async function recordCorrection(io: MemoryIo, vault: string, text: string, task: string, session: string, now = new Date()): Promise<void> {
  const sig = correctionSignal(text, task, session, now.toISOString());
  if (!vault || !sig) return;
  await serial(async () => {
    const g = guarded(io, vault);
    let st = await loadState(g, vault);
    // A correction that contradicts an approved rule means that rule was violated in this task.
    const clash = conflictsWith(sig.key, approvedRules((await memoryAll(io, vault)).notes));
    if (clash) st = recordViolation(st, clash.id, task, session, sig.at);
    await saveState(g, vault, { ...st, signals: [...st.signals, sig].slice(-MAX_SIGNALS) });
    await appendIntake(g, vault, [sig], sig.at.slice(0, 10));
  });
}

const approvedRules = (notes: Memory[]) => notes.filter((m) => m.type === "instruction" && m.status === "verified" && !!m.approved_by);

/** Run the pass now: state in, state out, proposal notes written. Returns what was raised. */
export async function runPass(io: MemoryIo, vault: string, outcomes: Record<string, unknown>[], now = new Date()) {
  return serial(async () => {
    const g = guarded(io, vault), st = await loadState(g, vault);
    const fails = failureSignals(outcomes, () => "").map((s) => ({ ...s, id: `fail-${hashOf(s.ref + s.key)}` }));
    const rules = approvedRules((await memoryAll(io, vault)).notes);
    const r = learningPass(st, fails, rules, now.toISOString());
    await saveState(g, vault, r.state);
    await writeNotes(g, vault, [...r.raise, ...r.retire]);
    return r;
  });
}
/** A mission finished: count it, and every LEARN_EVERY-th one run the pass (EVOLVE's duty: drafts only, never approves). Never throws. */
export async function missionFinished(io: MemoryIo, vault: string, readOutcomes: () => Promise<string>, now = new Date()): Promise<void> {
  if (!vault) return;
  try {
    const due = await serial(async () => {
      const g = guarded(io, vault), st = await loadState(g, vault), n = (st.missions ?? 0) + 1;
      await saveState(g, vault, { ...st, missions: n });
      return n % LEARN_EVERY === 0;
    });
    if (!due) return;
    const rows = String(await readOutcomes().catch(() => "")).split(/\r?\n/).flatMap((l) => { try { const r = JSON.parse(l); return r && typeof r === "object" ? [r] : []; } catch { return []; } });
    await runPass(io, vault, rows, now);
  } catch { /* learning never breaks a mission */ }
}

export async function openProposals(io: MemoryIo, vault: string): Promise<LProposal[]> {
  return (await loadState(io, vault)).proposals.filter((p) => p.status === "open");
}

/** USER ACTION ONLY (Knowledge page). Approve an open proposal; `edited` replaces the claim first, and is checked like any memory claim. */
export async function userApproveProposal(io: MemoryIo, vault: string, id: string, edited?: string, now = new Date()): Promise<string> {
  return serial(async () => {
    const g = guarded(io, vault), st = await loadState(g, vault);
    const p = st.proposals.find((x) => x.id === id);
    if (!p || p.status !== "open") throw new Error(`Proposal ${id} is not open any more. Refresh the Memory tab.`);
    let q = p;
    const notes = (await memoryAll(io, vault)).notes, rules = approvedRules(notes);
    if (p.kind === "retire") {
      if (edited !== undefined) throw new Error("Refused: a retire proposal has no text to edit.");
      if (!rules.some((m) => m.id === p.target)) throw new Error(`Refused: ${p.target} is not a verified, approved instruction memory (it may be retracted already). Reject this proposal.`);
    }
    if (edited !== undefined) {
      const claim = edited.replace(/\s+/g, " ").trim();
      if (!claim || hasSecret(claim)) throw new Error("Refused: the edited rule is empty or looks like it holds a secret.");
      q = { ...p, rule: clean(claim).slice(0, 2000) };
      const clash = conflictsWith(q.rule, rules);
      if (clash) throw new Error(`Refused: the edited rule contradicts the approved rule ${clash.id}: "${clash.claim.slice(0, 120)}". Retire that rule first.`);
    }
    let msg: string;
    if (q.kind === "retire") msg = await memoryUserAction(g, vault, "retract", q.target ?? "", "user", now);
    else {
      const m = proposalToMemory(q, "user");
      if (!m.ok) throw new Error(`Refused: ${m.error}`);
      const v = validateProposal(m.value);
      if (!v.ok) throw new Error(`Refused: ${v.error}`);
      msg = await memoryApprovedWrite(g, vault, v.value, now);
    }
    let next = setStatus({ ...st, proposals: st.proposals.map((x) => (x.id === id ? q : x)) }, id, "approved");
    if (q.kind === "raise") { // start applied/violated tracking for the new rule
      const mem = (await memoryAll(io, vault)).notes.find((x) => x.type === "instruction" && x.status === "verified" && !!x.approved_by && x.claim === clean(q.rule));
      if (mem && !next.applied[mem.id]) next = recordApplied(next, mem.id);
    }
    await saveState(g, vault, next);
    await writeNotes(g, vault, [next.proposals.find((x) => x.id === id)!]);
    return `approved ${id}: ${msg}`;
  });
}

/** USER ACTION ONLY. Reject: the proposal stays suppressed until its evidence doubles. */
export async function userRejectProposal(io: MemoryIo, vault: string, id: string): Promise<string> {
  return serial(async () => {
    const g = guarded(io, vault), st = await loadState(g, vault);
    const p = st.proposals.find((x) => x.id === id);
    if (!p || p.status !== "open") throw new Error(`Proposal ${id} is not open any more. Refresh the Memory tab.`);
    const next = setStatus(st, id, "rejected");
    await saveState(g, vault, next);
    await writeNotes(g, vault, [next.proposals.find((x) => x.id === id)!]);
    return `rejected ${id}`;
  });
}
