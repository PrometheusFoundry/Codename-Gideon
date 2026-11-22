/** The project's GitHub repo through the user's own `gh`: what to run per list, and how to turn its JSON into rows. */
export type GhKind = "prs" | "issues" | "branches" | "commits";
export interface GhRow { id: string; title: string; tag: string; who: string; at: string; url: string }

export const GH_KINDS: [GhKind, string][] = [["prs", "Pull requests"], ["issues", "Issues"], ["branches", "Branches"], ["commits", "Commits"]];

/** `gh` arguments per list. `{owner}/{repo}` is filled in by gh from the folder's git remote. */
export function ghArgs(kind: GhKind): string[] {
  switch (kind) {
    case "prs": return ["pr", "list", "--state", "all", "--limit", "30", "--json", "number,title,state,isDraft,author,updatedAt,url"];
    case "issues": return ["issue", "list", "--state", "all", "--limit", "30", "--json", "number,title,state,author,updatedAt,url"];
    case "branches": return ["api", "repos/{owner}/{repo}/branches?per_page=100", "--jq", "[.[] | {name, sha: .commit.sha[0:7]}]"];
    case "commits": return ["api", "repos/{owner}/{repo}/commits?per_page=30", "--jq",
      '[.[] | {sha: .sha[0:7], msg: (.commit.message | split("\\n")[0]), who: (.author.login // .commit.author.name), at: .commit.author.date, url: .html_url}]'];
  }
}

/** Rows from gh's JSON output. `repoUrl` builds branch links (the branches API has no web URL). Bad JSON gives no rows. */
export function ghRows(kind: GhKind, stdout: string, repoUrl = ""): GhRow[] {
  let j: any;
  try { j = JSON.parse(stdout); } catch { return []; }
  if (!Array.isArray(j)) return [];
  switch (kind) {
    case "prs": return j.map((x) => ({ id: `#${x.number}`, title: String(x.title ?? ""), tag: x.isDraft && x.state === "OPEN" ? "draft" : String(x.state ?? "").toLowerCase(), who: x.author?.login ?? "", at: x.updatedAt ?? "", url: x.url ?? "" }));
    case "issues": return j.map((x) => ({ id: `#${x.number}`, title: String(x.title ?? ""), tag: String(x.state ?? "").toLowerCase(), who: x.author?.login ?? "", at: x.updatedAt ?? "", url: x.url ?? "" }));
    case "branches": return j.map((x) => ({ id: String(x.sha ?? ""), title: String(x.name ?? ""), tag: "", who: "", at: "", url: repoUrl ? `${repoUrl}/tree/${encodeURIComponent(x.name)}` : "" }));
    case "commits": return j.map((x) => ({ id: String(x.sha ?? ""), title: String(x.msg ?? ""), tag: "", who: String(x.who ?? ""), at: x.at ?? "", url: x.url ?? "" }));
  }
}
