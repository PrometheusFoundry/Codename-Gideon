// A project file opened from the Files tab: edit and save, with a rendered view for Markdown and HTML.
import { invoke } from "@tauri-apps/api/core";
import { ask } from "@tauri-apps/plugin-dialog";
import { esc } from "./types";
import { md } from "./studios";

/** Unsaved text by path: leaving the tab rebuilds the page, and the edits must survive that. */
const drafts = new Map<string, string>();

export function mountFileEdit(host: HTMLElement, path: string, label: string, close: () => void) {
  const kind = /\.(md|markdown)$/i.test(path) ? "md" : /\.html?$/i.test(path) ? "html" : "";
  let saved = "", view = false;
  const parts = label.split("/"), name = parts.pop()!;
  host.innerHTML = `<header class="feBar"><button class="gdMini" data-fe="back">← Files</button><div class="feName"><b class="mono">${esc(name)}</b>${parts.length ? `<small class="mut mono">${esc(parts.join("/"))}</small>` : ""}<i class="feDirty" hidden title="Unsaved changes"></i></div><span class="grow"></span><small class="mut" data-fe-note></small>
    ${kind ? '<div class="feSeg"><button class="on" data-fe="edit">Edit</button><button data-fe="view">Preview</button></div>' : ""}<button class="gdBtn primary" data-fe="save" disabled title="Save (Ctrl+S)">Save</button></header>
    <div class="feWrap"><pre class="feGut mono" aria-hidden="true">1</pre><textarea spellcheck="false" wrap="off" disabled aria-label="File contents"></textarea></div><div class="gdFePrev fePrev" hidden></div>`;
  const ta = host.querySelector("textarea")!, gut = host.querySelector<HTMLElement>(".feGut")!, wrap = host.querySelector<HTMLElement>(".feWrap")!, dot = host.querySelector<HTMLElement>(".feDirty")!;
  const note = host.querySelector<HTMLElement>("[data-fe-note]")!, prev = host.querySelector<HTMLElement>(".gdFePrev")!, save = host.querySelector<HTMLButtonElement>("[data-fe=save]")!;
  let lines = 0;
  const gutter = () => { const n = ta.value.split("\n").length; if (n !== lines) { lines = n; gut.textContent = Array.from({ length: n }, (_, i) => i + 1).join("\n"); } };
  ta.onscroll = () => { gut.scrollTop = ta.scrollTop; };
  const dirty = () => ta.value !== saved;
  invoke<string>("read_text", { path }).then((t) => { saved = t; ta.value = drafts.get(path) ?? t; ta.disabled = false; ta.focus(); ta.dispatchEvent(new Event("input")); }, (e) => { note.textContent = `Cannot open: ${e}`; });
  ta.oninput = () => { if (dirty()) drafts.set(path, ta.value); else drafts.delete(path); save.disabled = !dirty(); dot.hidden = !dirty(); note.textContent = dirty() ? "Unsaved changes" : ""; gutter(); };
  ta.onkeydown = (e) => { if (e.key === "s" && e.ctrlKey) { e.preventDefault(); void doSave(); } };
  async function doSave() {
    if (!dirty()) return;
    try { await invoke("write_file", { path, text: ta.value }); saved = ta.value; drafts.delete(path); save.disabled = true; dot.hidden = true; note.textContent = "Saved"; }
    catch (e) { note.textContent = `Not saved: ${e}`; }
  }
  host.onclick = async (e) => {
    const a = (e.target as HTMLElement).closest<HTMLElement>("[data-fe]")?.dataset.fe;
    if (a === "save") return void doSave();
    if (a === "back") { if (!dirty() || (await ask("Close without saving your changes?", { kind: "warning", okLabel: "Discard" }))) { drafts.delete(path); close(); } return; }
    if (a === "view" || a === "edit") {
      view = a === "view";
      // HTML runs in a sandbox with no scripts, so a page from the repo can't reach the app.
      if (view) prev.innerHTML = kind === "md" ? md(ta.value) : `<iframe sandbox="" srcdoc="${esc(ta.value)}"></iframe>`;
      prev.hidden = !view; wrap.hidden = view;
      host.querySelectorAll<HTMLElement>(".feSeg button").forEach((b) => b.classList.toggle("on", b.dataset.fe === a));
      if (!view) ta.focus();
    }
  };
}
