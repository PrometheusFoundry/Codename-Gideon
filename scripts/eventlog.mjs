// Append-only event log, an idea from Noodle's `event emit` (reference only, no code copied).
// Usage: node scripts/eventlog.mjs emit <type> [--payload <json>]   |   node scripts/eventlog.mjs tail [n]
// Writes one JSON line to %USERPROFILE%\.paddock\events.jsonl (override: GIDEON_EVENTS_FILE).
// It records facts for GIDEON to read. It does not schedule or dispatch anything.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const eventsFile = () => process.env.GIDEON_EVENTS_FILE || path.join(os.homedir(), ".paddock", "events.jsonl");

export function buildEvent(type, payload, now = new Date()) {
  if (!/^[a-z][a-z0-9_.-]{0,63}$/i.test(type || "")) throw new Error(`bad event type: ${JSON.stringify(type)}`);
  let p = null;
  if (payload !== undefined) {
    try { p = JSON.parse(payload); } catch { throw new Error("payload is not valid JSON"); }
  }
  return { ts: now.toISOString(), type, payload: p };
}

export function emit(type, payload, file = eventsFile()) {
  const ev = buildEvent(type, payload);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, JSON.stringify(ev) + "\n");
  return ev;
}

export function tail(n = 20, file = eventsFile()) {
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, "utf8").split("\n").filter(Boolean).slice(-n).map((l) => JSON.parse(l));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, a, ...rest] = process.argv.slice(2);
  try {
    if (cmd === "emit") {
      const i = rest.indexOf("--payload");
      console.log(JSON.stringify(emit(a, i >= 0 ? rest[i + 1] : undefined)));
    } else if (cmd === "tail") {
      for (const e of tail(a ? Number(a) : 20)) console.log(JSON.stringify(e));
    } else { console.error("usage: eventlog.mjs emit <type> [--payload <json>] | tail [n]"); process.exit(2); }
  } catch (e) { console.error(`eventlog FAILED: ${e.message}`); process.exit(1); }
}
