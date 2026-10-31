import { PERSONA, PERSONAS, type Persona } from "./personas";
import { DESK_X, FLOOR_Y, ROOM_H, ROOM_W, SPRITE_W, bodyGrid, drawGrid, drawRoomBack, drawRoomFront, drawRoomLive, hexPath, inHex, palette, propX, type Pose } from "./rooms";
import type { CellState, CrewMember } from "./hive";
import { esc } from "./types";

// The Command Matrix: seventeen pixel-art rooms in a honeycomb, one per agent, GIDEON in the centre.
// Each agent lives in its room and acts out its real state: walks to the desk and types while working,
// uses its own prop (forge, orb, rocket...), steps forward with a "!" when it needs you, slumps on failure.
// One canvas in art pixels, scaled up crisp; nameplates and the hover card are DOM so text stays sharp.

export const MATRIX_ROWS = [["oracle", "atlas", "evolve"], ["aegis", "dispatch", "safo", "sentinel"], ["sherlock", "gideon", "forge"], ["critic", "scribe", "transcriber", "integrator"], ["phoenix", "release", "vector"]];
const SS = 2 /* sprite pixel size in room pixels */, GAP = 4, STEP = ROOM_H * 0.75 + GAP, MW = 4 * ROOM_W + 3 * GAP, MH = (MATRIX_ROWS.length - 1) * STEP + ROOM_H, FPS = 15;
const STATE_TXT: Record<CellState, string> = { waiting: "Needs you", running: "Working", failed: "Failed", queued: "Queued", done: "Done", idle: "Standby" };
const FRAME: Record<CellState, string> = { running: "", waiting: "#e8b048", failed: "#d94545", queued: "#5a8fd4", done: "#6db86d", idle: "#2a3038" };
const PORTRAIT = import.meta.glob("./assets/crew/*.webp", { eager: true, query: "?url", import: "default" }) as Record<string, string>;
export const portrait = (id: string) => PORTRAIT[`./assets/crew/${id}.webp`] ?? "";

interface Room { p: Persona; x: number; y: number; back: HTMLCanvasElement; front: HTMLCanvasElement }
interface Actor { x: number; tx: number; pose: Pose; look: -1 | 0 | 1; act: "desk" | "prop" | "front" | "wander"; until: number; step: number }
export interface MatrixView { set(crew: Record<string, CrewMember>, ago: (t: number) => string): void; destroy(): void }

const layer = (draw: (c: CanvasRenderingContext2D) => void) => { const cv = document.createElement("canvas"); cv.width = ROOM_W; cv.height = ROOM_H; draw(cv.getContext("2d")!); return cv; };

export function mountMatrix(host: HTMLElement, on: { open(cardId: string): void }): MatrixView {
  host.innerHTML = `<div class="gdMx"><canvas class="gdMxCv" width="${MW}" height="${MH}"></canvas><div class="gdMxPlates"></div><div class="gdMxCard" hidden></div></div><div class="gdMxStandby" hidden></div>`;
  const wrap = host.querySelector<HTMLElement>(".gdMx")!, cv = wrap.querySelector("canvas")!, c = cv.getContext("2d")!;
  const plates = wrap.querySelector<HTMLElement>(".gdMxPlates")!, card = wrap.querySelector<HTMLElement>(".gdMxCard")!, standby = host.querySelector<HTMLElement>(".gdMxStandby")!;
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const rooms: Room[] = MATRIX_ROWS.flatMap((row, j) => row.map((id, i) => {
    const p = PERSONA[id];
    return { p, x: (row.length === 3 ? (ROOM_W + GAP) / 2 : 0) + i * (ROOM_W + GAP), y: j * STEP, back: layer((g) => drawRoomBack(g, p)), front: layer((g) => drawRoomFront(g, p)) };
  }));
  const actors = new Map<string, Actor>(rooms.map((r, i) => [r.p.id, { x: 36 + (i % 3) * 10, tx: 36 + (i % 3) * 10, pose: "stand", look: 0, act: "wander", until: 0, step: 0 }]));
  const sprites = new Map<string, HTMLCanvasElement>();
  const sprite = (p: Persona, pose: Pose, look: -1 | 0 | 1) => {
    const k = `${p.id}|${pose}|${look}`;
    let s = sprites.get(k);
    if (!s) { s = document.createElement("canvas"); s.width = SPRITE_W; s.height = 17; drawGrid(s.getContext("2d")!, bodyGrid(p, pose, look), 0, 0, { ...palette(p), g: "" }); sprites.set(k, s); }
    return s;
  };
  let crew: Record<string, CrewMember> = {}, ago = (_t: number) => "", hover = "", raf = 0, last = 0, t0 = performance.now(), scale = 2;

  // ----- behaviour: what the agent is doing in its room, driven by its real state -----
  const rnd = (a: number, b: number) => a + Math.random() * (b - a);
  function plan(id: string, a: Actor, st: CellState, now: number) {
    const go = (act: Actor["act"], tx: number, secs: number) => { a.act = act; a.tx = tx; a.until = now + secs; };
    if (st === "waiting" || st === "queued") { if (a.act !== "front") go("front", st === "waiting" ? 38 : 18, 1e9); return; }
    if (st === "failed") { if (a.act !== "desk") go("desk", DESK_X, 1e9); return; }
    if (now < a.until) return;
    if (st === "running") return a.act === "desk" ? go("prop", propX(id), rnd(3, 6)) : go("desk", DESK_X, rnd(6, 11));
    // idle or done: wander, sometimes sit at the desk or potter at the prop
    const r = Math.random();
    if (r < 0.25) go("desk", DESK_X, rnd(5, 9)); else if (r < 0.45) go("prop", propX(id), rnd(3, 5)); else go("wander", Math.round(rnd(22, 62)), rnd(3, 7));
  }
  function step(dt: number, now: number) {
    for (const r of rooms) {
      const id = r.p.id, a = actors.get(id)!, st = crew[id]?.state ?? "idle";
      plan(id, a, st, now);
      const d = a.tx - a.x, speed = st === "running" ? 18 : 10;
      if (Math.abs(d) > 0.5 && !still) { a.x += Math.sign(d) * Math.min(Math.abs(d), speed * dt); a.look = d < 0 ? -1 : 1; a.step += dt; a.pose = a.step % 0.36 < 0.18 ? "walk" : "stand"; continue; }
      if (still) a.x = a.tx;
      a.look = 0;
      a.pose = a.act === "desk" ? (st === "running" && Math.floor(now * 4) % 2 ? "type" : "sit") : "stand";
    }
  }

  // ----- drawing -----
  const R = (x: number, y: number, w: number, h: number, col: string) => { c.fillStyle = col; c.fillRect(x | 0, y | 0, w, h); };
  function bubble(x: number, y: number, st: CellState, now: number) {
    const glyph: Partial<Record<CellState, [string, number[][]]>> = {
      waiting: ["#e8b048", [[3, 1], [3, 2], [3, 3], [3, 5]]], failed: ["#d94545", [[1, 1], [5, 1], [2, 2], [4, 2], [3, 3], [2, 4], [4, 4], [1, 5], [5, 5]]],
      done: ["#6db86d", [[1, 3], [2, 4], [3, 5], [4, 3], [5, 2], [5, 1]]], queued: ["#5a8fd4", [[1, 3], [3, 3], [5, 3]]],
    };
    const g = glyph[st];
    if (!g || (st === "waiting" && Math.floor(now * 3) % 3 === 2)) return;
    const by = y + (st === "waiting" ? Math.round(Math.sin(now * 5)) : 0);
    R(x, by, 7, 7, "#e9eef2"); R(x + 2, by + 7, 2, 1, "#e9eef2"); R(x - 1, by + 1, 1, 5, "#e9eef2"); R(x + 7, by + 1, 1, 5, "#e9eef2");
    for (const [i, j] of g[1]) R(x + i, by + j, 1, 1, g[0]);
  }
  function drawRoom(r: Room, now: number) {
    const m = crew[r.p.id], st = m?.state ?? "idle", busy = st === "running", a = actors.get(r.p.id)!;
    c.save(); hexPath(c, r.x, r.y); c.clip(); c.translate(r.x, r.y);
    c.drawImage(r.back, 0, 0);
    if (busy || st === "waiting") { c.fillStyle = `${busy ? r.p.accent : "#e8b048"}22`; c.fillRect(24, 8, 36, 40); }
    drawRoomLive(c, r.p, now, busy, busy && a.act === "prop" && Math.abs(a.x - a.tx) < 1);
    const seated = a.pose === "sit" || a.pose === "type", sx = Math.round(a.x - (SPRITE_W * SS) / 2), slump = st === "failed" ? 2 : 0;
    const sy = seated ? 34 + slump : FLOOR_Y - 17 * SS - (a.pose === "walk" ? 1 : 0) - (st === "waiting" && !still ? Math.round(Math.abs(Math.sin(now * 4))) : 0);
    const spr = sprite(r.p, a.pose, a.look), sh = spr.height * SS;
    c.imageSmoothingEnabled = false;
    if (seated) c.drawImage(spr, sx, sy, SPRITE_W * SS, sh);
    c.drawImage(r.front, 0, 0);
    if (!seated) { R(sx + 4, FLOOR_Y, SPRITE_W * SS - 8, 1, "rgba(0,0,0,0.35)"); c.drawImage(spr, sx, sy, SPRITE_W * SS, sh); }
    if (r.p.id === "gideon") { const k = now * 2.6; R(a.x + Math.round(Math.cos(k) * 15), sy + 7 + Math.round(Math.sin(k) * 4), 2, 2, r.p.accent); }
    if (st === "idle" && seated && !still) { const z = (now * 0.8) % 1, zy = sy - 3 - Math.round(z * 5); R(sx + 22, zy, 3, 1, "#8a8f96"); R(sx + 23, zy + 1, 1, 1, "#8a8f96"); R(sx + 22, zy + 2, 3, 1, "#8a8f96"); }
    bubble(sx + 20, sy - 9, st, now);
    // room light by state: amber pulse for "needs you", red alarm on failure, dim when nobody is busy
    const tint = st === "waiting" ? `rgba(232,176,72,${(0.06 + 0.06 * Math.sin(now * 4)).toFixed(3)})` : st === "failed" ? (Math.floor(now * 2) % 2 ? "rgba(217,69,69,0.16)" : "rgba(217,69,69,0.05)") : st === "idle" ? "rgba(0,0,0,0.28)" : st === "done" ? "rgba(109,184,109,0.05)" : "";
    if (tint) { c.fillStyle = tint; c.fillRect(0, 0, ROOM_W, ROOM_H); }
    c.restore();
    c.save(); hexPath(c, r.x + 0.5, r.y + 0.5); c.lineWidth = 1;
    c.strokeStyle = hover === r.p.id ? "#e9eef2" : FRAME[st] || r.p.accent; c.globalAlpha = hover === r.p.id || st !== "idle" ? 1 : 0.8; c.stroke(); c.restore();
  }
  function frame(ms: number) {
    raf = requestAnimationFrame(frame);
    if (!host.isConnected) return destroy();
    if (ms - last < 1000 / FPS) return;
    const dt = Math.min(0.2, (ms - last) / 1000), now = still ? 0 : (ms - t0) / 1000;
    last = ms;
    step(dt, now);
    c.clearRect(0, 0, MW, MH);
    for (const r of rooms) drawRoom(r, now);
  }

  // ----- DOM: nameplates, hover card, scale -----
  function fit() {
    const w = host.clientWidth || MW * 2;
    scale = Math.max(1, Math.min(3, Math.floor((w / MW) * 2) / 2));
    wrap.style.width = `${MW * scale}px`; wrap.style.height = `${MH * scale}px`;
    cv.style.width = `${MW * scale}px`; cv.style.height = `${MH * scale}px`;
    platesHtml = ""; renderPlates();
  }
  let platesHtml = "";
  function renderPlates() {
    const html = rooms.map((r) => {
      const m = crew[r.p.id], st = m?.state ?? "idle";
      return `<div class="gdMxPlate s-${st}" style="left:${(r.x + ROOM_W / 2) * scale}px;top:${(r.y + ROOM_H - 12) * scale}px;--a:${r.p.accent}"><b>${String(r.p.num).padStart(2, "0")}. ${esc(r.p.name)}</b><small>${esc(r.p.title)}</small>${m?.model ? `<i>${esc(m.model.replace(/^claude-/, ""))}</i>` : ""}</div>`;
    }).join("");
    if (html !== platesHtml) { platesHtml = html; plates.innerHTML = html; }
    const sb = crew.standby;
    standby.hidden = !sb || sb.state === "idle";
    if (sb && sb.state !== "idle") standby.innerHTML = `<img src="${portrait("standby")}" alt="" /><span><b>STANDBY</b> · ${sb.tasks.length} unplaced job${sb.tasks.length === 1 ? "" : "s"}</span><small>${esc(sb.task)}</small>`;
  }
  function roomAt(ev: MouseEvent) {
    const b = cv.getBoundingClientRect(), x = (ev.clientX - b.left) / scale, y = (ev.clientY - b.top) / scale;
    return rooms.find((r) => inHex(x - r.x, y - r.y));
  }
  function showCard(r: Room | undefined) {
    hover = r?.p.id ?? "";
    cv.style.cursor = r && crew[r.p.id]?.cardId ? "pointer" : "default";
    if (!r) { card.hidden = true; return; }
    const m = crew[r.p.id], st = m?.state ?? "idle", left = r.x + ROOM_W + GAP > MW - 150 / scale ? (r.x - 4) * scale - 260 : (r.x + ROOM_W + 4) * scale;
    const jobs = (m?.tasks ?? []).slice(0, 3).map((j) => `<li><span class="gdPill ${{ running: "run", waiting: "wait", failed: "bad", done: "ok", queued: "dim", idle: "dim" }[j.state]}">${STATE_TXT[j.state]}</span> ${esc(j.project)} · ${esc(j.task)}</li>`).join("");
    card.innerHTML = `<img src="${portrait(r.p.id)}" alt="" /><div class="in"><b>${String(r.p.num).padStart(2, "0")}. ${esc(r.p.name)}</b><small>${esc(r.p.title)}</small>
      <div class="gdMxRow"><span class="gdMxDot s-${st}"></span>${STATE_TXT[st]}${m?.at && st !== "idle" ? ` · ${esc(ago(m.at))}` : ""}</div>
      <div class="gdMxRow"><span class="mut">Model</span> ${esc(m?.model?.replace(/^claude-/, "") || (r.p.roster ? "per routing" : "not assigned"))}</div>
      ${m?.task && st !== "idle" ? `<p>${esc(m.task)}</p>` : `<p class="mut">${esc(r.p.usage)}</p>`}${jobs ? `<ul>${jobs}</ul>` : ""}${m?.cardId ? '<small class="mut">Click to inspect</small>' : ""}</div>`;
    card.style.left = `${Math.max(0, left)}px`; card.style.top = `${Math.max(0, r.y * scale)}px`; card.hidden = false;
  }
  cv.addEventListener("mousemove", (e) => { const r = roomAt(e); if ((r?.p.id ?? "") !== hover) showCard(r); });
  cv.addEventListener("mouseleave", () => showCard(undefined));
  cv.addEventListener("click", (e) => { const id = roomAt(e)?.p.id, k = id ? crew[id]?.cardId : undefined; if (k) on.open(k); });
  const ro = new ResizeObserver(() => fit());
  ro.observe(host);
  fit();
  raf = requestAnimationFrame(frame);

  function destroy() { cancelAnimationFrame(raf); ro.disconnect(); }
  return {
    set(next, agoFn) { crew = next; ago = agoFn; renderPlates(); if (hover) showCard(rooms.find((r) => r.p.id === hover)); },
    destroy,
  };
}
export const MATRIX_IDS = PERSONAS.filter((p) => p.id !== "standby").map((p) => p.id);
