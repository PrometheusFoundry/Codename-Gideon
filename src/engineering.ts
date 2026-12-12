// Engineering section of Settings: what the layer is, where each capability comes from and which ones are on. Pure HTML builder, every text escaped.
import type { Manifest } from "./capabilities/registry.ts";
import { esc } from "./types.ts";

/** Ids of the briefs that are off. All are off until the user switches one on: the 2026-12-12 benchmark showed more tokens and no gain
 *  (docs/integrations/BENCHMARK_RESULTS.md). Anything but a list of strings (old or damaged data) means none on. */
export const briefsOff = (s: { enabledCaps?: unknown }, manifests: Manifest[]): string[] => {
  const on = Array.isArray(s.enabledCaps) ? s.enabledCaps : [];
  return manifests.flatMap((m) => m.capabilities).map((c) => c.id).filter((id) => !on.includes(id));
};

export function engineeringHtml(manifests: Manifest[], o: { on: boolean; off: string[]; gates?: string }): string {
  const src = manifests.map((m) => `<li><b>${esc(m.source)}</b> ${esc(m.licence)}, commit <code>${esc(m.commit.slice(0, 8))}</code>${/^https:\/\//.test(m.url) ? ` <a href="${esc(m.url)}" rel="noreferrer">${esc(m.url.replace(/^https:\/\//, ""))}</a>` : ""}</li>`).join("");
  const all = manifests.flatMap((m) => m.capabilities), line = (c: Manifest["capabilities"][number]) => `${esc(c.id)}: ${esc(c.description)}${c.roles.length ? ` (${esc(c.roles.join(", "))})` : ""}`;
  const briefs = all.filter((c) => c.status === "ready" && c.enabled && c.roles.length), rest = all.filter((c) => !briefs.includes(c)); // only a brief for an agent has a switch that does something
  const caps = briefs.map((c) => `<label class="check"><input type="checkbox" data-cap="${esc(c.id)}"${o.off.includes(c.id) ? "" : " checked"} /> ${line(c)}</label>`).join("")
    + `<details><summary><small>${rest.length} without a switch: built into the app, covered by another entry, or left out</small></summary><ul class="hint">${rest.map((c) => `<li>${line(c)}</li>`).join("")}</ul></details>`;
  return `<small>The layer is <b>${o.on ? "on" : "off"}</b> (the checkbox above). It turns on the command guard and the gates. Agent briefs are off until you switch them on here: in our benchmark they used more tokens and found nothing extra.</small>`
    + `<ul class="hint">${src}</ul>${caps}<p class="hint"><small>Last mission: ${esc(o.gates || "no gate line yet")}</small></p>`;
}
