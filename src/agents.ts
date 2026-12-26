import { invoke } from "@tauri-apps/api/core";
import { ask, message } from "@tauri-apps/plugin-dialog";
import { type Node, el } from "./types";
import { parseSkill, badges, buildRegistry, type Registry } from "./skillcontract";

// ---------- reading a project's Claude Code setup ----------
export type Scope = "project" | "user";
export interface SubAgent { name: string; description: string; model?: string; tools?: string[]; prompt: string; scope: Scope; path: string }
export interface Item { name: string; description: string; scope: Scope; path: string }
export interface SkillItem extends Item { status: string; errors: string[] }
export interface Inventory {
  home: string;
  settings: { path: string; scope: Scope; hooks: string[] }[];
  memory: { path: string; scope: Scope; lines: number }[];
  subagents: SubAgent[];
  commands: Item[];
  skills: SkillItem[];
  mcp: { name: string; scope: Scope; def: unknown; cli: "project" | "user" | "local" /* claude mcp's -s */ }[];
  plugins: { name: string; enabled: boolean }[];
  /** Skill contracts, project skills first, for the workflow runner. */
  registry: Registry;
}

const join = (...p: string[]) => p.map((x, i) => (i ? x.replace(/^[\\/]+/, "") : x.replace(/[\\/]+$/, ""))).join("/");
const readText = (path: string) => invoke<string>("read_text", { path }).catch(() => "");
const readJson = async (path: string) => { try { return JSON.parse(await readText(path) || "null"); } catch { return null; } };
const listDir = (path: string) => invoke<{ name: string; path: string; dir: boolean }[]>("list_dir", { path }).catch(() => []);

/** Minimal YAML frontmatter: `key: value` lines; tools may be a comma list or a [..] / "- item" list. */
export function frontmatter(text: string) {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  const meta: Record<string, string> = {};
  if (!m) return { meta, body: text };
  let last = "";
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^([A-Za-z_-]+):\s*(.*)$/);
    if (kv) { last = kv[1]; meta[last] = kv[2].trim().replace(/^["']|["']$/g, ""); }
    else if (last && /^\s*-\s+/.test(line)) meta[last] = [meta[last], line.replace(/^\s*-\s+/, "").trim()].filter(Boolean).join(", ");
  }
  return { meta, body: m[2] };
}
const toolList = (s?: string) => (s ? s.replace(/^\[|\]$/g, "").split(/\s*,\s*/).map((t) => t.replace(/^["']|["']$/g, "")).filter(Boolean) : undefined);

async function mdFiles(dir: string, depth = 1): Promise<string[]> {
  const out: string[] = [];
  for (const e of await listDir(dir)) {
    if (e.dir && depth > 0) out.push(...(await mdFiles(e.path, depth - 1)));
    else if (!e.dir && /\.md$/i.test(e.name)) out.push(e.path);
  }
  return out;
}

export async function inventory(cwd: string): Promise<Inventory> {
  const home = await invoke<string>("home_dir");
  const roots: [Scope, string][] = [["project", join(cwd, ".claude")], ["user", join(home, ".claude")]];
  const parsed: (ReturnType<typeof parseSkill> & { item: SkillItem })[] = [];
  const inv: Inventory = { home, settings: [], memory: [], subagents: [], commands: [], skills: [], mcp: [], plugins: [], registry: { skills: new Map(), problems: [] } };

  for (const [scope, root] of roots) {
    for (const f of ["settings.json", "settings.local.json"]) {
      const path = join(root, f), j = await readJson(path);
      if (j) inv.settings.push({ path, scope, hooks: Object.keys(j.hooks ?? {}) });
      if (scope === "user" && j?.enabledPlugins) Object.entries(j.enabledPlugins).forEach(([name, on]) => inv.plugins.push({ name, enabled: !!on }));
    }
    for (const path of await mdFiles(join(root, "agents"), 0)) {
      const { meta, body } = frontmatter(await readText(path));
      inv.subagents.push({ name: meta.name || path.split(/[\\/]/).pop()!.replace(/\.md$/i, ""), description: meta.description ?? "",
        model: meta.model || undefined, tools: toolList(meta.tools), prompt: body.trim(), scope, path });
    }
    for (const path of await mdFiles(join(root, "commands"), 1)) {
      const { meta } = frontmatter(await readText(path));
      inv.commands.push({ name: "/" + path.split(/[\\/]/).pop()!.replace(/\.md$/i, ""), description: meta.description ?? "", scope, path });
    }
    for (const e of (await listDir(join(root, "skills"))).filter((x) => x.dir)) {
      const path = join(e.path, "SKILL.md"), text = await readText(path);
      if (!text) continue;
      const { meta } = frontmatter(text);
      inv.skills.push({ name: meta.name || e.name, description: meta.description ?? "", scope, path, status: "enabled", errors: [] });
      parsed.push({ ...parseSkill(meta, e.name), item: inv.skills[inv.skills.length - 1] });
    }
  }
  // Contract check over all skills, project first so it shadows user skills of the same name: draft status and errors show as a badge.
  const ordered = [...parsed.filter((p) => p.item.scope === "project"), ...parsed.filter((p) => p.item.scope === "user")];
  badges(ordered.map((p) => ({ ...p, scope: p.item.scope }))).forEach((b, i) => Object.assign(ordered[i].item, b));
  inv.registry = buildRegistry(ordered);
  for (const [scope, path] of [["project", join(cwd, "CLAUDE.md")], ["project", join(cwd, ".claude", "CLAUDE.md")], ["user", join(home, ".claude", "CLAUDE.md")]] as [Scope, string][]) {
    const t = await readText(path);
    if (t) inv.memory.push({ path, scope, lines: t.split("\n").length });
  }
  // MCP servers: project .mcp.json, then the user's ~/.claude.json (global and this project's entry).
  const proj = await readJson(join(cwd, ".mcp.json"));
  Object.entries(proj?.mcpServers ?? {}).forEach(([name, def]) => inv.mcp.push({ name, scope: "project", def, cli: "project" }));
  const user = await readJson(join(home, ".claude.json"));
  Object.entries(user?.mcpServers ?? {}).forEach(([name, def]) => inv.mcp.push({ name, scope: "user", def, cli: "user" }));
  const norm = (p: string) => p.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
  const pe = Object.entries(user?.projects ?? {}).find(([p]) => norm(p) === norm(cwd))?.[1] as any;
  Object.entries(pe?.mcpServers ?? {}).forEach(([name, def]) => inv.mcp.push({ name, scope: "project", def, cli: "local" }));
  const installed = await readJson(join(home, ".claude", "plugins", "installed_plugins.json"));
  Object.keys(installed?.plugins ?? {}).forEach((name) => inv.plugins.some((p) => p.name === name) || inv.plugins.push({ name, enabled: false }));
  return inv;
}

export function agentFile(a: { name: string; description: string; model?: string; tools?: string[]; prompt: string }) {
  const lines = ["---", `name: ${a.name}`, `description: ${a.description.replace(/\n/g, " ")}`];
  if (a.tools?.length) lines.push(`tools: ${a.tools.join(", ")}`);
  if (a.model && a.model !== "inherit") lines.push(`model: ${a.model}`);
  return lines.concat("---", "", a.prompt.trim(), "").join("\n");
}

/** Runs `claude <args>` (no shell) for connector and plugin changes; the names come from config files, so they are checked first. */
async function claudeCli(cwd: string, args: string[]) {
  if (!args.every((a) => /^[\w.@:/-]+$/.test(a))) throw new Error("Unexpected characters in a name.");
  const r = await invoke<{ code: number; stdout: string; stderr: string }>("run_cmd", { cwd, program: "claude", args, stdin: null }); // project and local scopes are found from the folder it runs in
  if (r.code) throw new Error((r.stderr || r.stdout).trim().slice(0, 600) || `claude exited with ${r.code}`);
}

// ---------- the Agents studio node ----------
export interface StudioHost {
  cwd: string;
  openFile(path: string, title: string): void;
  runAgent(name: string, model?: string): void;
}
const MODELS = ["inherit", "opus", "sonnet", "haiku"];
const TOOLS = ["Read", "Grep", "Glob", "Edit", "Write", "Bash", "WebFetch", "WebSearch", "Task", "TodoWrite"];

export function mountAgents(body: HTMLElement, _n: Node, host: StudioHost) {
  const root = el("div", "agents");
  body.append(root);
  let inv: Inventory | null = null;

  const chip = (label: string, scope: Scope | "", title: string, onClick?: () => void) => {
    const c = el("button", "achip" + (scope ? " " + scope : ""), label);
    c.title = title;
    if (onClick) c.onclick = onClick; else c.disabled = true;
    return c;
  };
  const box = (title: string, cls: string, kids: HTMLElement[], empty: string) => {
    const b = el("section", "abox " + cls);
    b.append(el("h4", "", title));
    const list = el("div", "alist");
    // Long lists (hundreds of skills) show the first 30 and a count that expands them.
    const shown = kids.length > 30 ? kids.slice(0, 30) : kids;
    list.append(...(kids.length ? shown : [el("small", "hint", empty)]));
    if (kids.length > 30) {
      const more = el("button", "achip", `+${kids.length - 30} more`);
      more.onclick = () => { more.remove(); list.append(...kids.slice(30)); };
      list.append(more);
    }
    b.append(list);
    return b;
  };

  async function change(question: string, args: string[]) {
    if (!(await ask(question, { kind: "warning" }))) return;
    try { await claudeCli(host.cwd, args); } catch (e) { await message(String(e instanceof Error ? e.message : e), { kind: "error" }); }
    render();
  }
  async function render() {
    root.replaceChildren(el("p", "hint", "Reading the project's Claude Code setup…"));
    inv = await inventory(host.cwd);
    const i = inv;
    const top = el("div", "atier");
    top.append(
      box("Configuration", "config", [
        ...i.settings.map((s) => chip(s.path.split(/[\\/]/).pop()!, s.scope, `${s.path}${s.hooks.length ? "\nhooks: " + s.hooks.join(", ") : ""}`, () => host.openFile(s.path, s.path.split(/[\\/]/).pop()!))),
        ...i.memory.map((m) => chip("CLAUDE.md", m.scope, `${m.path} (${m.lines} lines)`, () => host.openFile(m.path, "CLAUDE.md"))),
      ], "No settings or CLAUDE.md yet."),
      Object.assign(el("div", "aorch"), { textContent: "Claude Code orchestrator" }),
    );
    const newAgent = el("button", "achip new", "+ New subagent");
    newAgent.onclick = () => edit();
    const mid = el("div", "atier");
    mid.append(
      box("Subagents", "subagents", [...i.subagents.map((a) => {
        const c = chip(`${a.name}${a.model ? " · " + a.model : ""}`, a.scope, `${a.description}\n${a.tools?.length ? "tools: " + a.tools.join(", ") : "all tools"}`, () => edit(a));
        return c;
      }), newAgent], ""),
      box("Commands", "commands", i.commands.map((c) => chip(c.name, c.scope, c.description || c.path, () => host.openFile(c.path, c.name))), "No slash commands."),
      box("Skills", "skills", i.skills.map((s) => {
        const c = chip(s.name + (s.status !== "enabled" ? " · " + s.status : "") + (s.errors.length ? " ⚠" : ""), s.scope, (s.description || s.path) + s.errors.map((m) => "\n⚠ " + m).join(""), () => host.openFile(s.path, s.name));
        if (s.status !== "enabled") c.classList.add("off");
        return c;
      }), "No skills."),
    );
    const hooks = i.settings.flatMap((s) => s.hooks.map((h) => ({ h, s })));
    const bot = el("div", "atier");
    bot.append(
      box("Hooks", "hooks", hooks.map(({ h, s }) => chip(h, s.scope, `defined in ${s.path}`, () => host.openFile(s.path, "settings"))), "No hooks."),
      box("MCP servers", "mcp", i.mcp.map((m) => chip(m.name, m.scope, `${JSON.stringify(m.def).slice(0, 300)}
Click to remove`, () => change(`Remove the MCP server "${m.name}" (${m.cli} scope)? Claude Code sessions started afterwards won't have it. Add it back with claude mcp add.`, ["mcp", "remove", m.name, "-s", m.cli]))), "No MCP servers."),
      box("Plugins", "plugins", i.plugins.map((p) => { const c = chip(p.name.split("@")[0], "", `${p.name}${p.enabled ? " (enabled)" : " (off)"}
Click to turn ${p.enabled ? "off" : "on"}`, () => change(`Turn ${p.enabled ? "off" : "on"} the plugin "${p.name}"? New Claude Code sessions pick up the change.`, ["plugin", p.enabled ? "disable" : "enable", p.name])); c.classList.toggle("off", !p.enabled); return c; }), "No plugins."),
    );
    const legend = el("div", "alegend");
    legend.innerHTML = `<span class="achip project">project</span><span class="achip user">user</span><span class="grow"></span>`;
    const refresh = el("button", "", "↻ Refresh");
    refresh.onclick = render;
    legend.append(refresh);
    root.replaceChildren(legend, top, mid, bot);
  }

  function edit(a?: SubAgent) {
    const f = document.createElement("form");
    f.className = "overlay form";
    f.innerHTML = `<h3>${a ? "Edit subagent" : "New subagent"}</h3>
      <div class="row"><label class="grow">Name <input name="name" required pattern="[a-z0-9-]+" placeholder="e.g. test-runner"></label>
        <label>Model <select name="model">${MODELS.map((m) => `<option>${m}</option>`).join("")}</select></label>
        <label>Saved for <select name="scope"><option value="project">this project</option><option value="user">all projects</option></select></label></div>
      <label>When to use it (the orchestrator reads this) <input name="description" required placeholder="e.g. Runs and fixes the test suite after code changes"></label>
      <label>Tools <span class="tools">${TOOLS.map((t) => `<label class="tl"><input type="checkbox" value="${t}">${t}</label>`).join("")}</span>
        <small>None ticked = all tools. Add others (e.g. Bash(npm test:*), mcp__rea__…) below.</small>
        <input name="extraTools" placeholder="more tools, comma separated"></label>
      <label class="grow">System prompt <textarea name="prompt" rows="8" required placeholder="You are … Your job is …"></textarea></label>
      <div class="row"><button type="button" data-a="cancel">Cancel</button>${a ? `<button type="button" data-a="delete">Delete</button><button type="button" data-a="run">Run in a console</button>` : ""}
        <span class="grow"></span><button class="primary">Save</button></div>`;
    const v = (k: string) => f.elements.namedItem(k) as HTMLInputElement;
    if (a) {
      v("name").value = a.name; v("description").value = a.description; v("prompt").value = a.prompt;
      (f.elements.namedItem("model") as HTMLSelectElement).value = a.model ?? "inherit";
      (f.elements.namedItem("scope") as HTMLSelectElement).value = a.scope;
      f.querySelectorAll<HTMLInputElement>(".tl input").forEach((c) => (c.checked = !!a.tools?.includes(c.value)));
      v("extraTools").value = (a.tools ?? []).filter((t) => !TOOLS.includes(t)).join(", ");
    }
    f.onclick = async (e) => {
      const act = (e.target as HTMLElement).dataset.a;
      if (act === "cancel") f.remove();
      if (act === "run" && a) { host.runAgent(a.name, a.model); f.remove(); }
      if (act === "delete" && a && (await ask(`Delete the subagent "${a.name}" (${a.path})?`, { kind: "warning" }))) {
        await invoke("remove_file", { path: a.path });
        f.remove();
        render();
      }
    };
    f.onsubmit = async (e) => {
      e.preventDefault();
      const tools = [...f.querySelectorAll<HTMLInputElement>(".tl input:checked")].map((c) => c.value)
        .concat(v("extraTools").value.split(",").map((t) => t.trim()).filter(Boolean));
      const name = v("name").value.trim();
      const scope = (f.elements.namedItem("scope") as HTMLSelectElement).value as Scope;
      const dir = scope === "project" ? join(host.cwd, ".claude", "agents") : join(inv!.home, ".claude", "agents");
      const path = join(dir, `${name}.md`);
      if (a && a.path !== path) await invoke("remove_file", { path: a.path }).catch(() => {});
      await invoke("write_file", { path, text: agentFile({ name, description: v("description").value.trim(), prompt: v("prompt").value,
        model: (f.elements.namedItem("model") as HTMLSelectElement).value, tools }) });
      f.remove();
      render();
    };
    body.append(f);
    v("name").focus();
  }
  render();
}
