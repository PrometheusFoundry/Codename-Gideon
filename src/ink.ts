import type { Board, Stroke } from "./types";

const NS = "http://www.w3.org/2000/svg";

/** Smooth path through the points: quadratic curves between midpoints. */
function pathOf(p: number[]) {
  if (p.length < 4) return `M${p[0]} ${p[1]}l0.1 0`;
  let d = `M${p[0]} ${p[1]}`;
  for (let i = 2; i < p.length - 2; i += 2) d += `Q${p[i]} ${p[i + 1]} ${(p[i] + p[i + 2]) / 2} ${(p[i + 1] + p[i + 3]) / 2}`;
  return d + `L${p[p.length - 2]} ${p[p.length - 1]}`;
}

/** Freehand ink that lives in board coordinates, above the nodes, so it pans/zooms and can mark up images. */
export class Ink {
  svg = document.createElementNS(NS, "svg");
  private current: { s: Stroke; path: SVGPathElement } | null = null;
  constructor(world: HTMLElement, private b: Board, private save: () => void) {
    this.svg.setAttribute("class", "ink");
    world.append(this.svg);
    (b.ink ?? []).forEach((s) => this.draw(s));
  }
  private draw(s: Stroke) {
    const path = document.createElementNS(NS, "path");
    path.setAttribute("d", pathOf(s.p));
    path.setAttribute("stroke", s.c);
    path.setAttribute("stroke-width", String(s.w));
    path.onclick = () => this.svg.classList.contains("erasing") && this.remove(s, path);
    this.svg.append(path);
    return path;
  }
  private remove(s: Stroke, path: SVGPathElement) {
    this.b.ink = (this.b.ink ?? []).filter((x) => x !== s);
    path.remove();
    this.save();
  }
  setErasing(on: boolean) { this.svg.classList.toggle("erasing", on); }
  down(x: number, y: number, color: string, width: number) {
    const s: Stroke = { c: color, w: width, p: [Math.round(x), Math.round(y)] };
    this.current = { s, path: this.draw(s) };
  }
  move(x: number, y: number) {
    const c = this.current;
    if (!c) return;
    const [lx, ly] = c.s.p.slice(-2);
    if (Math.hypot(x - lx, y - ly) < 2) return;
    c.s.p.push(Math.round(x), Math.round(y));
    c.path.setAttribute("d", pathOf(c.s.p));
  }
  up() {
    if (!this.current) return;
    (this.b.ink ??= []).push(this.current.s);
    this.current = null;
    this.save();
  }
  clear() {
    this.b.ink = [];
    this.svg.replaceChildren();
    this.save();
  }
}
