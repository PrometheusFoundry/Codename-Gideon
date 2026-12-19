// The pipeline's own gate: one plain command (for example `npm run gate -- --fast`) that Gideon runs itself in the run's worktree,
// so "tests pass" is a recorded exit code, not the builder's word. Pure, no imports, so node tests can run it.

export type GateCmd = { program: string; args: string[] };

const SHELLISH = /[&|;<>`"'$%^()\r\n]/; // no shell runs it, so these could only mean the user expected one
const CMD_SHIMS = new Set(["npm", "npx", "pnpm", "yarn"]); // Windows ships these as .cmd files, which CreateProcess does not find by bare name

/** "" = no gate (the pipeline behaves as before). Otherwise a program and its arguments, split on spaces, or an error to show the user. */
export function parseGate(text: string, windows = true): GateCmd | { error: string } | null {
  const t = text.trim();
  if (!t) return null;
  if (SHELLISH.test(t)) return { error: "Use one plain command: no quotes, pipes, redirects, variables or chaining." };
  const [p, ...args] = t.split(/\s+/);
  const program = windows && CMD_SHIMS.has(p.toLowerCase()) ? `${p}.cmd` : p;
  return { program, args };
}

/** After a gate run: go on to the reviews, send it back to the builder (uses a round), or stop for a person at the round cap. */
export function gateNext(code: number | null, round: number, maxRounds: number): "review" | "fix" | "human" {
  return code === 0 ? "review" : round + 1 >= maxRounds ? "human" : "fix";
}

/** The message that sends a failed gate back to the builder: the command, its exit code, and the end of its output. */
export function gateFailText(cmd: string, code: number | null, output: string, lines = 60): string {
  const tail = output.split(/\r?\n/).filter((l) => l.trim()).slice(-lines).join("\n");
  return `The pipeline ran the gate \`${cmd}\` in your worktree and it ${code === null ? "could not start" : `exited ${code} (the 30-minute time limit also ends it with a non-zero code)`}. Fix the cause (never weaken or skip a test to make it pass), commit, and end with @@DONE.\n\n# Gate output (last ${lines} lines)\n${tail || "(no output)"}`;
}
