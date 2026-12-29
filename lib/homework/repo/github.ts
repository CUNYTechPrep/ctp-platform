// Reads a semester's homework repo from GitHub, with an app that can only read (docs/homework-repo.md). The app is
// installed on the homework repos and nowhere else, and it isn't the one teams install (docs/github-app.md).
// Nothing is written on GitHub, and nothing here ends up in a log except a status.

import { createPrivateKey, sign } from "node:crypto";
import { z } from "zod";

import { readRuntimeEnv, stringVar, type RuntimeEnv } from "../../env";
import { readSemesterFile, SEMESTER_FILE } from "../repo-files";
import { readTarball, TooBig } from "./tar";

const GITHUB = "https://api.github.com";
/** The organization the homework repos are in. An installation anywhere else is never read. */
const OWNER = "CUNYTechPrep";
/** The job in docs/homework-repo.md. It runs the solutions, which the platform never does. */
export const CHECK_NAME = "Check homework";
const TIMEOUT_MS = 20_000;
const MAX_REPOS = 100;
/** Unpacked. Everything of a semester, with room for what isn't imported. */
const MAX_REPO = 40 * 1024 * 1024;

export type RepoSettings = { appId: string; privateKey: string; base: string };

/** Null when it's off. `HOMEWORK_GITHUB_URL` is for the practice repo and only works on this computer. */
export function repoSettings(env: RuntimeEnv): RepoSettings | null {
  const [appId, key, url] = [stringVar(env, "HOMEWORK_APP_ID"), stringVar(env, "HOMEWORK_APP_PRIVATE_KEY"), stringVar(env, "HOMEWORK_GITHUB_URL")];
  if (!appId || !key) return null;
  // A key with its lines in one, as in .dev.vars.
  const privateKey = key.replaceAll("\\n", "\n");
  if (!url) return { appId, privateKey, base: GITHUB };
  const local = URL.canParse(url) && ["localhost", "127.0.0.1"].includes(new URL(url).hostname);
  return local ? { appId, privateKey, base: url.replace(/\/$/, "") } : null;
}
export const readRepoSettings = async () => repoSettings(await readRuntimeEnv());

const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
/** What the app says who it is with. Good for a few minutes. */
export function appToken({ appId, privateKey }: Pick<RepoSettings, "appId" | "privateKey">, now: Date): string {
  const seconds = Math.floor(now.getTime() / 1000);
  // A minute back, because our clock and GitHub's differ a little.
  const said = `${part({ alg: "RS256", typ: "JWT" })}.${part({ iat: seconds - 60, exp: seconds + 300, iss: appId })}`;
  return `${said}.${sign("RSA-SHA256", Buffer.from(said), createPrivateKey(privateKey)).toString("base64url")}`;
}

const NO_ANSWER = "GitHub didn't answer, or not the way we expect. Try again in a moment.";
/** What went wrong, for the instructor. */
export class RepoProblem extends Error {}
/** GitHub's side of it, which is worth a line in the log. The others are for the instructor to fix. */
export class NoAnswer extends RepoProblem {
  constructor(readonly status?: number) {
    super(NO_ANSWER);
  }
}

const installations = z.array(z.object({ id: z.number(), account: z.object({ login: z.string() }).nullable() }));
const access = z.object({ token: z.string().min(1) });
const repositories = z.object({ repositories: z.array(z.object({ full_name: z.string().regex(/^[\w.-]+\/[\w.-]+$/), default_branch: z.string() })) });
const commit = z.object({ sha: z.string().regex(/^[0-9a-f]{40}$/) });
const checks = z.object({ check_runs: z.array(z.object({ name: z.string(), status: z.string(), conclusion: z.string().nullable(), app: z.object({ slug: z.string() }).nullable() })) });

export type HomeworkRepo = { /** The commit it's from. */ sha: string; files: Map<string, Uint8Array> };

/** The newest commit of the repo whose homework.json names this semester, once its own check has passed. Throws a RepoProblem. */
export async function readHomeworkRepo(settings: RepoSettings, semester: string, { now = new Date(), fetcher = fetch }: { now?: Date; fetcher?: typeof fetch } = {}): Promise<HomeworkRepo> {
  async function ask(path: string, token: string, { method = "GET", accept = "application/vnd.github+json", body }: { method?: string; accept?: string; body?: object } = {}): Promise<Response> {
    const headers = { accept, authorization: `Bearer ${token}`, "user-agent": "ctp-platform", "x-github-api-version": "2022-11-28", ...(body ? { "content-type": "application/json" } : {}) };
    try {
      return await fetcher(`${settings.base}${path}`, { method, headers, body: body && JSON.stringify(body), signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch {
      throw new NoAnswer();
    }
  }
  async function read<T>(schema: z.ZodType<T>, response: Response): Promise<T> {
    if (!response.ok) throw new NoAnswer(response.status);
    const parsed = schema.safeParse(await response.json().catch(() => null));
    if (!parsed.success) throw new NoAnswer(response.status);
    return parsed.data;
  }

  let app: string;
  try {
    app = appToken(settings, now);
  } catch {
    throw new RepoProblem("The homework app's private key can't be read. Whoever set it up has to set it again.");
  }
  const ours = (await read(installations, await ask("/app/installations?per_page=100", app))).find(({ account }) => account?.login === OWNER);
  if (!ours) throw new RepoProblem("The homework app isn't installed on any repo yet.");
  // Less than the app may do, whatever it's given later.
  const { token } = await read(access, await ask(`/app/installations/${ours.id}/access_tokens`, app, { method: "POST", body: { permissions: { contents: "read", checks: "read" } } }));
  const all = (await read(repositories, await ask(`/installation/repositories?per_page=${MAX_REPOS}`, token))).repositories;

  const named = await Promise.all(
    all.map(async (repo) => {
      const file = await ask(`/repos/${repo.full_name}/contents/${SEMESTER_FILE}`, token, { accept: "application/vnd.github.raw+json" });
      if (file.status === 404) return null;
      if (!file.ok) throw new NoAnswer(file.status);
      return readSemesterFile(await file.text()) === semester ? repo : null;
    }),
  );
  const [repo, ...others] = named.filter((one) => one !== null);
  if (!repo) throw new RepoProblem(`No homework repo says it's for ${semester}. Its ${SEMESTER_FILE} names the semester, and the homework app has to be installed on it.`);
  if (others.length > 0) throw new RepoProblem(`More than one homework repo says it's for ${semester}. Only one can.`);

  const { sha } = await read(commit, await ask(`/repos/${repo.full_name}/commits/${encodeURIComponent(repo.default_branch)}`, token));
  const runs = (await read(checks, await ask(`/repos/${repo.full_name}/commits/${sha}/check-runs?check_name=${encodeURIComponent(CHECK_NAME)}&filter=latest`, token))).check_runs.filter(({ name, app: by }) => name === CHECK_NAME && by?.slug === "github-actions");
  if (runs.length === 0) throw new RepoProblem(`The newest commit has no “${CHECK_NAME}” result yet. Wait a minute, and see that the repo has that check.`);
  if (runs.some(({ status }) => status !== "completed")) throw new RepoProblem(`“${CHECK_NAME}” is still running on the newest commit. Try again in a minute.`);
  if (runs.some(({ conclusion }) => conclusion !== "success")) throw new RepoProblem(`“${CHECK_NAME}” didn't pass on the newest commit. Its page on GitHub says what's wrong.`);

  const tarball = await ask(`/repos/${repo.full_name}/tarball/${sha}`, token);
  if (!tarball.ok || !tarball.body) throw new NoAnswer(tarball.status);
  try {
    return { sha, files: await readTarball(tarball.body, MAX_REPO) };
  } catch (error) {
    throw error instanceof TooBig ? new RepoProblem("The homework repo is too big to read. Take out what isn't homework.") : new NoAnswer(tarball.status);
  }
}
