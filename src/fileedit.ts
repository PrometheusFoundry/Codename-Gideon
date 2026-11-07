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
  host.innerHTML = `<header class="gdHead"><button class="gdMini" data-fe="back">← Files</button><h3 class="mono">${esc(label)}</h3><span class="grow"></span><small class="mut" data-fe-note></small>
    ${kind ? '<button class="gdMini" data-fe="view">Preview</button>' : ""}<button class="gdBtn primary" data-fe="save" disabled>Save</button></header>
    <textarea spellcheck="false" disabled></textarea><div class="gdFePrev" hidden></div>`;
  const ta = host.querySelector("textarea")!, note = host.querySelector<HTMLElement>("[data-fe-note]")!, prev = host.querySelector<HTMLElement>(".gdFePrev")!, save = host.querySelector<HTMLButtonElement>("[data-fe=save]")!;
  const dirty = () => ta.value !== saved;
  invoke<string>("read_text", { path }).then((t) => { saved = t; ta.value = drafts.get(path) ?? t; ta.disabled = false; ta.focus(); ta.dispatchEvent(new Event("input")); }, (e) => { note.textContent = `Cannot open: ${e}`; });
  ta.oninput = () => { if (dirty()) drafts.set(path, ta.value); else drafts.delete(path); save.disabled = !dirty(); note.textContent = dirty() ? "Unsaved changes" : ""; };
  ta.onkeydown = (e) => { if (e.key === "s" && e.ctrlKey) { e.preventDefault(); void doSave(); } };
  async function doSave() {
    if (!dirty()) return;
    try { await invoke("write_file", { path, text: ta.value }); saved = ta.value; drafts.delete(path); save.disabled = true; note.textContent = "Saved"; }
    catch (e) { note.textContent = `Not saved: ${e}`; }
  }
  host.onclick = async (e) => {
    const a = (e.target as HTMLElement).closest<HTMLElement>("[data-fe]")?.dataset.fe;
    if (a === "save") return void doSave();
    if (a === "back") { if (!dirty() || (await ask("Close without saving your changes?", { kind: "warning", okLabel: "Discard" }))) { drafts.delete(path); close(); } return; }
    if (a === "view") {
      view = !view;
      // HTML runs in a sandbox with no scripts, so a page from the repo can't reach the app.
      if (view) prev.innerHTML = kind === "md" ? md(ta.value) : `<iframe sandbox="" srcdoc="${esc(ta.value)}"></iframe>`;
      prev.hidden = !view; ta.hidden = view;
      (e.target as HTMLElement).textContent = view ? "Edit" : "Preview";
    }
  };
}
