// Scenario harness for the IO ports: an in-memory fake vault, deterministic random draws, and a recorder.
// A scenario = initial files + steps (function, args, return value or error message) + final files + the write order.
import { wellFormed } from "./util.ts";
import type { MemoryIo } from "../../src/memorycli.ts";

export type IoOpts = { readError?: { suffix: string; message: string }; listError?: string; listCount?: number; writeError?: { suffix: string; message: string } };

/** list() mimics the Rust list_files: relative, "/" separated, hidden folders skipped. A Map keeps the position of an overwritten key, as the Rust fake does. */
export class Sc {
  files = new Map<string, string>();
  writes: string[] = [];
  steps: { fn: string; io: IoOpts; args: unknown; out: unknown }[] = [];
  draws: number[] = [];
  private n = 0;
  name: string; initial: Record<string, string>; ioOpts: IoOpts; private prefix: number[];
  constructor(name: string, initial: Record<string, string> = {}, ioOpts: IoOpts = {}, prefix: number[] = []) {
    this.name = name; this.initial = initial; this.ioOpts = ioOpts; this.prefix = prefix;
    for (const [k, v] of Object.entries(initial)) this.files.set(k, v);
  }
  rng = () => { const v = this.draws.length < this.prefix.length ? this.prefix[this.draws.length] : ((this.n++ * 7919) % 1000) / 1000; this.draws.push(v); return v; };
  io: MemoryIo = {
    list: async (root) => {
      if (this.ioOpts.listError) throw new Error(this.ioOpts.listError);
      if (this.ioOpts.listCount) return Array.from({ length: this.ioOpts.listCount }, (_, i) => `Global/n${i}.md`);
      return [...this.files.keys()].filter((k) => k.startsWith(root + "/") && k.endsWith(".md") && !k.slice(root.length + 1).split("/").some((p) => p.startsWith("."))).map((k) => k.slice(root.length + 1));
    },
    read: async (p) => { const e = this.ioOpts.readError; if (e && p.endsWith(e.suffix)) throw new Error(e.message); return this.files.get(p) ?? ""; },
    write: async (p, t) => { const e = this.ioOpts.writeError; if (e && p.endsWith(e.suffix)) throw new Error(e.message); this.writes.push(p); this.files.set(p, t); },
  };
  /** Run one call: Math.random is the scenario's draw stream, so default-random code paths are repeatable. */
  async step(fn: string, args: Record<string, unknown>, f: () => Promise<unknown>) {
    const real = Math.random; Math.random = this.rng;
    let out: unknown;
    try { out = { ok: (await f()) ?? null }; } catch (e) { out = { error: (e as Error).message }; } finally { Math.random = real; }
    const rec = wellFormed({ fn, io: JSON.parse(JSON.stringify(this.ioOpts)), args, out: JSON.parse(JSON.stringify(out)) });
    this.steps.push(rec);
    return out as { ok?: any; error?: string };
  }
  /** Put a file in the vault outside the code under test (a hand edit or a planted note); recorded so Rust replays it. */
  plant(path: string, text: string) { this.files.set(path, text); this.steps.push({ fn: "plant", io: {}, args: { path, text }, out: { ok: null } }); }
  done() {
    return wellFormed({ name: this.name, initial: this.initial, draws: this.draws, steps: this.steps, filesAfter: Object.fromEntries(this.files), writes: this.writes });
  }
}
