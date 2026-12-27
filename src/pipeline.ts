import { invoke } from "@tauri-apps/api/core";
import { ask } from "@tauri-apps/plugin-dialog";
import { type Node, el, esc } from "./types";
import { reportAfter } from "./mission";
import { appendOutcome } from "./outlog";
import { vaultProjectDir, projectFolder } from "./patterns";
import { fromPipeline } from "./taskrecord";
import { writeTaskFiles } from "./taskio";
import { mergeDecision } from "./approval";
import { pipelineGates, withGates, gateReasons } from "./capabilities/facts";
import { parseGate, gateFailText, gateNext } from "./gatecmd";
import { parseVerdictLine } from "./modelout";
import { overLimit, startOrNow } from "./sessionclock";
import { isAsking } from "./stall";
import { clipDiff, diffNeedsHuman } from "./taskstate";
import { isExternal, loadNvidiaModels, nvidiaModels, providerFor, retryCircuitOpen } from "./router";
import type { Settings } from "./types";

// A review pipeline: spec → build → four parallel reviews → approve or loop back (max 2 rounds) → merge or a human.
// The builder is a visible Claude Code console in its own git worktree; every other stage is a headless run:
// Claude (`claude -p`, read-only tools, in the worktree) or a local Ollama model fed the spec and the diff.

export interface PipelineHost {
  cwd: string;
  save(): void;
  runCli(cwd: string, cli: string, prompt: string): Promise<string>;
  git(args: string[], cwd: string): Promise<{ code: number; stdout: string; stderr: string }>;
  spawnBuilder(m: { title: string; command: string; cwd: string; sessionId: string; label: string }): Node | undefined;
  exists(id: string): boolean;
  ready(id: string): boolean;
  read(id: string, lines: number): string[];
  send(id: string, text: string): Promise<boolean>;
  keys(id: string, data: string): void;
  kill(id: string): void;
  onTurnDone(cb: (id: string) => void): () => void;
  notify(title: string, body: string): void;
  needs(id: string, title: string, body: string): void; // raise needs-you on a console, even if it is focused
  focus(id: string): void;
  edges(): void;
  appDir(sub: string): Promise<string>;
  showText(title: string, text: string): void;
  settings(): Settings;
  vault(): string;
  project(): string; // the board's name: the vault folder for this project's run logs
  memoryPack?(task: string): Promise<string>; // Phase 2 recall: relevant vault memory for this task, wrapped as data ("" = none)
}

type StageKey = "spec" | "builder" | "security" | "ux" | "ui" | "code" | "approver";
const REVIEWS: StageKey[] = ["security", "ux", "ui", "code"];
const LABEL: Record<StageKey, string> = { spec: "Spec writer", builder: "Builder", security: "Security review", ux: "UX review", ui: "UI design review", code: "Code review", approver: "Approver" };
const DEFAULT_MODELS: Record<StageKey, string> = { spec: "opus", builder: "opus", security: "opus", ux: "sonnet", ui: "sonnet", code: "sonnet", approver: "opus" };
const FOCUS: Record<string, string> = {
  security: "Security: injection, auth and access control, secrets in code or logs, unsafe file/shell/network use, dependency risks, data exposure. Also attack: fail-open paths, tests that only check the already-correct form, two parsers of one input, trust carried across a boundary, replay after an ambiguous outcome, weakened or masked checks, secrets in outputs, sibling call forms missed, defects introduced by the fix. Tag each security issue string REPRODUCED or SPECULATIVE.",
  ux: "User experience: the flows the spec describes actually work, clear feedback and error states, empty/loading states, keyboard use, nothing confusing or missing for the user.",
  ui: "UI design: consistency with the existing visual style and components, layout, spacing, typography, contrast and accessibility (labels, focus, not colour-only).",
  code: "Code quality: correctness against the spec, bugs and edge cases, simplicity (no needless abstraction), naming, duplication, tests for the change.",
};

type Verdict = { verdict: "pass" | "changes"; issues: string[]; model: string; raw?: string };
interface Run {
  id: string; base: string; branch: string; path: string; repo: string;
  stage: "spec" | "building" | "reviewing" | "fixing" | "approving" | "approved" | "merged" | "human" | "failed" | "stopped";
  spec?: string; builderId?: string; sessionId?: string; round: number; rounds: Record<string, Verdict>[];
  approver?: { verdict: "approve" | "human"; reasons: string[] }; doneSeen: number; log: { at: number; text: string }[];
  pending?: string; sentAt?: number; startedAt?: number; // builder launch, for the 4-hour cap
  files?: string[]; // changed files at the approver step, for the completion gates (engineering layer)
  gateExit?: number | null; // exit code of the pipeline's own gate this round (null = did not finish); undefined = no gate set
}
interface Data { request: string; models: Record<StageKey, string>; autoMerge: boolean; maxRounds: number; gate?: string; run?: Run; history: { at: number; request: string; outcome: string }[] }

/** Ollama models installed on this machine ("local:<name>" in the model pickers). */
let localModels: string[] = [];
export async function loadLocalModels() {
  const out = await invoke<{ code: number; stdout: string }>("run_cmd", { cwd: ".", program: "curl.exe", args: ["-s", "-m", "3", "http://localhost:11434/api/tags"], stdin: null }).catch(() => ({ code: 1, stdout: "" }));
  try { localModels = (JSON.parse(out.stdout).models ?? []).map((m: { name: string }) => m.name); } catch { localModels = []; }
  return localModels;
}
export const isLocal = isExternal; // local Ollama or NVIDIA: text-only, fed the spec and diff in the prompt
const GATE_SECS = 1800; // the gate's wall-clock cap; run_cmd kills the process tree at the limit (not cancelled by Start again: the run guard drops its result)

export function mountPipeline(body: HTMLElement, n: Node, host: PipelineHost) {
  const d: Data = (n.data ??= { request: "", models: { ...DEFAULT_MODELS }, autoMerge: false, maxRounds: 2, history: [] });
  d.models = { ...DEFAULT_MODELS, ...d.models };
  if (d.run?.builderId && ["building", "fixing"].includes(d.run.stage)) d.run.startedAt = startOrNow(d.run.startedAt, Date.now()); // saved before the cap: start the clock now
  const root = el("div", "pipe");
  body.append(root);
  const r = () => d.run;
  const busy = () => !!r() && ["spec", "building", "reviewing", "fixing", "approving"].includes(r()!.stage);
  const log = (text: string) => { r()?.log.unshift({ at: Date.now(), text }); host.save(); render(); writeRunLog(); };

  const recordedStage = new Map<string, string>();
  /** The run as Markdown in <repo>/.paddock/runs, rewritten at every step so an interrupted run leaves a record. */
  function writeRunLog() {
    const run = r();
    if (!run) return;
    const text = [
      `# Pipeline ${run.id} — ${run.stage}`, "", `- Request: ${d.request.trim()}`, `- Branch: ${run.branch} (from ${run.base.slice(0, 8)})`,
      `- Models: ${(Object.keys(LABEL) as StageKey[]).map((k) => `${k} ${d.models[k]}`).join(", ")}`, "",
      "## Spec", run.spec ?? "(not written yet)", "",
      ...run.rounds.flatMap((res, i) => [`## Round ${i + 1} reviews`, ...REVIEWS.filter((k) => res[k]).map((k) => `- **${LABEL[k]}** (${res[k].model}): ${res[k].verdict}${res[k].issues.map((x) => `\n  - ${x}`).join("")}`), ""]),
      ...(run.approver ? ["## Approver", `${run.approver.verdict}${run.approver.reasons.length ? ": " + run.approver.reasons.join(" ") : ""}`, ""] : []),
      "## Log", ...[...run.log].reverse().map((l) => `- ${new Date(l.at).toTimeString().slice(0, 5)} ${l.text}`), "",
    ].join("\n");
    invoke("write_file", { path: `${run.repo}/.paddock/runs/pipeline-${run.id}.md`, text }).catch(() => {});
    if (host.vault()) invoke("write_file", { path: `${host.vault()}/${vaultProjectDir(host.project())}/Runs/pipeline-${run.id}.md`, text }).catch(() => {});
    // The task record follows the stage, not every log line.
    if (recordedStage.get(run.id) !== run.stage) {
      recordedStage.set(run.id, run.stage);
      const rec = fromPipeline(d.request.trim(), run, projectFolder(host.project()), new Date().toISOString());
      void writeTaskFiles(run.repo, host.vault(), { ...rec, links: [...rec.links, `.paddock/runs/pipeline-${run.id}.md`] });
    }
  }
  loadLocalModels().then(render);
  loadNvidiaModels(host.settings()).then(render);

  /** Run one headless stage on Claude or a local model. */
  async function ask1(model: string, cwd: string, prompt: string, tools = "Read Grep Glob") {
    const cli = (m: string, p: string) => host.runCli(cwd, `claude -p --model ${m} --allowedTools ${tools} "Bash(git diff:*)" "Bash(git log:*)" --strict-mcp-config`, p);
    return (await providerFor(host.settings(), model, cli).ask(prompt)).text;
  }

  async function start() {
    if (!d.request.trim() || busy()) return;
    const top = await host.git(["rev-parse", "--show-toplevel"], host.cwd), head = await host.git(["rev-parse", "HEAD"], host.cwd);
    if (top.code || head.code) return host.notify("Pipeline", "This project needs a git repository with at least one commit.");
    const id = Date.now().toString(36), repo = top.stdout.trim();
    d.run = { id, repo, base: head.stdout.trim(), branch: `paddock/pipe-${id}`, path: `${repo}/.paddock/worktrees/pipe-${id}`, stage: "spec", round: 0, rounds: [], doneSeen: 0, log: [] };
    await invoke("write_file", { path: `${repo}/.paddock/.gitignore`, text: "*\n" });
    const add = await host.git(["worktree", "add", "-b", d.run.branch, d.run.path, d.run.base], repo);
    if (add.code) return fail(`Could not create the worktree: ${(add.stderr || add.stdout).slice(0, 300)}`);
    log(`Worktree ${d.run.branch} created from ${d.run.base.slice(0, 8)}.`);
    try {
      const pack = host.memoryPack ? await host.memoryPack(d.request).catch(() => "") : "";
      const spec = await ask1(d.models.spec, d.run.path, `You are the spec writer. Turn this feature request into a short implementation spec for this repository.
Read only what you need. Output Markdown, at most 60 lines: Goal; Scope (in / out); Files likely to change; Behaviour; Acceptance criteria (checkable); Risks.

Feature request:
${d.request.trim()}${pack ? `\n\n${pack}\nCarry what matters from these notes into the spec's Risks or Constraints.` : ""}`);
      d.run.spec = spec.trim();
      log(`Spec written (${LABEL.spec}, ${d.models.spec}).`);
      await launchBuilder();
    } catch (e) { fail(`Spec failed: ${String(e).slice(0, 300)}`); }
  }

  async function launchBuilder() {
    const run = r()!;
    run.stage = "building";
    run.startedAt = Date.now();
    run.sessionId = crypto.randomUUID();
    const dir = await host.appDir(`pipelines/${run.id}`);
    const contract = `${dir}/builder.md`;
    await invoke("write_file", { path: contract, text: [
      "You are the builder in a Gideon review pipeline, working in your own git worktree.",
      "Implement the spec you are given. Keep the change as small as the spec allows; match the codebase's style.",
      "Run the project's relevant tests or build as the plain command (for example npm test): no bash -c, no echo, no cd, no chaining, no 2>&1; report the exit status Claude Code shows for it (an error with the exit code on failure; no error means exit 0). Commit all your changes with a clear message (never push, never touch other branches).",
      "End your final message with a line that is exactly @@DONE, then 2-4 sentences: what changed and the test result.",
      "Four reviewers (security, UX, UI design, code) then read your diff; if they ask for changes you will get their issues to fix.",
    ].join("\n") });
    const model = isLocal(d.models.builder) ? "opus" : d.models.builder; // the builder edits files: always Claude
    const node = host.spawnBuilder({ title: "Builder", cwd: run.path, sessionId: run.sessionId, label: `${model} · builder · ${run.branch}`,
      // It works in its own worktree: edits, tests, builds and its own commits run without a prompt; anything else still asks.
      command: `claude --session-id ${run.sessionId} --model ${model} --permission-mode acceptEdits --append-system-prompt-file "${contract}" --allowedTools ${["git add:*", "git commit:*", "git status:*", "git diff:*", "git log:*", "npm test:*", "npm run build:*", "npx tsc:*"].map((x) => `"Bash(${x})"`).join(" ")}` });
    if (!node) return fail("Could not open the builder console.");
    run.builderId = node.id;
    run.pending = `# Spec\n${run.spec}\n\nImplement this spec now.`;
    log(`Builder started (${model}). It gets the spec when ready.`);
    host.edges();
  }

  const doneCount = (id: string) => host.read(id, 400).filter((l) => /^@@DONE\b/.test(l.replace(/^[\s│┃|⎿●>]+/, "").trim())).length;

  let trustedAt = 0, asking = false;
  // Deliver the builder's pending message once its console is ready; answer Claude Code's folder-trust prompt.
  const tick = setInterval(() => {
    if (!root.isConnected) return clearInterval(tick);
    const run = r();
    if (!run?.builderId || !["building", "fixing"].includes(run.stage)) return;
    const id = run.builderId;
    if (overLimit(run.startedAt, Date.now())) { // the 4-hour cap, by wall clock; the user decides what to do with the worktree
      host.kill(id);
      run.stage = "human";
      run.pending = undefined;
      outcome("human", ["builder stopped at the 4-hour limit"], "gideon");
      log("Stopped at the 4-hour limit");
      host.notify("Pipeline needs you", "The builder was stopped at the 4-hour limit.");
      return;
    }
    // A Claude Code permission prompt is the user's to answer: show needs-you, never type into it.
    if (isAsking(host.read(id, 40).join("\n"))) {
      if (!asking) { asking = true; host.needs(id, "Pipeline needs you", "The builder is waiting at a permission prompt"); }
      return;
    }
    asking = false;
    // Turn-end events can be missed (a board switch, a hook that never fired): a new @@DONE on a quiet console also counts.
    if (!run.pending) { if (host.ready(id) && doneCount(id) > run.doneSeen && Date.now() - (run.sentAt ?? 0) > 5000) builderDone(id); return; }
    if (/Yes, I trust this folder/.test(host.read(id, 30).join("\n"))) { if (Date.now() - trustedAt < 3000) return; trustedAt = Date.now(); host.keys(id, "\x1b[B"); setTimeout(() => host.keys(id, "\r"), 300); return; }
    if (!host.ready(id)) return;
    const text = run.pending;
    run.pending = undefined;
    run.sentAt = Date.now();
    run.doneSeen = doneCount(id);
    host.send(id, text);
    host.save();
  }, 1000);

  const unTurn = host.onTurnDone((id) => {
    if (!root.isConnected) return unTurn();
    const run = r();
    if (!run || id !== run.builderId || !["building", "fixing"].includes(run.stage) || run.pending) return;
    setTimeout(() => builderDone(id), 1500);
  });

  function builderDone(id: string) {
    const run = r();
    if (!run || id !== run.builderId || !["building", "fixing"].includes(run.stage) || run.pending) return;
    if (doneCount(id) <= run.doneSeen) return; // still talking, or asked the user something
    const lines = host.read(id, 200).map((l) => l.replace(/^[\s│┃|⎿●>]+/, "").trimEnd());
    const at = lines.map((l) => l.trim()).findLastIndex((l) => /^@@DONE\b/.test(l));
    log(`Builder finished round ${run.round + 1}: ${reportAfter(lines, at).slice(0, 200)}`);
    gate();
  }

  /** Run the pipeline's own gate command in the worktree before any review: a failure goes back to the builder (it uses a round) with the output.
   *  ponytail: the builder could still edit the script the gate calls (package.json); the reviewers see that diff. */
  async function gate() {
    const run = r()!;
    const g = parseGate(d.gate ?? "");
    run.gateExit = undefined;
    if (!g) return review();
    if ("error" in g) return fail(`Gate command refused: ${g.error}`);
    const cmd = (d.gate ?? "").trim();
    run.stage = "reviewing";
    // The gate must test what the reviewers diff and what merges: committed work only.
    const dirty = (await host.git(["status", "--porcelain"], run.path)).stdout.trim();
    if (d.run !== run) return;
    if (dirty) return fail("The builder left uncommitted changes, so the gate would test files that do not merge. Ask it to commit, then press Re-review.");
    log(`Running the gate: ${cmd}`);
    const out = await invoke<{ code: number; stdout: string; stderr: string }>("run_cmd", { cwd: run.path, program: g.program, args: g.args, stdin: null, timeoutSecs: GATE_SECS })
      .catch((e) => ({ code: null as number | null, stdout: "", stderr: String(e) }));
    if (d.run !== run) return; // "Start again" replaced this run while the gate ran
    run.gateExit = out.code;
    appendOutcome(run.repo, { kind: "review", mission: run.id, role: "gate", model: "none", verdict: out.code === 0 ? "pass" : "changes", gate_exit: out.code, review_rounds: run.round + 1 });
    const next = gateNext(out.code, run.round, d.maxRounds);
    if (next === "review") { log("Gate passed (exit 0)."); return review(); }
    const why = out.code === null ? "could not start" : `exit ${out.code}`;
    if (next === "human") {
      run.stage = "human";
      outcome("human", [`gate failed (${why})`], "gideon");
      log(`Gate failed (${why}) after ${d.maxRounds} rounds: needs you.`);
      host.notify("Pipeline needs you", `The gate still fails (${why}).`);
      return;
    }
    run.round++;
    run.files = undefined;
    run.stage = "fixing";
    run.pending = gateFailText(cmd, out.code, `${out.stdout}\n${out.stderr}`);
    log(`Gate failed (${why}): sent the output back to the builder (round ${run.round + 1} of ${d.maxRounds}).`);
  }

  async function review() {
    const run = r()!;
    run.stage = "reviewing";
    render();
    const diff = (await host.git(["diff", `${run.base}..HEAD`], run.path)).stdout;
    const stat = (await host.git(["diff", "--stat", `${run.base}..HEAD`], run.path)).stdout.trim();
    if (!diff.trim()) {
      const dirty = (await host.git(["status", "--porcelain"], run.path)).stdout.trim();
      return fail(dirty ? "The builder left uncommitted changes and no commits; ask it to commit, then press Re-review." : "The builder made no changes.");
    }
    const results: Record<string, Verdict> = {};
    const clipped = clipDiff(diff, 40000);
    if (diffNeedsHuman(clipped.truncated, REVIEWS.map((k) => d.models[k]), isLocal)) { // no model call: a builder cannot fix "too large", and a partial pass must not count
      run.stage = "human";
      outcome("human", ["diff too large for a text-only reviewer"], "gideon");
      log(`The diff is too large for the free (local/NVIDIA) reviewer: needs you. Review it yourself or pick Claude reviewers.`);
      host.notify("Pipeline needs you", "The diff is too large for the free reviewer.");
      return;
    }
    const unrun = await retryCircuitOpen(REVIEWS, async (k) => { // unrun: reviews that never ran (provider down, circuit open)
      const model = d.models[k];
      const prompt = `You are the ${LABEL[k]} reviewer in a code review pipeline. Focus only on: ${FOCUS[k]}
Review the change against the spec. ${isLocal(model) ? "The diff is below." : `See it with: git diff ${run.base}..HEAD (read surrounding files if needed).`}
Only flag real problems a reviewer would block on; ignore nits. End your answer with one line of JSON exactly like:
{"verdict":"pass","issues":[]}   or   {"verdict":"changes","issues":["file:line - problem - fix"]}

# Spec
${run.spec}

# Changed files
${stat}${isLocal(model) ? `\n\n# Diff\n${clipped.text}` : ""}`;
      try {
        const out = await ask1(model, run.path, prompt);
        const j = parseVerdictLine(out, { labels: ["pass", "changes"], keys: ["verdict", "issues"] });
        results[k] = j.ok ? { verdict: j.value.verdict === "pass" ? "pass" : "changes", issues: (j.value.issues as string[] | undefined) ?? [], model, raw: out.slice(-1500) }
          : { verdict: "changes", issues: [`Reviewer verdict refused (${j.reason}); treat as needing a look.`], model, raw: out.slice(-1500) };
      } catch (e) { throw new Error(`${LABEL[k]} (${model}): ${String(e).slice(0, 200)}`); }
      const rv = results[k];
      appendOutcome(run.repo, { kind: "review", mission: run.id, role: k, persona: k === "security" ? "CRITIC" : "SENTINEL", model, verdict: rv.verdict, findings: rv.verdict === "changes" ? { blocking: rv.issues.length, important: 0, minor: 0 } : { blocking: 0, important: 0, minor: rv.issues.length }, review_rounds: run.round + 1 });
      render();
    });
    // Not a review result: the builder must not be asked to "fix" it, and no round is used.
    if (unrun.length) return fail(`Review failed to run; press Re-review when the model answers again. ${unrun.map((f) => f.error).join("; ")}`);
    run.rounds.push(results);
    const failing = REVIEWS.filter((k) => results[k].verdict !== "pass");
    log(`Round ${run.round + 1} reviews: ${REVIEWS.map((k) => `${k} ${results[k].verdict}`).join(", ")}.`);
    if (!failing.length) return approve();
    if (run.round + 1 >= d.maxRounds) {
      run.stage = "human";
      log(`Still ${failing.length} review(s) asking for changes after ${d.maxRounds} rounds: needs you.`);
      host.notify("Pipeline needs you", `${failing.map((k) => LABEL[k]).join(", ")} still ask for changes.`);
      return;
    }
    run.round++;
    run.files = undefined; // changed files from before this fix are stale (kept out of the gates)
    run.stage = "fixing";
    run.pending = "Reviewers asked for changes. Fix each issue (or explain briefly why it is wrong), commit, and end with @@DONE.\n\n" +
      failing.map((k) => `## ${LABEL[k]}\n${results[k].issues.map((i) => `- ${i}`).join("\n")}`).join("\n\n");
    log(`Sent ${failing.length} review(s) back to the builder (round ${run.round + 1} of ${d.maxRounds}).`);
  }

  async function approve() {
    const run = r()!;
    run.stage = "approving";
    render();
    const stat = (await host.git(["diff", "--stat", `${run.base}..HEAD`], run.path)).stdout.trim();
    if (d.run !== run) return; // "Start again" replaced this run while we waited: an old approval must not touch the new one
    const last = run.rounds[run.rounds.length - 1];
    let changedFiles: string[] | null = null; // null = listing failed: the gate sends it to a person
    try {
      const nf = await host.git(["-c", "core.quotepath=false", "diff", "--name-only", "--no-renames", `${run.base}..HEAD`], run.path);
      if (nf.code === 0) changedFiles = nf.stdout.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
    } catch { /* changedFiles stays null */ }
    if (d.run !== run) return;
    try {
      const out = await ask1(d.models.approver, run.path, `You are the approver. All four reviews passed. Decide whether this change can merge to the main branch without a human.
Say "human" if anything is risky, unclear, beyond the spec, or touches security-sensitive areas in a way a person should see.
If you are not sure, answer "human": a wrong "human" costs one click, a wrong "approve" merges unreviewed work.
End with one line of JSON: {"verdict":"approve","confidence":"high","issues":[]} or {"verdict":"human","confidence":"low","issues":["reason"]}
confidence is optional: "high", "medium" or "low". "low" is never merged without a human.

# Spec
${run.spec}

# Changed files
${stat}

# Reviews
${REVIEWS.map((k) => `${LABEL[k]} (${last[k].model}): ${last[k].verdict}`).join("\n")}`);
      if (d.run !== run) return;
      const j = parseVerdictLine(out, { labels: ["approve", "human"], keys: ["verdict", "confidence", "issues"] });
      const reviews = Object.fromEntries(REVIEWS.map((k) => [k, last[k]?.verdict ?? "missing"]));
      run.files = host.settings().engineeringLayer ? changedFiles ?? undefined : undefined;
      const dec0 = mergeDecision({ approver: j.ok ? j.value : null, reviews, changedFiles, gateExit: run.gateExit }); // undefined when no gate is set
      // engineering layer: the completion gates may only add reasons for a person; an auto merge is an agent's, so gate 10 stays open
      const dec = host.settings().engineeringLayer ? withGates(dec0, pipelineGates({ request: d.request, branch: run.branch, reviews, files: changedFiles, merging: d.autoMerge, byUser: false, gateExit: run.gateExit }).gates) : dec0;
      run.approver = { verdict: dec.action === "merge" ? "approve" : "human", reasons: dec.action === "merge" ? [] : [...(j.ok ? [] : [`approver output refused (${j.reason})`]), ...dec.reasons] };
    } catch (e) { if (d.run !== run) return; run.approver = { verdict: "human", reasons: [`Approver failed: ${String(e).slice(0, 200)}`] }; }
    appendOutcome(run.repo, { kind: "approver", mission: run.id, role: "approver", model: d.models.approver, verdict: run.approver.verdict });
    if (run.approver.verdict === "approve") {
      run.stage = "approved";
      log("Approver: approve.");
      outcome("approve", [], "gideon");
      if (d.autoMerge) await merge("gideon"); else host.notify("Pipeline approved", "Ready to merge to your main branch.");
    } else {
      run.stage = "human";
      outcome("human", run.approver.reasons, "gideon");
      log(`Approver: needs a human. ${run.approver.reasons.join(" ")}`);
      host.notify("Pipeline needs you", run.approver.reasons.join(" ").slice(0, 200) || "The approver wants a human review.");
    }
  }

  const outcome = (decision: string, reasons: string[], who: "gideon" | "user") => {
    const run = r();
    if (run) appendOutcome(run.repo, { kind: "approval", mission: run.id, role: "approver", model: d.models.approver, verdict: decision, reasons, who });
  };

  let merging = false;
  async function merge(who: "gideon" | "user" = "user") {
    if (merging) return; // a double click must not merge (and log) twice
    merging = true;
    try { await merge1(who); } finally { merging = false; }
  }
  async function merge1(who: "gideon" | "user") {
    const run = r()!;
    if (run.stage === "merged") return;
    const id = ["-c", "user.name=Gideon", "-c", "user.email=gideon@localhost"];
    if (who === "user" && host.settings().engineeringLayer) { // the click always merges; the open gates go in the log
      const last = run.rounds.at(-1), open = gateReasons(pipelineGates({ request: d.request, branch: run.branch, reviews: Object.fromEntries(REVIEWS.map((k) => [k, last?.[k]?.verdict ?? "missing"])), files: run.files, merging: true, byUser: true, gateExit: run.gateExit }).gates);
      if (open.length) log(`Merging on your click; ${open[0]}`);
    }
    const m = await host.git([...id, "merge", "--no-ff", "--no-edit", run.branch], run.repo);
    if (m.code) {
      await host.git(["merge", "--abort"], run.repo);
      run.stage = "human";
      outcome("human", ["merge failed and was undone"], who);
      return log(`Merge failed and was undone (your branch is unchanged): ${(m.stderr || m.stdout).slice(0, 300)}`);
    }
    run.stage = "merged";
    outcome("merged", who === "gideon" ? ["approver approved, all reviews passed"] : ["merged by user"], who);
    await host.git(["worktree", "remove", "--force", run.path], run.repo);
    d.history.unshift({ at: Date.now(), request: d.request.trim(), outcome: `merged ${run.branch} after ${run.round + 1} round(s)` });
    d.history.splice(15);
    log(`Merged ${run.branch} into your current branch (not pushed).`);
    host.notify("Pipeline merged", d.request.trim().slice(0, 120));
  }

  async function discard() {
    const run = r();
    if (!run || !(await ask(`Discard this pipeline run? Its worktree and branch ${run.branch} are deleted.`, { kind: "warning" }))) return;
    outcome("discarded", ["discarded by user"], "user");
    await host.git(["worktree", "remove", "--force", run.path], run.repo);
    await host.git(["branch", "-D", run.branch], run.repo);
    d.history.unshift({ at: Date.now(), request: d.request.trim(), outcome: "discarded" });
    d.run = undefined;
    host.save(); render(); host.edges();
  }

  function fail(why: string) {
    const run = r();
    if (run) run.stage = "failed";
    log(why);
    host.notify("Pipeline stopped", why.slice(0, 200));
  }

  // ---------- view: the diagram, top to bottom ----------
  function modelPick(k: StageKey) {
    const s = el("select", "pipeModel");
    const opts: [string, string][] = [["opus", "Opus"], ["sonnet", "Sonnet"], ["haiku", "Haiku"], ["fable", "Fable"],
      ...(k === "builder" ? [] : [...localModels.map((m) => [`local:${m}`, `${m} (local)`] as [string, string]),
        ...nvidiaModels().map((m) => [`nv:${m}`, `${m.split("/").pop()} (NVIDIA)`] as [string, string])])];
    if (!opts.some(([v]) => v === d.models[k])) opts.push([d.models[k], d.models[k]]);
    s.append(...opts.map(([v, t]) => Object.assign(el("option", "", t), { value: v })));
    s.value = d.models[k];
    s.disabled = busy();
    s.title = k === "builder" ? "The builder edits files, so it always runs on Claude" : "Model for this stage; local models run on your machine through Ollama";
    s.onchange = () => { d.models[k] = s.value; host.save(); };
    return s;
  }
  function stage(k: StageKey, state: string, extra?: HTMLElement) {
    const row = el("div", `pstage ${state}`);
    row.append(el("span", "pdot"), el("b", "", LABEL[k]), modelPick(k), el("span", "pstate", state));
    if (extra) row.append(extra);
    return row;
  }
  function render() {
    const run = r(), last = run?.rounds[run.rounds.length - 1];
    const st = (k: StageKey): string => {
      if (!run) return "waiting";
      if (k === "spec") return run.spec ? "done" : run.stage === "spec" ? "running" : run.stage === "failed" ? "failed" : "waiting";
      if (k === "builder") return ["building", "fixing"].includes(run.stage) ? "running" : run.builderId ? "done" : "waiting";
      if (k === "approver") return run.stage === "approving" ? "running" : run.approver ? run.approver.verdict === "approve" ? "pass" : "human" : "waiting";
      if (run.stage === "reviewing" && (!last || run.rounds.length <= run.round)) return "running";
      return last?.[k]?.verdict ?? "waiting";
    };
    const parts: HTMLElement[] = [];
    const req = el("textarea", "orchTask");
    req.rows = 3;
    req.placeholder = "Feature request: what should be built? The pipeline writes a spec, builds it in its own branch, runs four reviews, and merges when the approver passes.";
    req.value = d.request;
    req.disabled = busy();
    req.oninput = () => { d.request = req.value; host.save(); go.disabled = !d.request.trim() || busy(); };
    const go = el("button", "primary", busy() ? "Running…" : run ? "Start again" : "Start pipeline");
    go.disabled = !d.request.trim() || busy();
    go.onclick = async () => {
      const old = d.run;
      if (old && old.stage !== "merged") { // "Start again" drops the old run: remove its worktree and branch like Discard does (already gone is fine)
        if (!(await ask(`Start again? The previous run's worktree and branch ${old.branch} are deleted, including any unmerged work.`, { kind: "warning" }))) return;
        await host.git(["worktree", "remove", "--force", old.path], old.repo).catch(() => {});
        await host.git(["branch", "-D", old.branch], old.repo).catch(() => {});
      }
      d.run = undefined; start();
    };
    const opts = el("div", "row");
    const auto = el("label", "mcheck");
    const cb = el("input");
    cb.type = "checkbox";
    cb.checked = d.autoMerge;
    cb.onchange = () => { d.autoMerge = cb.checked; host.save(); };
    auto.append(cb, document.createTextNode(host.settings().engineeringLayer ? "Merge to main when the approver passes. While the engineering layer is on, every run waits for your click, because some gate facts are not recorded yet" : "Merge to main when the approver passes (local merge, never pushed)"));
    const gin = el("input", "pgate");
    gin.placeholder = "Gate command (optional), e.g. npm run gate -- --fast";
    gin.title = "Gideon runs this plain command in the run's worktree after each build round, before the reviews. A non-zero exit goes back to the builder, and a merge needs exit 0. Empty = no gate. It runs the worktree's own scripts (which the builder can change) with Gideon's rights, outside any agent sandbox: use it only on projects you trust.";
    gin.value = d.gate ?? "";
    gin.disabled = busy();
    gin.onchange = () => { d.gate = gin.value.trim(); host.save(); };
    opts.append(auto, gin, el("span", "grow"), go);
    parts.push(req, opts);

    const flow = el("div", "pflow");
    flow.append(stage("spec", st("spec")), el("div", "parrow"), stage("builder", st("builder")), el("div", "parrow"));
    const grid = el("div", "previews");
    for (const k of REVIEWS) {
      const v = last?.[k];
      const det = v?.issues.length ? Object.assign(el("details"), { innerHTML: `<summary>${v.issues.length} issue${v.issues.length > 1 ? "s" : ""}</summary><ul>${v.issues.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>` }) : undefined;
      grid.append(stage(k, st(k), det));
    }
    flow.append(grid, el("div", "parrow"), el("small", "hint pwait", `wait for all 4 reviews · changes go back to the builder (max ${d.maxRounds} rounds)${run ? ` · round ${run.round + 1}` : ""}`),
      el("div", "parrow"), stage("approver", st("approver")));
    const end = el("div", "pend " + (run?.stage ?? ""));
    end.textContent = !run ? "→ merge to main, or needs human review" : { merged: "Merged to your current branch", human: "Needs human review", failed: "Stopped: see the log", approved: "Approved: ready to merge", stopped: "Stopped" }[run.stage as string] ?? "…";
    flow.append(el("div", "parrow"), end);
    parts.push(flow);

    if (run) {
      const acts = el("div", "row");
      const b = (label: string, on: () => void, cls = "") => { const x = el("button", cls, label); x.onclick = on; acts.append(x); };
      if (run.builderId && host.exists(run.builderId)) b("Builder console", () => host.focus(run.builderId!));
      if (run.spec) b("Spec", () => host.showText("Spec", run.spec!));
      if (["approved", "human"].includes(run.stage)) b("Merge to main", () => merge("user"), "primary");
      if (["human", "failed"].includes(run.stage) && run.builderId) b("Re-review", () => { run.files = undefined; run.stage = "reviewing"; gate(); });
      if (["human", "failed"].includes(run.stage) && run.builderId) b("Send back to builder", () => { run.files = undefined; run.stage = "fixing"; run.pending = "A human asked for another pass: re-check the reviews' issues, fix what's left, commit, and end with @@DONE."; render(); });
      if (!["merged"].includes(run.stage)) b("Discard", () => discard());
      parts.push(acts);
      const lg = el("div", "orchLog");
      run.log.slice(0, 8).forEach((l) => lg.append(el("div", "", `${new Date(l.at).toTimeString().slice(0, 5)}  ${l.text}`)));
      parts.push(lg);
    }
    if (d.history.length) {
      const h = el("details", "mhistory");
      h.append(el("summary", "", `Past runs (${d.history.length})`), ...d.history.map((x) => el("div", "hint", `${new Date(x.at).toLocaleDateString()} · ${x.outcome} · ${x.request.slice(0, 80)}`)));
      parts.push(h);
    }
    root.replaceChildren(...parts);
  }
  render();
}
