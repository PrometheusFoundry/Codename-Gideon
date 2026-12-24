// One list drives the sidebar, the command palette and the number keys, so the three always agree (UI redesign phase 2).
// Pure: no DOM, so tests/nav.test.ts can run it under Node.

export type NavId = "overview" | "boards" | "agile" | "tasks" | "processes" | "workflows" | "agents" | "models" | "usage" | "knowledge" | "activity" | "assurance" | "settings";
export interface NavItem { id: NavId; label: string; group: string; hint: string }

const ITEMS: [NavId, string, string, string][] = [
  ["overview", "Overview", "", "GIDEON chat, approvals and what is running"],
  ["boards", "Boards", "", "the canvas of consoles and agents"],
  ["agile", "Agile", "Work", "every card by stage"],
  ["tasks", "Tasks", "Work", "everything running or finished"],
  ["processes", "Processes", "Work", "every live agent process: stop or open it"],
  ["workflows", "Workflows", "Work", "agent hive, flow and Langflow"],
  ["agents", "Agents", "Crew", "the roster and its models"],
  ["models", "Models", "Crew", "tiers, routing and fallbacks"],
  ["usage", "Usage", "Crew", "tokens and limits"],
  ["knowledge", "Knowledge", "Knowledge", "memory, notes and the neural map"],
  ["activity", "Activity & Logs", "Knowledge", "audit events and logs"],
  ["assurance", "Assurance", "Knowledge", "verification evidence per project"],
];

/** Main navigation, in sidebar order. Settings sits apart at the foot of the sidebar. */
export const NAV: NavItem[] = ITEMS.map(([id, label, group, hint]) => ({ id, label, group, hint }));
export const SETTINGS: NavItem = { id: "settings", label: "Settings", group: "", hint: "agents, theme, shortcuts" };

/** The item a bare number key opens: 1 is the first item, up to 9. */
export function navForDigit(code: string): NavItem | undefined {
  const m = /^(?:Digit|Numpad)([1-9])$/.exec(code);
  return m ? NAV[+m[1] - 1] : undefined;
}
/** The number shown next to an item, or "" past the ninth. */
export const digitFor = (id: NavId) => { const i = NAV.findIndex((n) => n.id === id); return i >= 0 && i < 9 ? String(i + 1) : ""; };

/**
 * Whether a bare key press belongs to what has focus rather than to the app: text fields, terminals (xterm types through a
 * hidden textarea), editors, embedded pages and open dialogs. Buttons and links do not count, so a number key still works
 * right after clicking a sidebar item.
 */
export function ownsKeys(el: { tagName: string; isContentEditable?: boolean; closest(sel: string): unknown } | null): boolean {
  if (!el) return false;
  return /^(INPUT|TEXTAREA|SELECT|IFRAME)$/.test(el.tagName) || !!el.isContentEditable || !!el.closest(".xterm, dialog, .cm-editor");
}

export const SHELL_MIN = 200, SHELL_MAX = 360, SHELL_DEFAULT = 248, SHELL_RAIL = 64;
/** Sidebar width after a drag; dragging well below the minimum collapses it to the icon rail. */
export function shellWidth(px: number): { w: number; rail: boolean } {
  if (!Number.isFinite(px)) return { w: SHELL_DEFAULT, rail: false };
  if (px < SHELL_MIN - 60) return { w: SHELL_DEFAULT, rail: true };
  return { w: Math.round(Math.min(SHELL_MAX, Math.max(SHELL_MIN, px))), rail: false };
}

export const DOCK_MIN = 300, DOCK_MAX = 560, DOCK_DEFAULT = 380;
/** GIDEON dock width after a drag, clamped; a bad value gives the default. */
export const dockWidth = (px: number) => (Number.isFinite(px) ? Math.round(Math.min(DOCK_MAX, Math.max(DOCK_MIN, px))) : DOCK_DEFAULT);
