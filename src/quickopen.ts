import { el } from "./types";

// Quick open (Ctrl+Shift+P): one search box over consoles, commands and the project's files.
export interface QuickItem { label: string; hint: string; kind: "console" | "command" | "file"; status?: string; run(): void }

/** Subsequence match with a score: consecutive and word-start hits rank higher. */
function score(q: string, s: string) {
  if (!q) return 1;
  const t = s.toLowerCase();
  let i = 0, sc = 0, run = 0;
  for (let j = 0; j < t.length && i < q.length; j++) {
    if (t[j] === q[i]) { i++; run++; sc += run * 2 + (j === 0 || /[\s/._-]/.test(t[j - 1]) ? 4 : 0); } else run = 0;
  }
  return i === q.length ? sc - t.length * 0.01 : 0;
}

/** `typed` adds rows made from the text in the box (e.g. "Ask GIDEON: ..."); they follow the matches, and lead when nothing matches. */
export function quickOpen(items: () => QuickItem[], files: () => Promise<QuickItem[]>, typed?: (text: string) => QuickItem[]) {
  document.querySelector("#quickDlg")?.remove();
  const dlg = el("dialog") as HTMLDialogElement;
  dlg.id = "quickDlg";
  const input = el("input", "qoInput");
  input.placeholder = "Go to a console, run a command, or open a file…";
  const list = el("div", "qoList");
  dlg.append(input, list);
  document.body.append(dlg);
  let all = items(), sel = 0, shown: QuickItem[] = [];
  files().then((f) => { all = [...all, ...f]; render(); }).catch(() => {});
  const render = () => {
    const q = input.value.toLowerCase().trim();
    shown = all.map((it) => ({ it, s: score(q, it.label) * (it.kind === "file" ? 0.8 : 1) })).filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s).slice(0, 40).map((x) => x.it);
    if (typed && input.value.trim()) shown = [...shown, ...typed(input.value.trim())];
    sel = Math.min(sel, Math.max(0, shown.length - 1));
    list.replaceChildren(...shown.map((it, i) => {
      const r = el("button", "qoRow" + (i === sel ? " on" : ""));
      if (it.status) r.append(el("span", "dot " + it.status));
      r.append(el("span", "qoKind " + it.kind, it.kind), el("b", "grow", it.label), el("small", "hint", it.hint));
      r.onclick = () => { dlg.close(); it.run(); };
      return r;
    }));
    if (!shown.length) list.append(el("p", "hint", "No match."));
    list.querySelector(".on")?.scrollIntoView({ block: "nearest" });
  };
  input.oninput = () => { sel = 0; render(); };
  input.onkeydown = (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); sel = Math.max(0, Math.min(shown.length - 1, sel + (e.key === "ArrowDown" ? 1 : -1))); render(); }
    if (e.key === "Enter" && shown[sel]) { e.preventDefault(); dlg.close(); shown[sel].run(); }
  };
  dlg.addEventListener("close", () => dlg.remove());
  dlg.addEventListener("click", (e) => e.target === dlg && dlg.close());
  render();
  dlg.showModal();
  input.focus();
}
