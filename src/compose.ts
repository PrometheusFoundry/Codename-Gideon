import { el } from "./types";
import { paint, ic } from "./icons";

// Compose a group: name a team, pick its role, choose how many of each agent, spawn them as one framed group.
export interface ComposeHost {
  agents: { id: string; name: string }[];
  teams(): string[];                                   // teams already on the board
  spawnGroup(team: string, role: string, picks: { agent: string; count: number }[]): void;
}

const ROLES = ["general", "frontend", "backend", "tests", "review", "docs", "security", "design"];
const counts: Record<string, number> = { claude: 2 };
let role = "general", team = "";

export function openCompose(h: ComposeHost, anchor: HTMLElement) {
  document.querySelector("#composePop")?.remove();
  const pop = el("div", "pop up composePop");
  pop.id = "composePop";
  const close = () => { pop.remove(); document.removeEventListener("pointerdown", outside, true); };
  const outside = (e: Event) => !pop.contains(e.target as Node) && e.target !== anchor && close();
  document.addEventListener("pointerdown", outside, true);

  const render = () => {
    pop.replaceChildren();
    pop.append(el("b", "", "Compose a group"));
    const name = el("input", "cpName");
    name.placeholder = "Team name, e.g. docs";
    name.value = team;
    name.setAttribute("list", "cpTeams");
    name.oninput = () => (team = name.value.trim());
    const dl = el("datalist");
    dl.id = "cpTeams";
    dl.append(...h.teams().map((t) => Object.assign(el("option"), { value: t })));
    pop.append(name, dl);

    const roles = el("div", "cpRoles");
    for (const r of ROLES) {
      const c = el("button", "chip" + (role === r ? " on" : ""), r);
      c.onclick = () => { role = r; render(); };
      roles.append(c);
    }
    pop.append(roles);

    const grid = el("div", "cpAgents");
    for (const a of h.agents) {
      const row = el("div", "cpAgent" + (counts[a.id] ? " on" : ""));
      const minus = el("button", "", "−"), plus = el("button", "", "+");
      minus.title = `One less ${a.name}`;
      plus.title = `One more ${a.name}`;
      minus.onclick = () => { counts[a.id] = Math.max(0, (counts[a.id] ?? 0) - 1); render(); };
      plus.onclick = () => { counts[a.id] = Math.min(12, (counts[a.id] ?? 0) + 1); render(); };
      row.append(el("span", "grow", a.name), minus, el("b", "", String(counts[a.id] ?? 0)), plus);
      grid.append(row);
    }
    pop.append(grid);

    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    const go = el("button", "primary", "");
    go.innerHTML = `${ic("users")} Spawn ${total}`;
    go.disabled = !total;
    go.onclick = () => {
      h.spawnGroup(team || role, role, Object.entries(counts).filter(([, c]) => c > 0).map(([agent, count]) => ({ agent, count })));
      close();
    };
    const foot = el("div", "row");
    foot.append(el("small", "hint grow", "Then talk to them all: @team:name in the composer"), go);
    pop.append(foot);
    paint(pop);
  };
  render();
  document.body.append(pop);
  pop.querySelector<HTMLInputElement>(".cpName")?.focus();
}
