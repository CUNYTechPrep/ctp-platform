// A made-up GitHub, on this computer only, for Publish on a team's board (lib/github/write.ts). The tests use it too. It knows repos, issues, labels, milestones
// and "blocked by", takes any word as a key, and sends nothing anywhere:
//
//   pnpm github:practice
//
// starts it with the made-up repos of your local database. What you publish is there until you stop it.

type Person = { id: string; login: string; /** "User" when it isn't said. */ type?: "User" | "Bot" };
export type PracticeIssue = { id: number; number: number; title: string; body: string; state: "open" | "closed"; state_reason: string | null; labels: string[]; milestone: number | null; assignees: Person[]; blockedBy: number[]; pull: boolean; user: Person; /** The app that opened it. */ via?: string };
export type PracticeRepo = { id: string; name: string; private: boolean; labels: string[]; milestones: { number: number; title: string; state: "open" | "closed" }[]; issues: PracticeIssue[]; /** Who can be assigned. Everyone, when it's null. */ members: string[] | null };

export function practiceGitHub(repos: PracticeRepo[], people: Person[] = []) {
  /** Every request that got here, and what was in it. */
  const calls: { method: string; path: string; body: Record<string, unknown> | null; token: string }[] = [];
  const tokens = new Map<string, { repo: string; issues: string }>();
  let given = 0;
  let clock = Date.now();
  /** What happens before the next answer to a change: `answer` replaces it, and `lose` does the change and gives no answer. */
  const state: { before: ((call: (typeof calls)[number]) => { answer?: Response; lose?: boolean } | void) | null } = { before: null };
  const json = (body: unknown, status = 200) => new Response(body === null ? null : JSON.stringify(body), { status });
  const nobody: Person = { id: "practice-app", login: "ctp-platform[bot]", type: "Bot" };
  const allIssues = () => repos.flatMap(({ issues }) => issues);

  const shown = (repo: PracticeRepo, issue: PracticeIssue) => ({
    id: issue.id, number: issue.number, title: issue.title, body: issue.body, state: issue.state, state_reason: issue.state_reason,
    labels: issue.labels.map((name) => ({ name })),
    milestone: milestoneIn(repo, issue.milestone),
    assignees: issue.assignees, user: { type: "User", ...issue.user }, performed_via_github_app: issue.via ? { id: issue.via } : null, created_at: new Date(clock).toISOString(), updated_at: new Date((clock += 1000)).toISOString(), closed_at: issue.state === "closed" ? new Date(clock).toISOString() : null,
    ...(issue.pull && { pull_request: {} }),
  });
  function milestoneIn(repo: PracticeRepo, number: number | null) {
    const one = repo.milestones.find((each) => each.number === number);
    const its = repo.issues.filter(({ milestone }) => milestone === number);
    return one ? { ...one, open_issues: its.filter((issue) => issue.state === "open").length, closed_issues: its.filter((issue) => issue.state === "closed").length, updated_at: new Date(clock).toISOString() } : null;
  }
  function apply(repo: PracticeRepo, issue: PracticeIssue, change: Record<string, unknown>) {
    const { assignees, ...rest } = change as Partial<PracticeIssue> & { assignees?: string[] };
    Object.assign(issue, rest);
    if (assignees) issue.assignees = people.filter(({ login }) => assignees.includes(login) && (repo.members === null || repo.members.includes(login)));
  }

  function answer(method: string, path: string, body: Record<string, unknown> | null, token: string): Response {
    const [where, query] = path.split("?") as [string, string?];
    const app = /^\/app\/installations\/([^/]+)\/access_tokens$/.exec(where);
    if (app && method === "POST") {
      const repo = repos.find(({ id }) => id === String((body?.repository_ids as unknown[])?.[0]));
      if (!repo) return json({ message: "Not Found" }, 404);
      const word = `practice-${(given += 1)}`;
      const issues = String((body?.permissions as Record<string, string>)?.issues);
      tokens.set(word, { repo: repo.id, issues });
      return json({ token: word, permissions: { issues, metadata: "read" }, repositories: [{ id: repo.id }] }, 201);
    }
    const may = tokens.get(token);
    if (!may) return json({ message: "Bad credentials" }, 401);
    if (where === "/installation/token" && method === "DELETE") return tokens.delete(token) ? json(null, 204) : json({}, 404);
    const user = /^\/user\/(.+)$/.exec(where);
    if (user) { const one = people.find(({ id }) => id === decodeURIComponent(user[1]!)); return one ? json(one) : json({}, 404); }
    const [, name, rest = ""] = /^\/repos\/([^/]+\/[^/]+)(\/.*)?$/.exec(where) ?? [];
    const repo = repos.find((one) => one.name === name);
    if (!repo || (repo.private && may.repo !== repo.id)) return json({ message: "Not Found" }, 404);
    if (method !== "GET" && (may.repo !== repo.id || may.issues !== "write")) return json({ message: "Resource not accessible by integration" }, 403);
    if (rest === "") return json({ id: repo.id, full_name: repo.name, private: repo.private, visibility: repo.private ? "private" : "public", archived: false, has_issues: true });
    const page = Number(new URLSearchParams(query).get("page") ?? 1);
    const some = <T>(all: T[]) => json(all.slice((page - 1) * 100, page * 100));
    if (rest === "/labels") {
      if (method === "GET") return some(repo.labels.map((label) => ({ name: label })));
      if (repo.labels.includes(String(body!.name))) return json({ message: "Validation Failed" }, 422);
      repo.labels.push(String(body!.name));
      return json(body, 201);
    }
    if (rest === "/milestones") {
      if (method === "GET") return some(repo.milestones.map(({ number }) => milestoneIn(repo, number)));
      const number = Math.max(0, ...repo.milestones.map((one) => one.number)) + 1;
      repo.milestones.push({ number, title: String(body!.title), state: "open" });
      return json(milestoneIn(repo, number), 201);
    }
    if (rest === "/issues") {
      if (method === "GET") return some([...repo.issues].reverse().map((issue) => shown(repo, issue)));
      const issue: PracticeIssue = { id: Math.max(1000, ...allIssues().map(({ id }) => id)) + 1, number: Math.max(0, ...repo.issues.map(({ number }) => number)) + 1, title: "", body: "", state: "open", state_reason: null, labels: [], milestone: null, assignees: [], blockedBy: [], pull: false, user: nobody, via: "practice" };
      apply(repo, issue, body!);
      repo.issues.push(issue);
      return json(shown(repo, issue), 201);
    }
    const [, number, what] = /^\/issues\/(\d+)(\/dependencies\/blocked_by|\/labels(?:\/[^/]+)?|\/assignees)?$/.exec(rest) ?? [];
    const issue = repo.issues.find((one) => one.number === Number(number));
    if (!issue) return json({ message: "Not Found" }, 404);
    if (what === "/labels" && method === "POST") {
      issue.labels = [...new Set([...issue.labels, ...(body!.labels as string[])])];
      return json(issue.labels.map((label) => ({ name: label })));
    }
    if (what?.startsWith("/labels/") && method === "DELETE") {
      const label = decodeURIComponent(what.slice("/labels/".length));
      if (!issue.labels.includes(label)) return json({ message: "Label does not exist" }, 404);
      issue.labels = issue.labels.filter((one) => one !== label);
      return json(issue.labels.map((name) => ({ name })));
    }
    if (what === "/assignees" && method === "POST") {
      apply(repo, issue, { assignees: [...issue.assignees.map(({ login }) => login), ...(body!.assignees as string[])] });
      return json(shown(repo, issue), 201);
    }
    if (what === "/dependencies/blocked_by") {
      if (method === "GET") return some(issue.blockedBy.map((id) => ({ id })));
      const by = allIssues().find(({ id }) => id === body!.issue_id);
      if (!by) return json({ message: "Not Found" }, 404);
      issue.blockedBy.push(by.id);
      return json(shown(repo, issue), 201);
    }
    if (method === "PATCH") apply(repo, issue, body!);
    return json(shown(repo, issue));
  }

  const fetcher = (async (url: string | URL | Request, init: RequestInit = {}) => {
    const { pathname, search } = new URL(String(url));
    const call = { method: init.method ?? "GET", path: `${pathname}${search}`, body: init.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null, token: new Headers(init.headers).get("authorization")?.replace("Bearer ", "") ?? "" };
    calls.push(call);
    const first = call.method === "GET" || pathname.startsWith("/app/") || pathname.startsWith("/installation/") ? undefined : state.before?.(call);
    if (first?.answer) return first.answer;
    const result = answer(call.method, call.path, call.body, call.token);
    if (first?.lose) throw new TypeError("The connection was lost.");
    return result;
  }) as typeof fetch;
  return { fetcher, calls, state, repos, /** Tokens that weren't given back. */ open: tokens, /** The changes to the repo, without what's about tokens. */ changes: () => calls.filter(({ method, path }) => method !== "GET" && path.startsWith("/repos/")) };
}
