// The only file that reads the GitHub app's key, and the only one that changes something on GitHub (docs/github-app.md). It opens one public repo for
// one press of Publish, with a token for the issues of that repo and nothing else, and gives the token back at the end. Neither the key, the token nor what
// GitHub answers goes into a log, an error, the audit log or the database. Server only.

import { z } from "zod";

import { onThisComputer } from "../auth/local-sign-in";
import { readRuntimeEnv, stringVar, type RuntimeEnv } from "../env";
import { appToken } from "../homework/repo/github";
import { issueEvent, type GitHubEvent } from "./events";

const GITHUB = "https://api.github.com";
const TIMEOUT_MS = 10_000;
/** GitHub asks for a break this long when it doesn't say how long. */
const BREAK_MS = 60_000;
const MAX_PAGES = 10;

/** Who the practice GitHub's own app is. On GitHub that's a number. */
const PRACTICE_APP = "practice";
type Settings = { base: string; /** Null with the practice GitHub, which takes any word. */ app: { appId: string; privateKey: string } | null };

/** Null when Publish is off. `GITHUB_APP_URL` is the practice GitHub (pnpm github:practice). It's only for this computer, and never together with a key. */
function settingsOf(env: RuntimeEnv): Settings | null {
  const [appId, key, url] = [stringVar(env, "GITHUB_APP_ID"), stringVar(env, "GITHUB_APP_PRIVATE_KEY"), stringVar(env, "GITHUB_APP_URL")];
  if (url) {
    const local = onThisComputer(env) && URL.canParse(url) && ["localhost", "127.0.0.1"].includes(new URL(url).hostname);
    return local && !appId && !key ? { base: url.replace(/\/$/, ""), app: null } : null;
  }
  // A key with its lines in one, as in .dev.vars.
  return appId && key ? { base: GITHUB, app: { appId, privateKey: key.replaceAll("\\n", "\n") } } : null;
}

/** The ID of our own app, so whoever reads what GitHub says can tell its issues from another one's (events.ts). Null when nobody set it, and then none is ours. */
export const ownApp = (env: RuntimeEnv): string | null => stringVar(env, "GITHUB_APP_ID") ?? (settingsOf(env) ? PRACTICE_APP : null);

/** Nothing was changed: GitHub said no, or didn't answer when we only asked. */
export class NotDone extends Error {
  constructor(readonly status?: number) {
    super("GitHub didn't do it.");
  }
}
/** We sent a change and don't know what became of it. */
export class Unclear extends Error {
  constructor() {
    super("GitHub didn't say whether it did it.");
  }
}
/** GitHub asks for a break. Nothing was changed. */
export class SlowDown extends Error {
  constructor(/** How long, in milliseconds. */ readonly ms: number) {
    super("GitHub asked for a break.");
  }
}

const id = z.union([z.number(), z.string()]).transform(String);
const repoAnswer = z.object({ id, full_name: z.string().transform((name) => name.toLowerCase()), private: z.boolean(), visibility: z.string().optional(), archived: z.boolean().optional(), has_issues: z.boolean().optional() });
const issueAnswer = z.object({
  id: z.number().int().positive(),
  number: z.number().int().positive(),
  title: z.string(),
  body: z.string().nullish().transform((text) => text ?? ""),
  state: z.string(),
  state_reason: z.string().nullish(),
  labels: z.array(z.union([z.string(), z.object({ name: z.string() }).transform(({ name }) => name)])),
  milestone: z.object({ number: z.number() }).nullish().transform((one) => one?.number ?? null),
  assignees: z.array(z.object({ id, login: z.string() })).nullish().transform((all) => all ?? []),
  pull_request: z.unknown().optional(),
});
const accessAnswer = z.object({ token: z.string().min(1), permissions: z.record(z.string(), z.string()), repositories: z.array(z.object({ id })) });
const named = z.array(z.object({ name: z.string() }));
const milestones = z.array(z.object({ number: z.number(), title: z.string(), state: z.string() }));

export type IssueNow = Omit<z.infer<typeof issueAnswer>, "pull_request"> & { pull: boolean };
export type IssueWrite = { title?: string; body?: string; labels?: string[]; milestone?: number | null; assignees?: string[]; state?: "closed"; state_reason?: "not_planned" };
export type Saved = { issue: IssueNow; /** The same answer the way an event would say it. */ event: GitHubEvent | null };
/** A repo by GitHub's own number for it, and the name we know. */
export type RepoRef = { id: string; name: string; installationId: string };
export type OpenRepo = ReturnType<typeof repoWith>;
/** `write` is false while the list is made. */
export type Publisher = { open: (repo: RepoRef, write: boolean) => Promise<OpenRepo> };

const NAME = /^[\w.-]+\/[\w.-]+$/;
/** On GitHub, ids are numbers. The practice GitHub has words. */
const asId = (value: string) => (/^\d+$/.test(value) ? Number(value) : value);

type Asked = { method?: "GET" | "POST" | "PATCH" | "DELETE"; body?: object };
function speaker({ base }: Settings, token: string, fetcher: typeof fetch) {
  async function ask(path: string, { method = "GET", body }: Asked = {}): Promise<Response> {
    const changes = method !== "GET";
    let response: Response;
    try {
      // A repo that moved isn't the one that we mean, so nothing follows it.
      response = await fetcher(`${base}${path}`, { method, redirect: "manual", signal: AbortSignal.timeout(TIMEOUT_MS), body: body && JSON.stringify(body), headers: { accept: "application/vnd.github+json", authorization: `Bearer ${token}`, "user-agent": "ctp-platform", "x-github-api-version": "2022-11-28", ...(body && { "content-type": "application/json" }) } });
    } catch {
      throw changes ? new Unclear() : new NotDone();
    }
    if (response.ok) return response;
    const [after, left, reset] = ["retry-after", "x-ratelimit-remaining", "x-ratelimit-reset"].map((name) => response.headers.get(name));
    const said = response.status === 403 || response.status === 429 ? await response.text().catch(() => "") : "";
    if (response.status === 429 || (response.status === 403 && (after || left === "0" || /rate limit/i.test(said)))) {
      const ms = after && Number(after) > 0 ? Number(after) * 1000 : left === "0" && Number(reset) > 0 ? Number(reset) * 1000 - Date.now() : 0;
      throw new SlowDown(Math.min(Math.max(ms, BREAK_MS), 60 * BREAK_MS));
    }
    throw changes && response.status >= 500 ? new Unclear() : new NotDone(response.status);
  }
  /** An answer that we can't read, after a change, says nothing about the change. */
  async function read<T>(schema: z.ZodType<T>, path: string, asked: Asked = {}): Promise<T> {
    const response = await ask(path, asked);
    const parsed = schema.safeParse(await response.json().catch(() => null));
    if (!parsed.success) throw asked.method && asked.method !== "GET" ? new Unclear() : new NotDone();
    return parsed.data;
  }
  return { ask, read };
}

function repoWith(settings: Settings, token: string, repo: RepoRef, fetcher: typeof fetch) {
  const { ask, read } = speaker(settings, token, fetcher);
  const at = `/repos/${repo.name}`;
  const eventOf = (raw: unknown) => issueEvent(repo, raw, settings.app?.appId ?? PRACTICE_APP);
  const toNow = ({ pull_request: pull, ...issue }: z.infer<typeof issueAnswer>): IssueNow => ({ ...issue, pull: pull !== undefined && pull !== null });
  async function all<T>(schema: z.ZodType<T[]>, path: string): Promise<T[]> {
    const found: T[] = [];
    for (let page = 1; page <= MAX_PAGES; page++) {
      const some = await read(schema, `${path}${path.includes("?") ? "&" : "?"}per_page=100&page=${page}`);
      found.push(...some);
      if (some.length < 100) return found;
    }
    // What isn't on a part of a list could still be there, so a part is no answer.
    throw new NotDone();
  }
  async function save(path: string, method: "POST" | "PATCH", body: IssueWrite): Promise<Saved> {
    const raw = await read(z.unknown(), path, { method, body });
    const parsed = issueAnswer.safeParse(raw);
    if (!parsed.success) throw new Unclear();
    return { issue: toNow(parsed.data), event: eventOf(raw) };
  }
  const isPublic = (found: z.infer<typeof repoAnswer>, expected: { id: string; name: string }) => found.id === expected.id && found.full_name === expected.name && !found.private && (found.visibility ?? "public") === "public";
  return {
    /** Asks GitHub each time: it's still the same repo, under the same name, and everyone can read it. */
    async check(): Promise<"fine" | "private" | "moved" | "closed"> {
      const found = await read(repoAnswer, at).catch((error: unknown) => { if (error instanceof NotDone && error.status !== undefined && error.status < 500) return null; throw error; });
      if (!found || found.id !== repo.id || found.full_name !== repo.name) return "moved";
      if (!isPublic(found, repo)) return "private";
      return found.archived || found.has_issues === false ? "closed" : "fine";
    },
    issue: async (number: number): Promise<IssueNow> => toNow(await read(issueAnswer, `${at}/issues/${number}`)),
    /** The same as a change answers, for when that answer got lost. */
    lookAgain: async (number: number): Promise<Saved | null> => {
      const raw = await read(z.unknown(), `${at}/issues/${number}`);
      const parsed = issueAnswer.safeParse(raw);
      return parsed.success ? { issue: toNow(parsed.data), event: eventOf(raw) } : null;
    },
    /** One of another team's repo, for "Blocked by". Null when that repo isn't public, or isn't the one we know. */
    async issueIn(other: { id: string; name: string }, number: number): Promise<IssueNow | null> {
      if (!NAME.test(other.name) || !isPublic(await read(repoAnswer, `/repos/${other.name}`), other)) return null;
      return toNow(await read(issueAnswer, `/repos/${other.name}/issues/${number}`));
    },
    labels: async () => (await all(named, `${at}/labels`)).map(({ name }) => name),
    milestones: () => all(milestones, `${at}/milestones?state=all`),
    /** The name of an account now, from GitHub's number for it. */
    async login(accountId: string): Promise<string | null> {
      const found = await read(z.object({ id, login: z.string().min(1) }), `/user/${encodeURIComponent(accountId)}`).catch((error: unknown) => { if (error instanceof NotDone) return null; throw error; });
      return found?.id === accountId ? found.login : null;
    },
    makeLabel: async (label: { name: string; color: string; description: string }) => void (await ask(`${at}/labels`, { method: "POST", body: label })),
    makeMilestone: async (title: string) => (await read(z.object({ number: z.number() }), `${at}/milestones`, { method: "POST", body: { title } })).number,
    makeIssue: (issue: IssueWrite) => save(`${at}/issues`, "POST", issue),
    changeIssue: (number: number, change: IssueWrite) => save(`${at}/issues/${number}`, "PATCH", change),
    /** Adds one label, next to the ones that are there. It answers with all of them. */
    addLabel: async (number: number, label: string) => (await read(named, `${at}/issues/${number}/labels`, { method: "POST", body: { labels: [label] } })).map(({ name }) => name),
    /** Takes one label off, and leaves the others. It answers with the ones that are left. */
    dropLabel: async (number: number, label: string) => (await read(named, `${at}/issues/${number}/labels/${encodeURIComponent(label)}`, { method: "DELETE" })).map(({ name }) => name),
    /** Adds one person, next to whoever is there. */
    assign: (number: number, login: string) => save(`${at}/issues/${number}/assignees`, "POST", { assignees: [login] }),
    /** What it is now, also the way an event would say it. */
    async look(number: number): Promise<Saved> {
      const raw = await read(z.unknown(), `${at}/issues/${number}`);
      const parsed = issueAnswer.safeParse(raw);
      if (!parsed.success) throw new NotDone();
      return { issue: toNow(parsed.data), event: eventOf(raw) };
    },
    blockers: async (number: number) => (await all(z.array(z.object({ id: z.number() })), `${at}/issues/${number}/dependencies/blocked_by`)).map((one) => one.id),
    block: async (number: number, byId: number) => void (await ask(`${at}/issues/${number}/dependencies/blocked_by`, { method: "POST", body: { issue_id: byId } })),
    /** The issue with this mark in its text, among the newest ones. With more of them, the oldest. GitHub's list has pull requests too, and none of them is it. */
    async withMark(mark: string): Promise<Saved | null> {
      const raw = await read(z.array(z.unknown()), `${at}/issues?state=all&sort=created&direction=desc&per_page=100`);
      for (const one of raw.reverse()) {
        const parsed = issueAnswer.safeParse(one);
        const issue = parsed.success ? toNow(parsed.data) : null;
        if (issue && !issue.pull && issue.body.includes(mark)) return { issue, event: eventOf(one) };
      }
      return null;
    },
    /** Gives the token back. It ends by itself within the hour when that doesn't work. */
    done: async () => void (await ask("/installation/token", { method: "DELETE" }).catch(() => {})),
  };
}

/** Null while Publish is off: no key, as on every site but production until someone sets one. */
export async function getPublisher(env?: RuntimeEnv, fetcher: typeof fetch = fetch): Promise<Publisher | null> {
  const settings = settingsOf(env ?? (await readRuntimeEnv()));
  if (!settings) return null;
  return {
    async open(repo, write) {
      if (!NAME.test(repo.name)) throw new NotDone();
      let app = PRACTICE_APP;
      try {
        if (settings.app) app = appToken(settings.app, new Date());
      } catch {
        // The key can't be read. Its error could have a part of it.
        throw new NotDone();
      }
      const issues = write ? "write" : "read";
      const { read } = speaker(settings, app, fetcher);
      const { token, permissions, repositories } = await read(accessAnswer, `/app/installations/${encodeURIComponent(repo.installationId)}/access_tokens`, { method: "POST", body: { repository_ids: [asId(repo.id)], permissions: { issues } } });
      const opened = repoWith(settings, token, repo, fetcher);
      const { issues: may, metadata = "read", ...rest } = permissions;
      if (may !== issues || metadata !== "read" || Object.keys(rest).length > 0 || repositories.length !== 1 || repositories[0]!.id !== repo.id) {
        await opened.done();
        throw new NotDone();
      }
      return opened;
    },
  };
}
