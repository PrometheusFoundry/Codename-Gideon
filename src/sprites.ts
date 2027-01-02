import type { Extra, Persona } from "./personas";

// 8-bit sprites: a 16x16 bust per persona on a 20x20 canvas, drawn as merged <rect> runs (crisp at any scale).
// Animation is pure CSS on named groups (.spBody bob, .spEyes blink, .spF1/.spF2 typing frames, .spFx glyph),
// keyed by the state class on the <svg>, so a re-render with the same state never restarts it.

export type SpriteState = "waiting" | "running" | "failed" | "queued" | "done" | "idle";
type Grid = string[];

const SHORT_FACE: Grid = ["...KSESSSSESK...", "...KSSSSSSSSK...", "...KSSSMMSSSK...", "....KSSSSSSK....", ".....KKSSKK....."];
const HEADS: Record<Persona["head"], Grid> = {
  short: ["................", ".....KKKKKK.....", "....KHHHHHHK....", "...KHHHHHHHHK...", "...KHSSSSSSHK...", "...KSSSSSSSSK...", ...SHORT_FACE],
  swept: ["................", ".....KKKKKK.....", "....KHHHHHHK....", "...KHHHHHHHHK...", "...KHHSSSSSSK...", "...KHSSSSSSSK...", ...SHORT_FACE],
  bun: ["......KKKK......", ".....KHHHHK.....", "....KHHHHHHK....", "...KHHHHHHHHK...", "...KHSSSSSSHK...", "...KSSSSSSSSK...", ...SHORT_FACE],
  bald: ["................", ".....KKKKKK.....", "....KSSSSSSK....", "...KSSSSSSSSK...", "...KSSSSSSSSK...", "...KSSSSSSSSK...", ...SHORT_FACE],
  long: ["................", ".....KKKKKK.....", "....KHHHHHHK....", "...KHHHHHHHHK...", "..KHHSSSSSSHHK..", "..KHSSSSSSSSHK..", "..KHSESSSSESHK..", "..KHSSSSSSSSHK..", "..KHSSSMMSSSHK..", "..KHHKSSSSKHHK..", "..KHHKKSSKKHHK.."],
  helmet: ["................", ".....KKKKKK.....", "....KHHHHHHK....", "...KHHHHHHHHK...", "...KHHHHHHHHK...", "...KHVEVVVVHK...", "...KHVVVVVVHK...", "...KHHHHHHHHK...", "...KHHPPPPHHK...", "....KHHHHHHK....", ".....KKHHKK....."],
  openhelmet: ["................", "....KKKKKKKK....", "...KLLLLLLLLK...", "..KLLHHHHHHLLK..", "..KLHSSSSSSHLK..", "..KLSSSSSSSSLK..", "..KLSESSSSESLK..", "..KLSSSSSSSSLK..", "..KLSSSMMSSSLK..", "..KLLSSSSSSLLK..", "...KLLLLLLLLK..."],
  hood: ["................", ".....KKKKKK.....", "....KHHHHHHK....", "...KHHHHHHHHK...", "..KHHssssssHHK..", "..KHsSSSSSSsHK..", "..KHSESSSSESHK..", "..KHSSSSSSSSHK..", "..KHSSSMMSSSHK..", "..KHHSSSSSSHHK..", "..KHHKKSSKKHHK.."],
};
const TORSO: Record<Persona["torso"], Grid> = {
  suit: ["...KKOOCCOOKK...", "..KOOOOCCOOOOK..", ".KOOOOOAAOOOOOK.", ".KOOOOOOOOOOOOK.", ".KoOOOOOOOOOOoK."],
  armor: ["..KKOOOCCOOOKK..", ".KLLOOOCCOOOLLK.", "KLLLOOOAAOOOLLLK", "KoLOOOOOOOOOOLoK", "KooOOOOOOOOOOooK"],
};

const run = (y: number, x0: number, x1: number, c: string) => Array.from({ length: x1 - x0 + 1 }, (_, i) => [x0 + i, y, c] as [number, number, string]);
/** Pixel overrides per extra, as [col, row, char] on the 16x16 character grid. X pixels glow (pulse). */
const EXTRA: Record<Extra, [number, number, string][]> = {
  stubble: run(9, 5, 10, "s"),
  smirk: [[7, 8, "S"], [8, 8, "M"], [9, 8, "M"], [9, 7, "s"]],
  headset: [[3, 5, "P"], [3, 6, "P"], [3, 7, "P"], [12, 5, "P"], [12, 6, "P"], [12, 7, "P"], [4, 8, "P"], [5, 9, "P"], [6, 9, "X"]],
  cables: [[13, 6, "A"], [14, 7, "A"], [14, 8, "P"], [13, 9, "A"], [14, 10, "P"]],
  visor: [...run(6, 4, 11, "V"), [5, 6, "W"]],
  implant: [[10, 6, "X"], [11, 5, "G"], [11, 6, "G"]],
  implants: [[5, 2, "X"], [6, 2, "X"], [4, 3, "I"], [10, 3, "I"], [11, 4, "X"], [11, 5, "I"]],
  mask: [...run(7, 5, 10, "P"), [5, 8, "P"], [6, 8, "P"], [7, 8, "Q"], [8, 8, "Q"], [9, 8, "P"], [10, 8, "P"], [6, 9, "P"], [7, 9, "Q"], [8, 9, "Q"], [9, 9, "P"]],
  glow: [[2, 13, "X"], [13, 13, "X"], [1, 13, "X"], [14, 13, "X"]],
  orbit: [],
};
const FX: Record<SpriteState, [number, number][]> = {
  waiting: [[17, 0], [17, 1], [17, 2], [17, 4]],
  done: [[15, 2], [16, 3], [17, 2], [18, 1], [19, 0]],
  failed: [[15, 0], [19, 0], [16, 1], [18, 1], [17, 2], [16, 3], [18, 3], [15, 4], [19, 4]],
  queued: [[15, 4], [17, 4], [19, 4]],
  idle: [[15, 0], [16, 0], [17, 0], [18, 0], [17, 1], [16, 2], [15, 3], [16, 3], [17, 3], [18, 3]],
  running: [],
};
const FX_C: Record<SpriteState, string> = { waiting: "#e8b048", done: "#6db86d", failed: "#d94545", queued: "#5a8fd4", idle: "#888888", running: "" };
const OX = 2, OY = 2; // character offset on the 20x20 canvas

/** Merge horizontal runs of one colour into rects. */
function rects(px: Map<string, string>, only?: (x: number, y: number) => boolean) {
  const out: string[] = [];
  for (let y = 0; y < 20; y++) for (let x = 0; x < 20;) {
    const c = px.get(`${x},${y}`);
    if (!c || (only && !only(x, y))) { x++; continue; }
    let w = 1;
    while (x + w < 20 && px.get(`${x + w},${y}`) === c && (!only || only(x + w, y))) w++;
    out.push(`<rect x="${x}" y="${y}" width="${w}" height="1" fill="${c}"/>`);
    x += w;
  }
  return out.join("");
}

const cache = new Map<string, string>();
/** The persona's sprite as an inline SVG string, `size` CSS pixels square. */
export function sprite(p: Persona, state: SpriteState, size = 40): string {
  const key = `${p.id}|${state}|${size}`, hit = cache.get(key);
  if (hit) return hit;
  const col: Record<string, string> = { K: "#14110f", H: p.hairC, S: p.skin[0], s: p.skin[1], E: p.eye ?? "#1a1a1a", M: "#9b4a3c", O: p.outfit[0], o: p.outfit[1], C: p.outfit[1], L: p.outfit[2],
    A: p.accent, X: p.accent, V: p.accent, W: "#f5fbff", I: "#3fc1d9", G: "#7d8792", P: "#2b2f36", Q: "#5c6168" };
  const grid = [...HEADS[p.head], ...TORSO[p.torso]].map((r) => r.split(""));
  for (const e of p.extras) for (const [x, y, c] of EXTRA[e]) if (grid[y]) grid[y][x] = c;
  const body = new Map<string, string>(), eyes = new Map<string, string>(), glow = new Map<string, string>();
  grid.forEach((row, y) => row.forEach((c, x) => {
    if (c === ".") return;
    // STANDBY is an empty suit: a dark silhouette with an accent outline, no face.
    const v = p.ghost ? (c === "K" ? p.accent : "#0e1622") : col[c];
    (c === "E" && !p.ghost ? eyes : c === "X" ? glow : body).set(`${x + OX},${y + OY}`, v);
  }));
  const svgParts = [`<g class="spBody${p.ghost ? " spGhost" : ""}">${rects(body)}<g class="spEyes">${rects(eyes)}</g><g class="spGlow">${rects(glow)}</g></g>`];
  if (state === "running") {
    // Laptop seen from behind, accent logo pulsing, hands alternating on the keys.
    const lap = new Map<string, string>();
    for (let x = 6; x <= 13; x++) { lap.set(`${x},15`, "#14110f"); }
    for (let y = 16; y <= 18; y++) for (let x = 6; x <= 13; x++) lap.set(`${x},${y}`, x === 6 || x === 13 ? "#14110f" : "#3a3f47");
    for (let x = 5; x <= 14; x++) lap.set(`${x},19`, "#14110f");
    svgParts.push(`<g class="spLap">${rects(lap)}<rect class="spLogo" x="9" y="17" width="2" height="1" fill="${p.accent}"/></g>`,
      `<g class="spF1"><rect x="5" y="17" width="1" height="1" fill="${p.skin[0]}"/><rect x="14" y="16" width="1" height="1" fill="${p.skin[0]}"/></g>`,
      `<g class="spF2"><rect x="5" y="16" width="1" height="1" fill="${p.skin[0]}"/><rect x="14" y="17" width="1" height="1" fill="${p.skin[0]}"/></g>`);
  }
  if (FX[state].length) svgParts.push(`<g class="spFx">${FX[state].map(([x, y]) => `<rect x="${x}" y="${y}" width="1" height="1" fill="${FX_C[state]}"/>`).join("")}</g>`);
  if (p.extras.includes("orbit")) svgParts.push(`<g class="spOrb"><rect x="18" y="6" width="1" height="1" fill="${p.accent}"/></g>`);
  const out = `<svg class="sp st-${state}" width="${size}" height="${size}" viewBox="0 0 20 20" shape-rendering="crispEdges" aria-hidden="true">${svgParts.join("")}</svg>`;
  cache.set(key, out);
  return out;
}

// ---------- GIDEON's state orb (reusable). Pure CSS: styles live under "Agents and knowledge (wave 2)" in styles.css. ----------
export type OrbState = "idle" | "thinking" | "working" | "delegating" | "verifying" | "listening" | "speaking" | "needs" | "error" | "done";
export const ORB_TXT: Record<OrbState, string> = { idle: "Idle", thinking: "Thinking", working: "Working", delegating: "Delegating", verifying: "Verifying", listening: "Listening", speaking: "Speaking", needs: "Needs you", error: "Error", done: "Done" };
/** Maps a hive CellState onto an orb state (queued reads as thinking). */
export const orbState = (s: string): OrbState => (({ running: "working", queued: "thinking", waiting: "needs", failed: "error", done: "done" }) as Record<string, OrbState>)[s] ?? "idle";
const VERIFIERS = ["sentinel", "critic", "aegis"], NOT_WORKERS = new Set(["gideon", "standby", "scribe", ...VERIFIERS]);
/** GIDEON's orb from facts Gideon really has: the crew's hive states and the voice state machine. Nothing here is guessed.
 * Only these sources drive the extra states: delegating = GIDEON runs while a specialist sub-agent runs; verifying = a verifier
 * (SENTINEL, CRITIC, AEGIS) is running or queued; listening / speaking / thinking(transcribing) = the voice state. Order = urgency. */
export function gideonOrb(crew: Record<string, { state: string }>, voice = "off"): OrbState {
  const st = (id: string) => crew[id]?.state ?? "idle", base = orbState(st("gideon"));
  if (base === "needs" || base === "error") return base;
  if (voice === "listening") return "listening";
  if (voice === "speaking") return "speaking";
  if (VERIFIERS.some((v) => st(v) === "running" || st(v) === "queued")) return "verifying";
  if (base === "working") return Object.keys(crew).some((k) => !NOT_WORKERS.has(k) && st(k) === "running") ? "delegating" : "working";
  if (base === "idle" && (voice === "transcribing" || voice === "thinking")) return "thinking";
  return base;
}
/** One animated orb as an HTML string. `size` is CSS pixels. Motion is switched off by prefers-reduced-motion (the colour still shows the state). */
export const orbHtml = (state: OrbState = "idle", size = 56) =>
  `<span class="gdOrb o-${state}" style="--s:${size}px" role="img" aria-label="GIDEON: ${ORB_TXT[state]}"><i class="oR"></i><i class="oR b"></i><i class="oC"></i></span>`;
/** Mounts an orb into `host`; call set() to change state without restarting the animation of the others. */
export function mountOrb(host: HTMLElement, state: OrbState = "idle", size = 56) {
  host.innerHTML = orbHtml(state, size);
  const o = host.firstElementChild as HTMLElement;
  return { set(s: OrbState) { o.className = `gdOrb o-${s}`; o.setAttribute("aria-label", `GIDEON: ${ORB_TXT[s]}`); } };
}
