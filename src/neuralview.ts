// Canvas view for the neural knowledge graph (model in neural.ts). Layers are columns, references are glowing synapses,
// and pulses run left to right like a forward pass. Hover a neuron to light its fan, click it to open the file,
// click a layer header to zoom to it, wheel to zoom, drag to pan, double-click to fit.

import type { NGraph, NNode, NEdge } from "./neural";

export interface NeuralView { set(g: NGraph | null, title?: string): void; fit(): void; destroy(): void }
interface Pt { x: number; y: number }
interface Pulse { e: number; t: number; v: number }

const COL_GAP = 300, SPACING = 11;
// Colours come from the CSS tokens (--accent, --work, --needs, --ink, --bg) so the map reads in both themes. Dark: additive glow. Light: solid ink on paper.
const RGB = { coral: "255,112,92", teal: "62,226,206", warm: "255,232,200", gold: "255,196,96", ink: "255,255,255", mute: "200,210,255", bg: "10,10,20" };
let LIGHT = false;
let EDGE_TONES: Record<NEdge["kind"], string[]> = { import: [], link: [], mention: [], similar: [] };
let NODE_TONE: Record<NNode["kind"], string> = { vault: "", doc: "", code: "", test: "" };
const rgbOf = (css: string, fb: string) => {
  const c = css.trim(), h = c.match(/^#([0-9a-f]{6})$/i) ?? c.match(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/i);
  if (h) { const x = h.length === 2 ? h[1] : h[1] + h[1] + h[2] + h[2] + h[3] + h[3], n = parseInt(x, 16); return `${n >> 16},${(n >> 8) & 255},${n & 255}`; }
  const r = c.match(/rgba?\(([^)]+)\)/);
  return r ? r[1].split(/[ ,/]+/).slice(0, 3).join(",") : fb;
};
function readTheme(host: HTMLElement) {
  const cs = getComputedStyle(host), v = (k: string, fb: string) => rgbOf(cs.getPropertyValue(k), fb);
  const bg = v("--bg", RGB.bg), [r, g, b] = bg.split(",").map(Number);
  LIGHT = (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.55;
  Object.assign(RGB, { bg, ink: LIGHT ? v("--ink", "31,29,26") : "255,255,255", mute: LIGHT ? v("--muted", "107,102,94") : "200,210,255",
    coral: v("--accent", RGB.coral), teal: v("--work", RGB.teal), gold: v("--needs", RGB.gold), warm: LIGHT ? v("--info", "42,95,168") : "255,232,200" });
  EDGE_TONES = { import: [RGB.teal, RGB.teal, RGB.warm], link: [RGB.warm, RGB.warm, RGB.coral], mention: [RGB.coral, RGB.warm], similar: [RGB.coral, RGB.teal, RGB.warm] };
  NODE_TONE = { vault: RGB.gold, doc: RGB.warm, code: RGB.teal, test: RGB.coral };
  ["vault", "doc", "code", "test"].forEach((k) => host.style.setProperty(`--k-${k}`, `rgb(${NODE_TONE[k as NNode["kind"]]})`));
  (["import", "link", "mention", "similar"] as const).forEach((k) => host.style.setProperty(`--e-${k}`, `rgb(${EDGE_TONES[k][0]})`));
}
const hash = (n: number) => { n = Math.imul(n ^ (n >>> 16), 0x45d9f3b); n = Math.imul(n ^ (n >>> 16), 0x45d9f3b); return (n ^ (n >>> 16)) >>> 0; };

export function mountNeural(host: HTMLElement, on: { open(n: NNode): void }): NeuralView {
  host.innerHTML = `<canvas class="gdNeuralCv" role="img" aria-label="Knowledge map of the project: layers of files joined by references"></canvas><div class="gdNeuralTip" hidden></div>
    <div class="agNCtl" role="group" aria-label="Map zoom"><button data-z="in" title="Zoom in" aria-label="Zoom in">+</button><button data-z="out" title="Zoom out" aria-label="Zoom out">&minus;</button><button data-z="fit" title="Fit the whole map (or double-click)" aria-label="Fit map">Fit</button></div>
    <div class="agNLegend"><span><i style="background:var(--k-vault)"></i>Vault note</span><span><i style="background:var(--k-doc)"></i>Doc</span><span><i style="background:var(--k-code)"></i>Code</span><span><i style="background:var(--k-test)"></i>Test</span>
      <span class="sep"></span><span><u style="background:var(--e-import)"></u>Import</span><span><u style="background:var(--e-link)"></u>Link</span><span><u style="background:var(--e-mention)"></u>Mention</span><span><u class="faint" style="background:var(--e-similar)"></u>Similar</span></div>
    <div class="agNEmpty" hidden><b>No knowledge map yet</b><span>Pick a project with files or a vault, then refresh. Notes, docs, code and tests appear here as layers joined by their references.</span></div>
    <div class="gdNeuralHint">Scroll to zoom · drag to pan · double-click to fit</div>`;
  readTheme(host);
  const emptyEl = host.querySelector<HTMLElement>(".agNEmpty")!, legendEl = host.querySelector<HTMLElement>(".agNLegend")!;
  const cv = host.querySelector("canvas")!, ctx = cv.getContext("2d")!, tip = host.querySelector<HTMLElement>(".gdNeuralTip")!;
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const off = document.createElement("canvas"), octx = off.getContext("2d")!;
  let g: NGraph | null = null, pos: Pt[] = [], cols: { x: number; top: number; h: number }[] = [], tones: string[] = [];
  let cam = { x: 0, y: 0, k: 1 }, aim: typeof cam | null = null, W = 0, H = 0, dpr = 1, dirty = true, hover = -1, raf = 0, born = 0, dead = false;
  let seeded = false, pulses: Pulse[] = [], stars: { x: number; y: number; r: number; a: number }[] = [], adj: number[][] = [];

  const toScreen = (p: Pt): Pt => ({ x: (p.x - cam.x) * cam.k + W / 2, y: (p.y - cam.y) * cam.k + H / 2 });
  const toWorld = (x: number, y: number): Pt => ({ x: (x - W / 2) / cam.k + cam.x, y: (y - H / 2) / cam.k + cam.y });

  function layout() {
    pos = []; cols = []; adj = [];
    if (!g) return;
    // Column heights swell with their neuron count, which gives the lens shapes of a real network diagram.
    const most = Math.max(1, ...g.layers.map((l) => l.nodes.length)), tall = Math.max(most * SPACING * 0.8, COL_GAP * Math.max(2, g.layers.length) * 0.5);
    for (const l of g.layers) {
      const n = l.nodes.length, h = tall * (0.3 + 0.7 * Math.sqrt(n / most)), x = l.index * COL_GAP, top = -h / 2;
      cols.push({ x, top, h });
      l.nodes.forEach((id, i) => (pos[id] = { x, y: n === 1 ? 0 : top + (h * i) / (n - 1) }));
    }
    adj = g.nodes.map(() => []);
    g.edges.forEach((e, i) => { adj[e.a].push(i); adj[e.b].push(i); });
    tones = g.edges.map((e, i) => { const t = EDGE_TONES[e.kind]; return t[hash(i + 7) % t.length]; });
  }
  function fitCam(): typeof cam {
    if (!cols.length) return { x: 0, y: 0, k: 1 };
    const x0 = cols[0].x - 140, x1 = cols[cols.length - 1].x + 140, h = Math.max(...cols.map((c) => c.h)) + 160;
    return { x: (x0 + x1) / 2, y: 0, k: Math.min(W / (x1 - x0), H / h, 2.2) };
  }
  function resize() {
    const r = host.getBoundingClientRect();
    dpr = Math.min(2, devicePixelRatio || 1); W = Math.max(1, r.width); H = Math.max(1, r.height);
    for (const c of [cv, off]) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
    cv.style.width = `${W}px`; cv.style.height = `${H}px`;
    stars = Array.from({ length: Math.round((W * H) / 9000) }, (_, i) => ({ x: (hash(i * 3 + 1) % 10000) / 10000 * W, y: (hash(i * 3 + 2) % 10000) / 10000 * H, r: 0.4 + (hash(i * 3 + 3) % 100) / 120, a: 0.15 + (hash(i * 5) % 100) / 220 }));
    dirty = true;
  }

  // Synapse path: an S-curve between columns, bowed outward when it skips layers, looped when both ends share a column.
  function curve(c: CanvasRenderingContext2D, a: Pt, b: Pt, seed: number) {
    const dx = b.x - a.x;
    c.moveTo(a.x, a.y);
    if (Math.abs(dx) < 1) { const out = (40 + Math.abs(b.y - a.y) * 0.35) * cam.k * (seed & 1 ? 1 : -1); c.bezierCurveTo(a.x + out, a.y, b.x + out, b.y, b.x, b.y); return; }
    const skip = Math.abs(dx) / (COL_GAP * cam.k), bow = skip > 1.2 ? (seed & 2 ? 1 : -1) * Math.min(H * 0.35, Math.abs(dx) * 0.18) : 0;
    c.bezierCurveTo(a.x + dx * 0.45, a.y + bow, b.x - dx * 0.45, b.y + bow, b.x, b.y);
  }
  const at = (a: Pt, b: Pt, seed: number, t: number): Pt => {
    const dx = b.x - a.x, u = 1 - t;
    let c1: Pt, c2: Pt;
    if (Math.abs(dx) < 1) { const out = (40 + Math.abs(b.y - a.y) * 0.35) * cam.k * (seed & 1 ? 1 : -1); c1 = { x: a.x + out, y: a.y }; c2 = { x: b.x + out, y: b.y }; }
    else { const skip = Math.abs(dx) / (COL_GAP * cam.k), bow = skip > 1.2 ? (seed & 2 ? 1 : -1) * Math.min(H * 0.35, Math.abs(dx) * 0.18) : 0; c1 = { x: a.x + dx * 0.45, y: a.y + bow }; c2 = { x: b.x - dx * 0.45, y: b.y + bow }; }
    return { x: u * u * u * a.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * b.x, y: u * u * u * a.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * b.y };
  };
  // Forward direction: lower column to higher (same column keeps the stored order).
  const ends = (e: NEdge): [Pt, Pt] => { const A = toScreen(pos[e.a]), B = toScreen(pos[e.b]); return pos[e.a].x <= pos[e.b].x ? [A, B] : [B, A]; };

  // Static layer: synapses, columns and labels, redrawn only when the camera or the hover changes.
  function drawStatic(reveal: number) {
    const c = octx;
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
    if (!LIGHT) for (const s of stars) { c.fillStyle = `rgba(200,210,255,${s.a})`; c.fillRect(s.x, s.y, s.r, s.r); }
    if (!g) return;
    const lit = hover >= 0 ? new Set(adj[hover]) : null, maxX = cols.length ? cols[0].x + (cols[cols.length - 1].x - cols[0].x + COL_GAP) * reveal : 0;
    const lw = Math.max(0.5, Math.min(1.4, 0.8 * Math.sqrt(cam.k))), dense = Math.min(1, 900 / Math.max(1, g.edges.length));
    const BLEND: GlobalCompositeOperation = LIGHT ? "source-over" : "lighter", boost = LIGHT ? 1.5 : 1;
    c.globalCompositeOperation = BLEND; c.lineWidth = lw;
    g.edges.forEach((e, i) => {
      if (lit?.has(i)) return;
      if (Math.min(pos[e.a].x, pos[e.b].x) > maxX) return;
      const [A, B] = ends(e);
      if ((A.x < -50 && B.x < -50) || (A.x > W + 50 && B.x > W + 50)) return;
      const base = e.kind === "similar" ? 0.13 : 0.42 * e.w;
      c.strokeStyle = `rgba(${tones[i]},${Math.min(1, (lit ? base * 0.25 : base) * (0.55 + 0.45 * dense) * boost)})`;
      c.beginPath(); curve(c, A, B, hash(i)); c.stroke();
    });
    if (lit) { c.lineWidth = lw * 1.8; for (const i of lit) { const [A, B] = ends(g.edges[i]); c.strokeStyle = `rgba(${RGB.ink},${g.edges[i].kind === "similar" ? 0.35 : 0.85})`; c.beginPath(); curve(c, A, B, hash(i)); c.stroke(); } }
    c.globalCompositeOperation = "source-over";
    // Columns: a faint frame like the network panels, then the neurons.
    const font = Math.max(11, Math.min(13, 12 * Math.sqrt(cam.k)));
    g.layers.forEach((l, li) => {
      const col = cols[li], tl = toScreen({ x: col.x, y: col.top }), h = col.h * cam.k;
      if (col.x > maxX) return;
      c.strokeStyle = `rgba(${RGB.mute},${LIGHT ? 0.35 : 0.2})`; c.lineWidth = 1; c.strokeRect(tl.x - 10, tl.y - 12, 20, h + 24);
      c.font = `600 ${font}px "JetBrains Mono Variable", ui-monospace, monospace`; c.textAlign = "left";
      const t1 = `L${li + 1} · ${l.label}`, t2 = `${l.nodes.length} files · ${l.folder}/ (click to zoom)`, w = Math.max(c.measureText(t1).width, c.measureText(t2).width) + 12;
      c.fillStyle = `rgba(${RGB.bg},0.78)`; c.fillRect(tl.x - 16, tl.y - 24 - font * 2.25, w, font * 2.25 + 8);
      c.fillStyle = `rgb(${RGB.ink})`; c.fillText(t1, tl.x - 10, tl.y - 20 - font * 1.3);
      c.fillStyle = `rgb(${RGB.coral})`; c.fillText(t2, tl.x - 10, tl.y - 20);
    });
    const r = Math.max(1.2, Math.min(3.2, 1.6 * Math.sqrt(cam.k)));
    for (const n of g.nodes) {
      if (pos[n.id].x > maxX) continue;
      const p = toScreen(pos[n.id]);
      if (p.x < -10 || p.x > W + 10 || p.y < -10 || p.y > H + 10) continue;
      const hub = Math.min(2, 1 + n.deg / 12), on = n.id === hover;
      c.fillStyle = on ? `rgb(${RGB.ink})` : `rgba(${NODE_TONE[n.kind]},${lit && !on ? 0.55 : 0.95})`;
      c.beginPath(); c.arc(p.x, p.y, (on ? 2 : 1) * r * hub, 0, Math.PI * 2); c.fill();
    }
    // Names appear once there is room to read them.
    if (Math.min(...cols.map((c, i) => c.h / Math.max(1, g!.layers[i].nodes.length))) * cam.k > 13) {
      c.font = `${Math.min(12, 11 * Math.sqrt(cam.k))}px "JetBrains Mono Variable", ui-monospace, monospace`; c.fillStyle = `rgba(${RGB.ink},${LIGHT ? 0.85 : 0.75})`;
      for (const n of g.nodes) { const p = toScreen(pos[n.id]); if (p.x > -100 && p.x < W && p.y > 0 && p.y < H) c.fillText(n.name, p.x + 7, p.y + 3); }
    }
  }

  function spawn() {
    if (!g || !g.edges.length || still) return;
    const target = Math.min(420, 30 + g.edges.length * 0.6);
    while (pulses.length < target) {
      // Favour the hovered neuron's synapses, then real links over similarity.
      const pool = hover >= 0 && adj[hover].length && Math.random() < 0.7 ? adj[hover] : null;
      let e = pool ? pool[(Math.random() * pool.length) | 0] : (Math.random() * g.edges.length) | 0;
      if (!pool && g.edges[e].kind === "similar" && Math.random() < 0.6) e = (Math.random() * g.edges.length) | 0;
      pulses.push({ e, t: seeded ? 0 : Math.random(), v: 0.25 + Math.random() * 0.45 });
    }
    seeded = true;
  }

  function frame(now: number) {
    raf = 0;
    if (dead || !host.isConnected) return;
    // Hidden page or window: stop. The resize observer or visibilitychange starts it again.
    if (host.offsetParent === null || document.hidden) return;
    const r = host.getBoundingClientRect();
    if (Math.abs(r.width - W) > 0.5 || Math.abs(r.height - H) > 0.5) resize();
    if (aim) {
      const f = still ? 1 : 0.14;
      cam = { x: cam.x + (aim.x - cam.x) * f, y: cam.y + (aim.y - cam.y) * f, k: cam.k * Math.pow(aim.k / cam.k, f) };
      if (Math.abs(aim.k / cam.k - 1) < 0.002 && Math.abs(aim.x - cam.x) * cam.k < 0.5 && Math.abs(aim.y - cam.y) * cam.k < 0.5) { cam = aim; aim = null; }
      dirty = true;
    }
    const reveal = still ? 1 : Math.min(1, (now - born) / 1600);
    if (reveal < 1) dirty = true;
    if (dirty) { drawStatic(1 - Math.pow(1 - reveal, 3)); dirty = false; }
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height); ctx.drawImage(off, 0, 0);
    if (g && reveal >= 1) {
      spawn();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.globalCompositeOperation = LIGHT ? "source-over" : "lighter";
      const lit = hover >= 0 ? new Set(adj[hover]) : null;
      pulses = pulses.filter((p) => {
        p.t += p.v / 60;
        if (p.t >= 1) return false;
        const e = g!.edges[p.e], [A, B] = ends(e), s = hash(p.e);
        const head = at(A, B, s, p.t), tail = at(A, B, s, Math.max(0, p.t - 0.06)), on = lit?.has(p.e);
        const tone = on ? RGB.ink : tones[p.e], a = (e.kind === "similar" ? 0.35 : 0.85) * Math.sin(Math.PI * p.t) * (lit && !on ? 0.3 : 1);
        const grad = ctx.createLinearGradient(tail.x, tail.y, head.x, head.y);
        grad.addColorStop(0, `rgba(${tone},0)`); grad.addColorStop(1, `rgba(${tone},${a})`);
        ctx.strokeStyle = grad; ctx.lineWidth = on ? 2 : 1.4; ctx.beginPath(); ctx.moveTo(tail.x, tail.y); ctx.lineTo(head.x, head.y); ctx.stroke();
        ctx.fillStyle = `rgba(${tone},${a})`; ctx.beginPath(); ctx.arc(head.x, head.y, on ? 2 : 1.3, 0, Math.PI * 2); ctx.fill();
        return true;
      });
      ctx.globalCompositeOperation = "source-over";
    }
    if (!still || dirty || aim) raf = requestAnimationFrame(frame);
  }
  const kick = () => { if (!raf && !dead) raf = requestAnimationFrame(frame); };

  function pick(x: number, y: number): number {
    if (!g) return -1;
    let best = -1, bd = 10 * 10;
    for (const n of g.nodes) { const p = toScreen(pos[n.id]), d = (p.x - x) ** 2 + (p.y - y) ** 2; if (d < bd) { bd = d; best = n.id; } }
    return best;
  }
  function pickLayer(x: number, y: number): number {
    return cols.findIndex((c) => { const tl = toScreen({ x: c.x, y: c.top }); return x > tl.x - 14 && x < tl.x + 200 && y > tl.y - 50 && y < tl.y - 8; });
  }

  let drag: { x: number; y: number; cx: number; cy: number; moved: boolean } | null = null;
  cv.addEventListener("pointerdown", (e) => { drag = { x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y, moved: false }; cv.setPointerCapture(e.pointerId); });
  cv.addEventListener("pointermove", (e) => {
    const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    if (drag) {
      if (Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y) > 3) drag.moved = true;
      if (drag.moved) { aim = null; cam = { ...cam, x: drag.cx - (e.clientX - drag.x) / cam.k, y: drag.cy - (e.clientY - drag.y) / cam.k }; dirty = true; tip.hidden = true; kick(); return; }
    }
    const h = pick(x, y), L = h < 0 ? pickLayer(x, y) : -1;
    cv.style.cursor = h >= 0 || L >= 0 ? "pointer" : drag ? "grabbing" : "grab";
    if (h !== hover) { hover = h; dirty = true; kick(); }
    if (h >= 0 && g) {
      const n = g.nodes[h], real = adj[h].filter((i) => g!.edges[i].kind !== "similar").length;
      tip.innerHTML = `<b>${escH(n.name)}</b><small>${escH(n.path)}</small><span>${({ vault: "Vault note", doc: "Doc", code: "Code", test: "Test" })[n.kind]} · ${real} link${real === 1 ? "" : "s"} · ${adj[h].length - real} similar</span><em>Click to open</em>`;
      tip.hidden = false; tip.style.left = `${Math.min(x + 14, W - 260)}px`; tip.style.top = `${Math.min(y + 14, H - 70)}px`;
    } else tip.hidden = true;
  });
  cv.addEventListener("pointerleave", () => { if (hover >= 0) { hover = -1; dirty = true; kick(); } tip.hidden = true; });
  cv.addEventListener("pointerup", (e) => {
    const d = drag; drag = null;
    if (!d || d.moved || !g) return;
    const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, h = pick(x, y);
    if (h >= 0) return on.open(g.nodes[h]);
    const L = pickLayer(x, y);
    if (L >= 0) { const c = cols[L]; aim = { x: c.x + COL_GAP * 0.5, y: 0, k: Math.min(W / (COL_GAP * 2.2), H / (c.h + 160), 6) }; kick(); }
  });
  cv.addEventListener("dblclick", () => { aim = fitCam(); kick(); });
  cv.addEventListener("wheel", (e) => {
    e.preventDefault();
    const r = cv.getBoundingClientRect(), base = aim ?? cam, w = toWorld(e.clientX - r.left, e.clientY - r.top);
    const k = Math.max(0.05, Math.min(12, base.k * Math.exp(-e.deltaY * 0.0015)));
    // Keep the point under the cursor fixed.
    aim = { k, x: w.x - (e.clientX - r.left - W / 2) / k, y: w.y - (e.clientY - r.top - H / 2) / k };
    if (still) { cam = aim; aim = null; dirty = true; }
    kick();
  }, { passive: false });
  const zoomBy = (f: number) => { const b = aim ?? cam, k = Math.max(0.05, Math.min(12, b.k * f)); aim = { ...b, k }; if (still) { cam = aim; aim = null; dirty = true; } kick(); };
  host.querySelector(".agNCtl")!.addEventListener("click", (e) => { const z = (e.target as HTMLElement).closest<HTMLElement>("[data-z]")?.dataset.z; if (z === "in") zoomBy(1.5); else if (z === "out") zoomBy(1 / 1.5); else if (z === "fit") { aim = fitCam(); kick(); } });
  // A theme switch changes the tokens: re-read them and repaint.
  const themeWatch = new MutationObserver(() => { readTheme(host); if (g) tones = g.edges.map((e, i) => { const t = EDGE_TONES[e.kind]; return t[hash(i + 7) % t.length]; }); dirty = true; kick(); });
  themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "class"] });
  const ro = new ResizeObserver(() => { resize(); kick(); });
  const vis = () => kick();
  document.addEventListener("visibilitychange", vis);
  ro.observe(host);

  resize();
  return {
    set(next, title) {
      g = next; hover = -1; pulses = []; seeded = false; tip.hidden = true; layout();
      host.dataset.title = title ?? ""; const none = !next || !next.nodes.length; emptyEl.hidden = !none; legendEl.hidden = none;
      born = performance.now();
      const f = fitCam();
      cam = still ? f : { ...f, k: f.k * 0.82 }; aim = still ? null : f; dirty = true; kick();
    },
    fit() { aim = fitCam(); kick(); },
    destroy() { dead = true; ro.disconnect(); themeWatch.disconnect(); document.removeEventListener("visibilitychange", vis); if (raf) cancelAnimationFrame(raf); host.innerHTML = ""; },
  };
}
const escH = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
