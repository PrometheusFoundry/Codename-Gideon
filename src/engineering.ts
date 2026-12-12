// Engineering section of Settings: what the layer is, where each capability comes from and which ones are on. Pure HTML builder, every text escaped.
import type { Manifest } from "./capabilities/registry.ts";
import { esc } from "./types.ts";

/** Capability ids the user switched off. Anything but a list of strings (old or damaged data) means none. */
export const disabledOf = (s: { disabledCaps?: unknown }): string[] => Array.isArray(s.disabledCaps) ? s.disabledCaps.filter((x): x is string => typeof x === "string") : [];

export function engineeringHtml(manifests: Manifest[], o: { on: boolean; off: string[]; gates?: string }): string {
  const src = manifests.map((m) => `<li><b>${esc(m.source)}</b> ${esc(m.licence)}, commit <code>${esc(m.commit.slice(0, 8))}</code>${/^https:\/\//.test(m.url) ? ` <a href="${esc(m.url)}" rel="noreferrer">${esc(m.url.replace(/^https:\/\//, ""))}</a>` : ""}</li>`).join("");
  const caps = manifests.flatMap((m) => m.capabilities).map((c) => {
    const state = c.status === "planned" ? "planned" : !c.enabled || o.off.includes(c.id) ? "off" : "ready";
    const text = `${esc(c.id)}: ${esc(c.description)} (${esc(c.roles.join(", ") || "no agent role")}; ${state})`;
    return c.status === "ready" && c.enabled
      ? `<label class="check"><input type="checkbox" data-cap="${esc(c.id)}"${state === "ready" ? " checked" : ""} /> ${text}</label>`
      : `<small class="hint">${text}</small>`;
  }).join("");
  return `<small>The layer is <b>${o.on ? "on" : "off"}</b> (the checkbox above). Switch single capabilities off here; they apply when the layer is on.</small>`
    + `<ul class="hint">${src}</ul>${caps}<small class="hint">Last mission: ${esc(o.gates || "no gate line yet")}</small>`;
}
