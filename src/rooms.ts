import type { Extra, Persona } from "./personas.ts";

// Pixel-art agent workspaces for the Command Matrix: full-body walking sprites and one themed room per persona.
// Everything is drawn in logical pixels (1 unit = 1 art pixel) on a 2D canvas that CSS scales up with
// image-rendering: pixelated. Grids are pure data so tests can check them without a DOM.

export const ROOM_W = 84, ROOM_H = 96, FLOOR_Y = 76 /* feet line */, DESK_X = 27, SPRITE_W = 12;
export type Pose = "stand" | "walk" | "sit" | "type";

const HEAD: Record<Persona["head"], string[]> = {
  short: ["...KKKKKK...", "..KHHHHHHK..", ".KHHHHHHHHK.", ".KHSSSSSSHK.", ".KSSESSESSK.", ".KSSSSSSSSK.", "..KSSMMSSK.."],
  swept: ["...KKKKKK...", "..KHHHHHHK..", ".KHHHHHHHHK.", ".KHHSSSSSSK.", ".KHSESSESSK.", ".KSSSSSSSSK.", "..KSSMMSSK.."],
  bun: ["....KKKK....", "...KHHHHK...", "..KHHHHHHK..", ".KHHHHHHHHK.", ".KSSESSESSK.", ".KSSSSSSSSK.", "..KSSMMSSK.."],
  long: ["...KKKKKK...", "..KHHHHHHK..", ".KHHHHHHHHK.", "KHHSSSSSSHHK", "KHSSESSESSHK", "KHSSSSSSSSHK", "KHHKSMMSKHHK"],
  bald: ["...KKKKKK...", "..KSSSSSSK..", ".KSSSSSSSSK.", ".KSSSSSSSSK.", ".KSSESSESSK.", ".KSSSSSSSSK.", "..KSSMMSSK.."],
  helmet: ["...KKKKKK...", "..KHHHHHHK..", ".KHHHHHHHHK.", ".KHVVVVVVHK.", ".KHVEVVVVHK.", ".KHHHHHHHHK.", "..KHPPPPHK.."],
  openhelmet: ["..KKKKKKKK..", ".KLLLLLLLLK.", "KLLHHHHHHLLK", "KLHSSSSSSHLK", "KLSSESSESSLK", "KLSSSSSSSSLK", ".KLLSMMSLLK."],
  hood: ["...KKKKKK...", "..KHHHHHHK..", ".KHHHHHHHHK.", ".KHHssssHHK.", ".KHSESSESHK.", ".KHSSSSSSHK.", "..KHSMMSHK.."],
};
const BODY: Record<Persona["torso"], string[]> = {
  suit: ["...KOOOOK...", "..KOOCCOOK..", ".KOOOAAOOOK.", ".KSOOOOOOSK.", "..KOOOOOOK..", "..KooooooK.."],
  armor: ["..KKOOOOKK..", ".KLLOCCOLLK.", "KLLOOAAOOLLK", "KSKOOOOOOKSK", "..KOOOOOOK..", "..KooooooK.."],
};
const LEGS = { stand: ["..KppKKppK..", "..KppKKppK..", "..KbbKKbbK..", "..KKKKKKKK.."], walk: ["..KppKKppK..", ".KppK..KppK.", ".KbbK..KbbK.", ".KKKK..KKKK."] };
const EXTRA: Partial<Record<Extra, [number, number, string][]>> = {
  stubble: [[3, 6, "s"], [4, 6, "s"], [7, 6, "s"], [8, 6, "s"]],
  smirk: [[5, 6, "S"], [7, 6, "M"]],
  headset: [[1, 4, "P"], [10, 4, "P"], [2, 6, "X"]],
  cables: [[11, 8, "A"], [11, 10, "A"], [0, 9, "A"]],
  visor: [[2, 4, "V"], [3, 4, "W"], [4, 4, "V"], [5, 4, "V"], [6, 4, "V"], [7, 4, "V"], [8, 4, "V"], [9, 4, "V"]],
  implant: [[7, 4, "X"], [8, 3, "G"]],
  implants: [[3, 1, "X"], [4, 1, "X"], [9, 2, "I"], [9, 3, "X"]],
  mask: [[3, 5, "P"], [4, 5, "P"], [5, 5, "P"], [6, 5, "P"], [7, 5, "P"], [8, 5, "P"], [4, 6, "Q"], [5, 6, "Q"], [6, 6, "Q"], [7, 6, "Q"]],
  glow: [[1, 8, "X"], [10, 8, "X"]],
};

export function palette(p: Persona): Record<string, string> {
  return { K: "#121014", H: p.hairC, S: p.skin[0], s: p.skin[1], E: p.eye ?? "#151515", M: "#9b4a3c", O: p.outfit[0], o: p.outfit[1], C: p.outfit[1], L: p.outfit[2],
    p: p.outfit[1], b: "#1b1d22", A: p.accent, X: p.accent, V: p.accent, W: "#f5fbff", I: "#3fc1d9", G: "#7d8792", P: "#2b2f36", Q: "#5c6168", g: "#0e1622" };
}

/** The persona's full-body grid for a pose: 17 rows (head 7, body 6, legs 4); sitting poses stop at the waist.
 * `look` shifts the eyes one pixel left or right so a front-facing sprite reads as walking sideways. */
export function bodyGrid(p: Persona, pose: Pose, look: -1 | 0 | 1 = 0): string[][] {
  const rows = [...HEAD[p.head], ...BODY[p.torso], ...(pose === "walk" ? LEGS.walk : LEGS.stand)].map((r) => r.split(""));
  for (const e of p.extras) for (const [x, y, c] of EXTRA[e] ?? []) rows[y][x] = c;
  if (look) for (const r of rows.slice(3, 6)) {
    const eyes = r.flatMap((c, i) => (c === "E" ? [i] : [])), under = eyes.map((i) => (r[i - 1] !== "E" && r[i - 1] !== "K" ? r[i - 1] : r[i + 1]));
    eyes.forEach((i, k) => (r[i] = under[k]));
    for (const i of eyes) if (r[i + look] && r[i + look] !== "K") r[i + look] = "E";
  }
  if (pose === "type") { rows[10] = rows[10].map((c) => (c === "S" ? "O" : c)); rows[9][2] = "S"; rows[9][9] = "S"; }
  const out = pose === "sit" || pose === "type" ? rows.slice(0, 13) : rows;
  // STANDBY is an empty suit: dark silhouette, accent outline, no face.
  return p.ghost ? out.map((r) => r.map((c) => (c === "." ? "." : c === "K" ? "X" : "g"))) : out;
}

// ----- drawing helpers -----
type C2 = CanvasRenderingContext2D;
const R = (c: C2, x: number, y: number, w: number, h: number, col: string) => { c.fillStyle = col; c.fillRect(x | 0, y | 0, w, h); };
export function drawGrid(c: C2, g: string[][], x: number, y: number, pal: Record<string, string>) {
  g.forEach((row, j) => row.forEach((ch, i) => { if (ch !== ".") R(c, x + i, y + j, 1, 1, ch === "g" ? "rgba(14,22,34,.85)" : pal[ch] ?? "#f0f"); }));
}
/** Mix two #rrggbb colours (t = share of b). */
export function mix(a: string, b: string, t: number) {
  const h = (s: string) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16)), A = h(a), B = h(b);
  return "#" + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, "0")).join("");
}
export function hexPath(c: C2, x: number, y: number) {
  const w = ROOM_W, h = ROOM_H;
  c.beginPath(); c.moveTo(x + w / 2, y); c.lineTo(x + w, y + h / 4); c.lineTo(x + w, y + (3 * h) / 4); c.lineTo(x + w / 2, y + h); c.lineTo(x, y + (3 * h) / 4); c.lineTo(x, y + h / 4); c.closePath();
}
/** Is the room-local point inside the pointy-top hexagon? */
export function inHex(px: number, py: number) {
  const dx = Math.abs(px - ROOM_W / 2), dy = Math.abs(py - ROOM_H / 2);
  return dx <= ROOM_W / 2 && dy <= ROOM_H / 2 - (dx / (ROOM_W / 2)) * (ROOM_H / 4);
}

/** Where each persona's prop stands (x of the spot the agent walks to when using it). */
export const PROP_X: Record<string, number> = { gideon: 57, forge: 58, atlas: 58, release: 52, oracle: 58, standby: 58 };
export const propX = (id: string) => PROP_X[id] ?? 60;

/** Static back layer: wall, ceiling, floor, wall screens, chair and the prop's fixed parts. */
export function drawRoomBack(c: C2, p: Persona) {
  const wall = mix("#11161d", p.accent, 0.1), wall2 = mix("#0b0f14", p.accent, 0.06), floor = mix("#171b21", p.accent, 0.05), trim = mix("#2a3038", p.accent, 0.25);
  R(c, 0, 0, ROOM_W, 54, wall);
  for (let x = 4; x < ROOM_W; x += 12) R(c, x, 8, 1, 46, wall2); // wall panel seams
  R(c, 0, 6, ROOM_W, 2, trim); R(c, 30, 4, 24, 2, mix(trim, p.accent, 0.5)); // ceiling strip + lamp housing
  R(c, 0, 52, ROOM_W, 2, trim);
  R(c, 0, 54, ROOM_W, ROOM_H - 54, floor);
  for (let y = 58; y < ROOM_H; y += 6) R(c, 0, y, ROOM_W, 1, mix(floor, "#000000", 0.25));
  for (let x = 2; x < ROOM_W; x += 10) R(c, x, 54, 1, ROOM_H - 54, mix(floor, "#000000", 0.18));
  // wall screens behind the desk
  R(c, 13, 20, 13, 10, "#0b0e12"); R(c, 28, 18, 13, 12, "#0b0e12"); R(c, 13, 20, 13, 1, trim); R(c, 28, 18, 13, 1, trim);
  // chair
  R(c, 21, 47, 12, 2, "#2b2f36"); R(c, 22, 44, 10, 3, "#3a3f47"); R(c, 26, 49, 2, 8, "#2b2f36");
  PROPS[p.id]?.back?.(c, p);
}
/** Static front layer drawn over a seated agent: desk and the back of its laptop. */
export function drawRoomFront(c: C2, p: Persona) {
  const desk = mix("#3a3f47", p.accent, 0.08);
  R(c, 13, 56, 30, 2, mix(desk, "#ffffff", 0.15)); R(c, 13, 58, 30, 9, desk); R(c, 14, 67, 2, 8, desk); R(c, 40, 67, 2, 8, desk);
  R(c, 22, 51, 10, 5, "#14171c"); R(c, 23, 52, 8, 3, "#3a3f47"); R(c, 26, 53, 2, 1, p.accent); R(c, 21, 56, 12, 1, "#14171c");
}

/** Animated layer. `on` = the agent is busy, `use` = the agent is at the prop using it right now. */
export function drawRoomLive(c: C2, p: Persona, t: number, on: boolean, use: boolean) {
  // wall screens: scrolling code when busy, a slow cursor when idle
  const scr = (x: number, y: number, w: number, h: number, seed: number) => {
    for (let i = 0; i < h - 2; i += 2) {
      const len = on ? 2 + (((i * 7 + seed + Math.floor(t * 6)) * 13) % (w - 4)) : i === 2 ? 3 : 0;
      if (len) R(c, x + 2, y + 2 + i, len, 1, i % 4 ? mix(p.accent, "#0b0e12", 0.35) : p.accent);
    }
    if (!on && Math.floor(t * 2) % 2) R(c, x + 6, y + 4, 1, 1, p.accent);
  };
  scr(13, 21, 13, 9, 3); scr(28, 19, 13, 11, 11);
  PROPS[p.id]?.live?.(c, p, t, on, use);
}

type Prop = { back?: (c: C2, p: Persona) => void; live?: (c: C2, p: Persona, t: number, on: boolean, use: boolean) => void };
const blink = (t: number, hz: number, phase = 0) => Math.floor(t * hz + phase) % 2 === 0;
const PROPS: Record<string, Prop> = {
  gideon: {
    back: (c, p) => { R(c, 49, 66, 16, 3, "#3a3f47"); R(c, 51, 69, 12, 7, "#2b2f36"); R(c, 50, 65, 14, 1, p.accent); },
    live: (c, p, t, on) => { // rotating holo cube over the command table
      const s = on ? 6 : 5, ph = Math.sin(t * (on ? 2.2 : 0.8)), x = 57 - s / 2, y = 52 + Math.round(Math.sin(t * 1.5));
      const o = Math.round(ph * 2), col = mix(p.accent, "#ffffff", 0.2);
      for (const [dx, dy] of [[0, 0], [o + 2, -2]]) { R(c, x + dx, y + dy, s, 1, col); R(c, x + dx, y + dy + s, s + 1, 1, col); R(c, x + dx, y + dy, 1, s, col); R(c, x + dx + s, y + dy, 1, s, col); }
      R(c, 52, 63, 10, 1, mix(p.accent, "#000000", 0.4));
    },
  },
  safo: {
    back: (c, p) => { R(c, 48, 14, 28, 22, "#0f1318"); for (const x of [49, 58, 67]) R(c, x, 15, 8, 1, mix(p.accent, "#000000", 0.3)); },
    live: (c, p, t, on) => { // kanban cards hop columns while work flows
      for (let i = 0; i < 6; i++) { const col = (i + (on ? Math.floor(t / 1.5) : 0)) % 3, row = i % 4; R(c, 50 + col * 9, 18 + row * 4, 6, 3, col === 2 ? "#6db86d" : col === 1 ? p.accent : "#5d646d"); }
      R(c, 60, 54, 6, 8, "#2b2f36"); R(c, 61, 55, 4, 5, on ? p.accent : "#3a3f47"); // tablet stand
    },
  },
  dispatch: {
    back: (c) => { R(c, 56, 24, 18, 52, "#14181e"); R(c, 56, 24, 18, 1, "#3a3f47"); for (let y = 28; y < 74; y += 6) R(c, 58, y, 14, 4, "#1d232b"); },
    live: (c, p, t, on) => {
      for (let y = 29; y < 74; y += 6) for (let x = 59; x < 72; x += 3) R(c, x, y, 1, 1, blink(t, on ? 6 : 1, (x * 3 + y) % 7) ? (on ? p.accent : "#3a5a56") : "#0b0e12");
      for (let i = 0; i < 4; i++) R(c, 53 - i, 40 + i * 9, 3, 1, ["#e8b048", "#4aa3df", "#d94545", "#2bbcb3"][i]);
    },
  },
  atlas: {
    back: (c) => { R(c, 50, 68, 18, 2, "#4a4f57"); R(c, 52, 70, 2, 6, "#33373d"); R(c, 64, 70, 2, 6, "#33373d"); },
    live: (c, p, t, on, use) => { // holo blueprint cubes; the top one floats while designing
      const cube = (x: number, y: number) => { R(c, x, y, 5, 5, mix(p.accent, "#000000", 0.55)); R(c, x, y, 5, 1, p.accent); R(c, x, y, 1, 5, p.accent); R(c, x + 4, y, 1, 5, mix(p.accent, "#ffffff", 0.3)); };
      cube(52, 62); cube(58, 62); cube(55, 56 - (on ? Math.round(2 + 2 * Math.sin(t * (use ? 4 : 1.5))) : 0));
    },
  },
  muse: {
    back: (c) => { R(c, 44, 12, 34, 24, "#0d1218"); R(c, 44, 12, 34, 1, "#3a4452"); R(c, 44, 35, 34, 1, "#3a4452"); R(c, 50, 68, 22, 2, "#4a5362"); R(c, 52, 70, 2, 6, "#2f3742"); R(c, 68, 70, 2, 6, "#2f3742"); },
    live: (c, p, t, on, use) => { // a wall of drifting mood tiles and a floating holo panel; both move only while designing
      for (let i = 0; i < 6; i++) { const x = 47 + (i % 3) * 10, y = 16 + Math.floor(i / 3) * 9, hue = (i + (on ? Math.floor(t * 1.5) : 0)) % 3; R(c, x, y, 8, 7, mix(["#7fd6ff", p.accent, "#8fa6ff"][hue], "#000000", on ? 0.45 : 0.72)); }
      const lift = on ? Math.round(1 + Math.sin(t * (use ? 3.5 : 1.4))) : 0;
      R(c, 54, 56 - lift, 14, 8, mix("#7fd6ff", "#000000", 0.7)); R(c, 54, 56 - lift, 14, 1, "#7fd6ff"); R(c, 54, 63 - lift, 14, 1, "#7fd6ff"); R(c, 54, 56 - lift, 1, 8, "#7fd6ff"); R(c, 67, 56 - lift, 1, 8, "#7fd6ff");
    },
  },
  forge: {
    back: (c) => { R(c, 66, 46, 14, 30, "#2a1f1a"); R(c, 68, 56, 10, 12, "#140c08"); R(c, 52, 70, 12, 2, "#4a4f57"); R(c, 55, 72, 6, 4, "#33373d"); R(c, 50, 68, 16, 2, "#5d646d"); },
    live: (c, _p, t, on, use) => { // furnace flicker, glowing block on the anvil, sparks on each hammer blow
      const f = 0.5 + 0.5 * Math.sin(t * 9) * Math.sin(t * 5.3);
      R(c, 69, 58, 8, 9, mix("#7a2c0c", "#ffb347", on ? f : f * 0.3));
      if (on) R(c, 55, 66, 6, 2, mix("#ff8a2a", "#ffe08a", f));
      if (use && blink(t, 3)) for (let i = 0; i < 6; i++) { const a = i * 1.1 + t * 7, d = 3 + ((i * 5 + Math.floor(t * 12)) % 6); R(c, 58 + Math.round(Math.cos(a) * d), 64 - Math.abs(Math.round(Math.sin(a) * d)), 1, 1, i % 2 ? "#ffe08a" : "#ff8a2a"); }
    },
  },
  sentinel: {
    back: (c) => { R(c, 50, 60, 26, 16, "#1d232b"); R(c, 50, 60, 26, 1, "#4a4f57"); R(c, 52, 62, 22, 4, "#0b0e12"); },
    live: (c, p, t, on) => { const n = on ? Math.floor(t * 3) % 8 : 8; for (let i = 0; i < 8; i++) R(c, 53 + i * 3, 63, 2, 2, i < n ? "#6db86d" : i === n ? p.accent : "#2b2f36"); },
  },
  critic: {
    back: (c) => { R(c, 46, 14, 30, 22, "#0f1318"); R(c, 48, 33, 26, 1, "#3a3f47"); R(c, 48, 16, 1, 17, "#3a3f47"); },
    live: (c, p, t, on) => { // a risk chart that keeps getting redrawn
      let y = 26;
      for (let x = 50; x < 74; x++) { y = Math.max(17, Math.min(32, y + Math.round(Math.sin(x * 0.9 + (on ? t * 2 : 0)) * 2))); R(c, x, y, 1, 1, x > 66 ? "#d94545" : p.accent); }
    },
  },
  aegis: {
    live: (c, p, t, on, use) => { // the shield dome: around the prop spot, and around the agent while defending
      const cx = 61, r = 12 + (on ? Math.round(Math.sin(t * 3)) : 0), col = mix(p.accent, "#000000", on ? 0.1 : 0.55);
      for (let a = 0; a < Math.PI; a += 0.12) R(c, cx + Math.round(Math.cos(a) * r), 76 - Math.round(Math.sin(a) * r * 1.4), 1, 1, col);
      if (use && blink(t, 4)) R(c, cx - 1, 58, 2, 2, "#ffffff");
      R(c, 51, 76, 20, 1, col);
    },
  },
  sherlock: {
    back: (c) => { R(c, 48, 14, 28, 22, "#3a2e22"); for (const [x, y] of [[51, 17], [62, 16], [56, 25], [68, 27]]) R(c, x, y, 5, 4, "#cfc6b0"); R(c, 52, 66, 20, 2, "#4a3a2a"); R(c, 54, 68, 2, 8, "#33281c"); R(c, 68, 68, 2, 8, "#33281c"); },
    live: (c, p, t, _on, use) => {
      const pts = [[53, 19], [64, 18], [58, 27], [70, 29]];
      for (let i = 0; i < 3; i++) { const [a, b] = [pts[i], pts[i + 1]]; for (let s = 0; s <= 8; s++) R(c, Math.round(a[0] + (b[0] - a[0]) * s / 8), Math.round(a[1] + (b[1] - a[1]) * s / 8), 1, 1, "#d94545"); }
      const mx = 60 + (use ? Math.round(Math.sin(t * 2) * 4) : 0); R(c, mx, 61, 4, 4, p.accent); R(c, mx + 1, 62, 2, 2, "#fff6c8"); R(c, mx + 3, 65, 2, 1, "#6b4a2e");
    },
  },
  scribe: {
    back: (c) => { R(c, 54, 26, 22, 50, "#2a2230"); const cols = ["#7a4a8a", "#3f6d8a", "#8a6a3f", "#4a7a5a", "#8a3f4a"]; for (let s = 0; s < 4; s++) { R(c, 54, 36 + s * 10, 22, 1, "#14111a"); for (let b = 0; b < 9; b++) R(c, 56 + b * 2, 30 + s * 10, 2, 6, cols[(b + s) % 5]); } },
    live: (c, p, t, on, use) => { if (on) { const y = 22 + Math.round(Math.sin(t * 2) * 2); R(c, 46, y, 6, 4, "#e9e2d0"); R(c, 47, y + 1, 4, 1, p.accent); } if (use && blink(t, 2)) R(c, 60, 40, 2, 6, p.accent); },
  },
  phoenix: {
    back: (c) => { R(c, 50, 58, 26, 18, "#2d2a26"); R(c, 50, 58, 26, 1, "#d6a63a"); R(c, 52, 60, 22, 8, "#120f0b"); },
    live: (c, _p, t, on) => { // the phoenix emblem and the rollback progress bar
      const g = on ? 0.5 + 0.5 * Math.sin(t * 4) : 0.2, col = mix("#5a3a10", "#ffcc55", g);
      R(c, 61, 61, 4, 2, col); R(c, 57, 60, 4, 1, col); R(c, 65, 60, 4, 1, col); R(c, 62, 63, 2, 3, col);
      if (on) R(c, 53, 66, 2 + (Math.floor(t * 4) % 20), 1, "#ff8a2a");
    },
  },
  transcriber: {
    live: (c, p, t, on, use) => { // task cards orbiting while a request is broken down
      const n = on ? 5 : 2;
      for (let i = 0; i < n; i++) { const a = t * (use ? 1.6 : 0.7) + (i * Math.PI * 2) / n, x = 61 + Math.round(Math.cos(a) * 10), y = 40 + Math.round(Math.sin(a) * 6); R(c, x, y, 5, 6, mix(p.accent, "#0b0e12", 0.5)); R(c, x, y, 5, 1, p.accent); R(c, x + 1, y + 2, 3, 1, p.accent); }
    },
  },
  integrator: {
    back: (c) => { R(c, 50, 14, 28, 40, "#14181e"); const cols = ["#d94545", "#e8b048", "#4aa3df", "#6db86d", "#a97be0"]; for (let i = 0; i < 9; i++) R(c, 52 + i * 3, 16, 1, 38 + (i % 3) * 6, cols[i % 5]); },
    live: (c, _p, t, on) => { for (let i = 0; i < 9; i++) { const y = 18 + ((Math.floor(t * (on ? 12 : 2)) + i * 5) % 34); R(c, 52 + i * 3, y, 1, 2, "#ffffff"); } },
  },
  release: {
    back: (c) => { R(c, 44, 72, 16, 4, "#3a3f47"); R(c, 46, 70, 12, 2, "#5d646d"); R(c, 64, 60, 12, 16, "#1d232b"); },
    live: (c, p, t, on) => { // the rocket on its pad; engines light when a release is going out
      const y = on ? Math.round(Math.sin(t * 8)) : 0;
      R(c, 50, 46 + y, 4, 22, "#d8dde3"); R(c, 51, 43 + y, 2, 3, "#d8dde3"); R(c, 50, 54 + y, 4, 2, p.accent); R(c, 48, 64 + y, 2, 5, "#9aa2ab"); R(c, 54, 64 + y, 2, 5, "#9aa2ab");
      if (on) R(c, 50, 68 + y, 4, 2 + (Math.floor(t * 10) % 3), blink(t, 8) ? "#ffb347" : "#ff6a2a");
      for (let i = 0; i < 3; i++) R(c, 66 + i * 3, 62, 2, 2, on && i <= Math.floor(t) % 3 ? "#6db86d" : "#2b2f36");
    },
  },
  evolve: {
    back: (c) => { R(c, 54, 70, 12, 6, "#5a3b22"); R(c, 53, 69, 14, 1, "#6b4a2e"); R(c, 52, 12, 16, 2, "#3a3f47"); },
    live: (c, _p, t, on) => { // a plant that grows while improvements land
      const h = on ? 8 + (Math.floor(t * 2) % 14) : 10;
      R(c, 52, 14, 16, 1, on ? mix("#ffe08a", "#000000", 0.2) : "#3a3f47");
      R(c, 59, 69 - h, 2, h, "#3f7a3f");
      for (let i = 2; i < h; i += 3) R(c, i % 2 ? 61 : 55, 69 - i, 4, 2, i % 2 ? "#6db86d" : "#4fbf8a");
    },
  },
  oracle: {
    back: (c, p) => { R(c, 50, 16, 18, 2, mix(p.accent, "#000000", 0.4)); R(c, 50, 74, 18, 2, mix(p.accent, "#000000", 0.4)); },
    live: (c, p, t, on) => { // the evidence cylinder with falling data
      for (let x = 51; x < 67; x += 2) { const sp = on ? 18 : 4, y = 18 + ((Math.floor(t * sp) + x * 7) % 56); R(c, x, y, 1, 3, mix(p.accent, "#ffffff", 0.3)); R(c, x, y - 4, 1, 2, mix(p.accent, "#000000", 0.4)); }
      R(c, 50, 18, 1, 56, mix(p.accent, "#000000", 0.5)); R(c, 67, 18, 1, 56, mix(p.accent, "#000000", 0.5));
    },
  },
  vector: {
    back: (c) => { R(c, 48, 14, 26, 26, "#0f1318"); R(c, 52, 60, 22, 16, "#1d232b"); R(c, 54, 62, 18, 6, "#0b0e12"); },
    live: (c, p, t, on) => { // the turbine on the wall and the scope trace on the bench
      const a0 = t * (on ? 9 : 1.5);
      for (let k = 0; k < 4; k++) { const a = a0 + (k * Math.PI) / 2; for (let r = 2; r < 11; r++) R(c, 61 + Math.round(Math.cos(a) * r), 27 + Math.round(Math.sin(a) * r), 1, 1, p.accent); }
      R(c, 60, 26, 3, 3, "#e6fbff");
      for (let x = 55; x < 71; x++) R(c, x, 65 + Math.round(Math.sin(x * 0.8 + (on ? t * 6 : 0)) * 2), 1, 1, "#6db86d");
    },
  },
  standby: {
    back: (c, p) => { R(c, 50, 22, 22, 54, "#0a1424"); R(c, 50, 22, 22, 1, p.accent); R(c, 50, 22, 1, 54, p.accent); R(c, 71, 22, 1, 54, p.accent); },
    live: (c, _p, t) => { const g = 0.35 + 0.25 * Math.sin(t * 2); R(c, 52, 24, 18, 52, `rgba(63,143,217,${g.toFixed(2)})`); R(c, 58, 30, 6, 1, "#e6fbff"); },
  },
};
