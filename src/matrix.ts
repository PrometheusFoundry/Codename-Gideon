import { PERSONA, PERSONAS, type Persona } from "./personas";
import { DESK_X, FLOOR_Y, ROOM_H, ROOM_W, SPRITE_W, bodyGrid, drawGrid, drawRoomBack, drawRoomFront, drawRoomLive, hexPath, inHex, palette, propX, type Pose } from "./rooms";
import type { CellState, CrewMember } from "./hive";
import { esc } from "./types";
import { mountOrb, gideonOrb, ORB_TXT } from "./sprites";
import { voiceState, onVoiceState } from "./voicestate";

// The Command Matrix: eighteen pixel-art rooms in a honeycomb, one per agent, GIDEON in the centre.
// Each agent lives in its room and acts out its real state: walks to the desk and types while working,
// uses its own prop (forge, orb, rocket...), steps forward with a "!" when it needs you, slumps on failure.
// One canvas in art pixels, scaled up crisp; nameplates and the hover card are DOM so text stays sharp.

export const MATRIX_ROWS = [["oracle", "atlas", "muse", "evolve"], ["aegis", "dispatch", "safo", "sentinel"], ["sherlock", "gideon", "forge"], ["critic", "scribe", "transcriber", "integrator"], ["phoenix", "release", "vector"]];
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
  host.innerHTML = `<section class="agTop"></section><section class="agFlow" aria-label="Orchestration flow"></section><section class="agGrid" role="list"></section><h4 class="agRoomsH">Live rooms</h4><div class="gdMx"><canvas class="gdMxCv" width="${MW}" height="${MH}"></canvas><div class="gdMxPlates"></div><div class="gdMxCard" hidden></div></div><div class="gdMxStandby" hidden></div><aside class="agDrawer" hidden role="dialog" aria-label="Agent details"></aside>`;
  const wrap = host.querySelector<HTMLElement>(".gdMx")!, cv = wrap.querySelector("canvas")!, c = cv.getContext("2d")!;
  const plates = wrap.querySelector<HTMLElement>(".gdMxPlates")!, card = wrap.querySelector<HTMLElement>(".gdMxCard")!, standby = host.querySelector<HTMLElement>(".gdMxStandby")!;
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const rooms: Room[] = MATRIX_ROWS.flatMap((row, j) => row.map((id, i) => {
    const p = PERSONA[id];
    return { p, x: (row.length === 3 ? (ROOM_W + GAP) / 2 : 0) + i * (ROOM_W + GAP), y: j * STEP, back: layer((g) => drawRoomBack(g, p)), front: layer((g) => drawRoomFront(g, p)) };
  }));
  const actors = new Map<string, Actor>(rooms.map((r, i) => [r.p.id, { x: 36 + (i % 3) * 10, tx: 36 + (i % 3) * 10, pose: "stand", look: 0, act: "wander", until: 0, step: 0 }]));
  const top = host.querySelector<HTMLElement>(".agTop")!, flowEl = host.querySelector<HTMLElement>(".agFlow")!, grid = host.querySelector<HTMLElement>(".agGrid")!, drawer = host.querySelector<HTMLElement>(".agDrawer")!;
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

  // ----- crew gallery, orchestration flow, GIDEON orb and detail drawer (DOM; re-rendered only when the markup changes) -----
  const RANK: Record<CellState, number> = { waiting: 5, running: 4, failed: 3, queued: 2, done: 1, idle: 0 };
  const WORD: Record<CellState, string> = { waiting: "Needs you", running: "Active", failed: "Failed", queued: "Queued", done: "Done", idle: "Idle" };
  const best = (ids: string[]): CellState => ids.map((i) => crew[i]?.state ?? "idle").sort((a, b) => RANK[b] - RANK[a])[0] ?? "idle";
  const live = (st: CellState) => st === "running" || st === "waiting" || st === "queued";
  const mdl = (p: Persona) => (crew[p.id]?.model || (p.roster ? "per routing" : p.model) || "unassigned").replace(/^claude-/, "");
  const kept = new Map<HTMLElement, string>();
  const put = (e: HTMLElement, html: string) => { if (kept.get(e) !== html) { kept.set(e, html); e.innerHTML = html; } };
  let filter: "all" | "active" | "spec" = "all", openId = "";
  const crewList = () => PERSONAS.filter((p) => !p.ghost || (crew[p.id] && crew[p.id].state !== "idle"));
  const execBadge = (p: Persona) => (p.exec ? `<span class="agExec" title="GIDEON can run ${p.name} as the ${esc(p.exec)} sub-agent">Executable · ${esc(p.exec)}</span>` : "");

  function renderTop() {
    const list = crewList(), act = list.filter((p) => live(crew[p.id]?.state ?? "idle")).length, wait = list.filter((p) => crew[p.id]?.state === "waiting").length;
    const os = gideonOrb(crew, voiceState());
    const chips = ([["all", `All ${list.length}`], ["active", `Active ${act}`], ["spec", `Specialists ${list.filter((p) => p.id !== "gideon").length}`]] as const)
      .map(([k, t]) => `<button class="agChip${filter === k ? " on" : ""}" data-f="${k}" aria-pressed="${filter === k}">${t}</button>`).join("");
    const sub = wait ? `${wait} need${wait === 1 ? "s" : ""} you` : act ? `${act} working` : "All quiet";
    const word = os === "needs" ? "waiting for you" : os === "error" ? "in an error state" : ORB_TXT[os].toLowerCase();
    const html = `<span class="agOrbHost"></span><div class="agHeadT"><h3>Crew</h3><small class="o-${os}">GIDEON is ${word} · ${sub}</small></div><span class="grow"></span><div class="agChips" role="group" aria-label="Filter crew">${chips}</div>`;
    if (kept.get(top) !== html) {
      kept.set(top, html); top.innerHTML = html;
      const oh = top.querySelector<HTMLElement>(".agOrbHost");
      if (oh) mountOrb(oh, os, 56);
    }
  }
  function renderFlow() {
    const g = crew.gideon, specs = PERSONAS.filter((p) => !["gideon", "standby", "sentinel", "critic", "aegis", "scribe"].includes(p.id) && live(crew[p.id]?.state ?? "idle"));
    const ver = best(["sentinel", "critic", "aegis"]), any = Object.values(crew).filter((m) => m.id !== "standby");
    const out: CellState = any.some((m) => m.state === "waiting") ? "waiting" : any.some((m) => m.state === "failed") ? "failed" : any.some((m) => m.state === "done") ? "done" : "idle";
    const steps: [string, string, string, CellState][] = [
      ["Task", g?.task || "No active task", "", g && live(g.state) ? "running" : "idle"],
      ["GIDEON", "Orchestrates", mdl(PERSONA.gideon), g?.state ?? "idle"],
      ["Specialists", specs.length ? specs.map((p) => p.name).slice(0, 3).join(" · ") + (specs.length > 3 ? ` +${specs.length - 3}` : "") : "Waiting for work", "", best(specs.map((p) => p.id))],
      ["Verify", "SENTINEL · CRITIC · AEGIS", "", ver],
      ["Done", out === "waiting" ? "Needs you" : out === "failed" ? "Failed" : out === "done" ? "Delivered" : "Nothing yet", "", out],
    ];
    put(flowEl, steps.map(([a, b, c, st], i) => `<div class="agStep s-${st}${i && live(steps[i - 1][3]) ? " flow" : ""}"><b>${a}</b><small title="${esc(b)}">${esc(b)}</small>${c ? `<i>${esc(c)}</i>` : ""}</div>`).join(""));
  }
  function renderGrid() {
    const list = crewList().filter((p) => filter === "all" || (filter === "active" ? live(crew[p.id]?.state ?? "idle") : p.id !== "gideon"))
      .sort((a, b) => (filter === "spec" ? 0 : RANK[crew[b.id]?.state ?? "idle"] - RANK[crew[a.id]?.state ?? "idle"]) || a.num - b.num);
    put(grid, list.map((p) => {
      const m = crew[p.id], st = m?.state ?? "idle", last = st === "idle" ? "No run in the last 2 h" : `${WORD[st]}${m?.at ? " · " + esc(ago(m.at)) : ""}`;
      return `<button class="agCard s-${st}" role="listitem" data-id="${p.id}" style="--a:${p.accent}" aria-label="${esc(p.name)}, ${WORD[st]}. Open details">
        <span class="agPort"><img src="${portrait(p.id)}" alt="" loading="lazy" /><span class="agDot"></span></span>
        <span class="agBody"><span class="agName"><b>${esc(p.name)}</b><span class="agSt">${WORD[st]}</span></span><small class="agTitle2">${esc(p.title)}</small>
        <span class="agMeta"><i class="agModel">${esc(mdl(p))}</i>${execBadge(p)}</span>
        <span class="agTask">${st !== "idle" && m?.task ? esc(m.task) : esc(p.usage)}</span><small class="agLast">${last}</small></span></button>`;
    }).join("") || `<p class="agNone">${filter === "active" ? "Nobody is working right now." : "No agents."}</p>`);
  }
  function renderDrawer() {
    const p = PERSONA[openId];
    if (!p) { drawer.hidden = true; kept.delete(drawer); return; }
    const m = crew[p.id], st = m?.state ?? "idle";
    const jobs = (m?.tasks ?? []).map((j) => `<li class="s-${j.state}"><span class="agSt">${WORD[j.state]}</span><span>${esc(j.project)} · ${esc(j.task)}</span>${j.cardId ? `<button class="agLink" data-open="${esc(j.cardId)}">Inspect</button>` : ""}</li>`).join("");
    const html = `<header><span class="agPort big" style="--a:${p.accent}"><img src="${portrait(p.id)}" alt="" /></span><div><h3>${esc(p.name)}</h3><small>${esc(p.title)}</small><span class="agMeta"><span class="agSt s-${st}">${WORD[st]}</span><i class="agModel">${esc(mdl(p))}</i></span></div><button class="agX" data-close aria-label="Close details">×</button></header>
      ${p.exec ? `<p class="agNote">Executable specialist. GIDEON can run ${esc(p.name)} as the <code>${esc(p.exec)}</code> sub-agent, so it shows up in the crew whenever it is delegated work.</p>` : ""}
      <h5>Used for</h5><p>${esc(p.usage)}</p>
      <h5>Responsibilities</h5><ul class="agList">${p.usage.replace(/\.$/, "").split(/,\s*/).map((r) => `<li>${esc(r.charAt(0).toUpperCase() + r.slice(1))}</li>`).join("")}</ul>
      <h5>Model</h5><p>${esc(mdl(p))}${p.roster ? " (chosen by the router)" : ""}</p>
      <h5>Current and recent runs</h5>${jobs ? `<ul class="agRuns">${jobs}</ul>` : `<p class="agDim">No runs in the last 2 hours.</p>`}
      ${m?.at && st !== "idle" ? `<small class="agDim">Last activity ${esc(ago(m.at))}</small>` : ""}`;
    if (kept.get(drawer) !== html) { kept.set(drawer, html); drawer.innerHTML = html; }
    drawer.hidden = false;
  }
  const renderCrew = () => { renderTop(); renderFlow(); renderGrid(); renderDrawer(); };
  top.addEventListener("click", (e) => { const f = (e.target as HTMLElement).closest<HTMLElement>("[data-f]")?.dataset.f as typeof filter | undefined; if (f) { filter = f; renderCrew(); } });
  grid.addEventListener("click", (e) => { const id = (e.target as HTMLElement).closest<HTMLElement>("[data-id]")?.dataset.id; if (id) { openId = id; renderCrew(); drawer.querySelector<HTMLElement>("[data-close]")?.focus(); } });
  drawer.addEventListener("click", (e) => {
    const t = e.target as HTMLElement, o = t.closest<HTMLElement>("[data-open]")?.dataset.open;
    if (o) on.open(o); else if (t.closest("[data-close]")) { openId = ""; renderCrew(); }
  });
  host.addEventListener("keydown", (e) => { if (e.key === "Escape" && openId) { openId = ""; renderCrew(); } });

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
      ${m?.record ? `<div class="gdMxRow"><span class="mut">Record</span> ${m.record.runs} run${m.record.runs === 1 ? "" : "s"} · ${m.record.failed} failed · ${m.record.health}</div>` : ""}
      <div class="gdMxRow"><span class="mut">Model</span> ${esc(m?.model?.replace(/^claude-/, "") || (r.p.roster ? "per routing" : "not assigned"))}</div>
      ${m?.task && st !== "idle" ? `<p>${esc(m.task)}</p>` : `<p class="mut">${esc(r.p.usage)}</p>`}${jobs ? `<ul>${jobs}</ul>` : ""}${m?.cardId ? '<small class="mut">Click to inspect</small>' : ""}</div>`;
    card.style.left = `${Math.max(0, left)}px`; card.style.top = `${Math.max(0, r.y * scale)}px`; card.hidden = false;
  }
  cv.addEventListener("mousemove", (e) => { const r = roomAt(e); if ((r?.p.id ?? "") !== hover) showCard(r); });
  cv.addEventListener("mouseleave", () => showCard(undefined));
  cv.addEventListener("click", (e) => { const id = roomAt(e)?.p.id, k = id ? crew[id]?.cardId : undefined; if (k) on.open(k); });
  const ro = new ResizeObserver(() => fit());
  ro.observe(host);
  fit(); renderCrew();
  raf = requestAnimationFrame(frame);

  const offVoice = onVoiceState(() => renderTop()); // the orb follows the mic and the voice reply live
  function destroy() { cancelAnimationFrame(raf); ro.disconnect(); offVoice(); }
  return {
    set(next, agoFn) { crew = next; ago = agoFn; renderCrew(); renderPlates(); if (hover) showCard(rooms.find((r) => r.p.id === hover)); },
    destroy,
  };
}
export const MATRIX_IDS = PERSONAS.filter((p) => p.id !== "standby").map((p) => p.id);
