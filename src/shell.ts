// New layout (UI redesign phase 2): the one sidebar (#shell), its collapse and resize, the board toolbar's More menu,
// and the number keys. Behind the "New layout" setting; with it off the body has no "nl" class and none of this shows.
import { navForDigit, ownsKeys, shellWidth, SHELL_DEFAULT } from "./nav";

interface ShellUi { shellW?: number; shellRail?: boolean }
export interface ShellCtx { ui(): ShellUi; save(): void; enabled(): boolean; nav(id: string): void }

let ctx: ShellCtx | undefined;
const body = document.body;

/** Apply the setting and the saved width and collapse state. Safe to call often (from applyLook). */
export function applyShell() {
  if (!ctx) return;
  const on = ctx.enabled(), u = ctx.ui();
  body.classList.toggle("nl", on);
  body.classList.toggle("shRail", on && !!u.shellRail);
  body.style.setProperty("--shell-full", `${u.shellW ?? SHELL_DEFAULT}px`);
  const b = document.getElementById("shellCollapse");
  if (b) {
    b.setAttribute("aria-expanded", String(!u.shellRail));
    b.title = u.shellRail ? "Expand the sidebar (Ctrl+Shift+B)" : "Collapse the sidebar to icons (Ctrl+Shift+B)";
    b.setAttribute("aria-label", u.shellRail ? "Expand the sidebar" : "Collapse the sidebar");
  }
  if (!on) more(false);
}

/** Collapse the sidebar to its icon rail, or expand it again. */
export function toggleRail(force?: boolean) {
  if (!ctx) return;
  const u = ctx.ui();
  u.shellRail = force ?? !u.shellRail;
  ctx.save();
  applyShell();
  window.dispatchEvent(new Event("resize")); // terminals and the board refit to the new width
}

function more(open: boolean) {
  const r = document.getElementById("railR"), b = document.getElementById("moreBtn");
  if (!r || !b) return;
  r.classList.toggle("open", open);
  b.classList.toggle("on", open);
  b.setAttribute("aria-expanded", String(open));
}

export function mountShell(c: ShellCtx) {
  ctx = c;
  document.getElementById("shellCollapse")?.addEventListener("click", () => toggleRail());

  // Drag the right edge to resize; drag far enough left and it snaps to the icon rail. Double-click toggles the rail.
  const grip = document.getElementById("shellGrip");
  grip?.addEventListener("dblclick", () => toggleRail());
  grip?.addEventListener("pointerdown", (e) => {
    if (!ctx?.enabled() || e.button !== 0) return;
    e.preventDefault();
    grip.setPointerCapture(e.pointerId);
    body.classList.add("shDragging");
    const move = (m: PointerEvent) => {
      const r = shellWidth(m.clientX), u = ctx!.ui();
      if (r.rail !== !!u.shellRail) u.shellRail = r.rail;
      if (!r.rail) u.shellW = r.w;
      applyShell();
    };
    const up = () => {
      grip.removeEventListener("pointermove", move);
      body.classList.remove("shDragging");
      ctx!.save();
      window.dispatchEvent(new Event("resize"));
    };
    grip.addEventListener("pointermove", move);
    grip.addEventListener("pointerup", up, { once: true });
    grip.addEventListener("pointercancel", up, { once: true });
  });

  // Board toolbar: the right rail's panels and studios open from More.
  document.getElementById("moreBtn")?.addEventListener("click", (e) => { e.stopPropagation(); more(!document.getElementById("railR")!.classList.contains("open")); });
  document.addEventListener("click", (e) => {
    const r = document.getElementById("railR");
    if (!r?.classList.contains("open")) return;
    const t = e.target as HTMLElement;
    // A click on a tool runs it (its own handler) and closes the menu; a click inside one of its own pop-ups keeps it open.
    if (t.closest("#railR .pop")) return;
    more(false);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && document.getElementById("railR")?.classList.contains("open")) { more(false); return; }
    // Number keys 1-9 open the sidebar's items, only when no text field, terminal or dialog has the keys.
    if (!ctx?.enabled() || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || e.repeat) return;
    const item = navForDigit(e.code);
    if (!item || ownsKeys(document.activeElement as HTMLElement | null) || document.querySelector("dialog[open]")) return;
    if (!document.getElementById("ctrl")?.hidden) return; // the control center has its own keys
    e.preventDefault();
    ctx.nav(item.id);
  });
  applyShell();
}
