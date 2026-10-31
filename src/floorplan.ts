import { invoke } from "@tauri-apps/api/core";
import { docUrl } from "./guard";
import { type Ctx, type Node, el } from "./types";

/** Read-only view of <project>/floorplan/index.html. Its page scripts run only inside the sandboxed frame; nothing else from the repo runs. */
export function mountFloorplan(body: HTMLElement, _n: Node, ctx: Ctx) {
  const root = el("div", "panel graphify");
  const bar = el("div", "row");
  const status = el("small", "hint grow");
  const reload = el("button", "", "Reload");
  bar.append(status, reload);
  const frame = el("iframe", "gframe");
  // Generated page: scripts and popups, no app access.
  frame.setAttribute("sandbox", "allow-scripts allow-popups");
  root.append(bar, frame);
  body.append(root);

  const dir = ctx.cwd.replace(/[\\/]+$/, "") + "/floorplan";

  async function load() {
    const files = await invoke<string[]>("list_files", { root: dir, ext: "html" }).catch(() => [] as string[]);
    const has = files.includes("index.html");
    frame.hidden = !has;
    if (!has) {
      frame.removeAttribute("src");
      frame.dataset.src = "";
      status.textContent = 'No floorplan/ in this project yet. Ask GIDEON: "Make me a floorplan of this app."';
      return;
    }
    status.textContent = 'Ask GIDEON "Update the floorplan" to refresh it.';
    const src = docUrl(`${dir}/index.html`);
    if (frame.dataset.src !== src) { frame.dataset.src = src; frame.src = src; }
  }
  reload.onclick = () => { frame.dataset.src = ""; frame.removeAttribute("src"); load(); };
  load();
}
