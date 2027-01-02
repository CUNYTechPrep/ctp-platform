import { execFileSync } from "node:child_process";
import { generateKeyPairSync } from "node:crypto";
import { describe, expect, it, vi } from "vitest";

import { practiceGitHub } from "../../scripts/github/practice-github";
import { getPublisher, NotDone, ownApp, SlowDown, Unclear } from "./write";

const KEY = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs1", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } }).privateKey;
const APP = { GITHUB_APP_ID: "12", GITHUB_APP_PRIVATE_KEY: KEY.replaceAll("\n", "\\n") };
const LOCAL = { GITHUB_APP_URL: "http://localhost:8799", BETTER_AUTH_URL: "http://localhost:8787", DATABASE_URL: "postgresql://a:b@localhost:5432/c" };
const repo = { id: "77", name: "example/map", installationId: "5" };
const hub = () => practiceGitHub([{ id: "77", name: "example/map", private: false, labels: [], milestones: [], issues: [], members: null }, { id: "78", name: "example/private", private: true, labels: [], milestones: [], issues: [], members: null }]);
const answers = (answer: () => Response | Promise<Response>) => vi.fn(async (url: string) => (String(url).endsWith("/access_tokens") ? Response.json({ token: "word", permissions: { issues: "write", metadata: "read" }, repositories: [{ id: 77 }] }, { status: 201 }) : answer()));

describe("the GitHub app's key", () => {
  it("is read by one file", () => {
    const files = execFileSync("git", ["grep", "-lE", "GITHUB_APP_(PRIVATE_KEY|ID|URL)", "--", "app", "components", "lib", "worker", "prisma"], { encoding: "utf8" }).trim().split("\n");
    expect(files.filter((file) => !file.includes(".test."))).toEqual(["lib/github/write.ts"]);
  });
  it("turns Publish on, and the practice GitHub does only on this computer and without a key", async () => {
    expect([await getPublisher({}), await getPublisher({ GITHUB_APP_ID: "12" }), await getPublisher({ GITHUB_APP_PRIVATE_KEY: KEY })]).toEqual([null, null, null]);
    expect([await getPublisher({ ...LOCAL, ...APP }), await getPublisher({ ...LOCAL, GITHUB_APP_URL: "https://github.example" }), await getPublisher({ ...LOCAL, BETTER_AUTH_URL: "https://platform.example" }), await getPublisher({ ...APP, GITHUB_APP_URL: "http://localhost:8799" })]).toEqual([null, null, null, null]);
    expect([await getPublisher(LOCAL), await getPublisher(APP)]).not.toContain(null);
  });
  it("isn't in what goes wrong", async () => {
    const error = await (await getPublisher({ GITHUB_APP_ID: "12", GITHUB_APP_PRIVATE_KEY: "very secret words" }, vi.fn()))!.open(repo, true).catch((one: Error) => one);
    expect(error).toBeInstanceOf(NotDone);
    expect(JSON.stringify([error, (error as Error).stack, (error as Error).cause])).not.toContain("secret");
  });
});

describe("which app is ours", () => {
  it("goes by its ID, and is nobody when that isn't set", () => {
    expect([ownApp({}), ownApp({ GITHUB_APP_ID: "12" }), ownApp(APP)]).toEqual([null, "12", APP.GITHUB_APP_ID]);
    // The practice GitHub has its own, and only on this computer.
    expect([ownApp(LOCAL), ownApp({ ...LOCAL, BETTER_AUTH_URL: "https://platform.example" })]).toEqual(["practice", null]);
  });
});

describe("a token", () => {
  it("is for the issues of one repo, and is given back", async () => {
    const { fetcher, calls, open } = hub();
    const opened = await (await getPublisher(APP, fetcher))!.open(repo, true);
    expect(calls[0]).toMatchObject({ path: "/app/installations/5/access_tokens", body: { repository_ids: [77], permissions: { issues: "write" } } });
    expect(calls[0]!.token.split(".")).toHaveLength(3);
    expect(open.size).toBe(1);
    await opened.done();
    expect(open.size).toBe(0);
  });
  it.each([
    ["more than issues", { permissions: { issues: "write", contents: "write" }, repositories: [{ id: 77 }] }],
    ["another repo", { permissions: { issues: "write" }, repositories: [{ id: 78 }] }],
    ["two repos", { permissions: { issues: "write" }, repositories: [{ id: 77 }, { id: 78 }] }],
  ])("isn't used when it's for %s", async (_what, answer) => {
    const fetcher = vi.fn(async () => Response.json({ token: "word", ...answer }));
    await expect((await getPublisher(APP, fetcher))!.open(repo, true)).rejects.toThrow(NotDone);
    // Only to get it, and to give it back.
    expect(fetcher.mock.calls.map((call) => (call as unknown as [string])[0])).toEqual(["https://api.github.com/app/installations/5/access_tokens", "https://api.github.com/installation/token"]);
  });
});

describe("what GitHub answers", () => {
  const open = async (answer: () => Response | Promise<Response>) => { const fetcher = answers(answer); return { fetcher, opened: await (await getPublisher(APP, fetcher as unknown as typeof fetch))!.open(repo, true) }; };
  it("is never followed to another address", async () => {
    const { fetcher, opened } = await open(() => new Response(null, { status: 301, headers: { location: "https://api.github.com/repositories/78" } }));
    await expect(opened.makeIssue({ title: "One" })).rejects.toThrow(NotDone);
    for (const [, init] of fetcher.mock.calls as unknown as [string, RequestInit][]) expect(init.redirect).toBe("manual");
    expect(await opened.check()).toBe("moved");
  });
  it("is unclear after a change when it's lost, broken or unreadable, and only then", async () => {
    for (const lost of [() => Promise.reject(new TypeError("gone")), () => new Response("", { status: 502 }), () => new Response("<html>")]) {
      const { opened } = await open(lost);
      await expect(opened.makeIssue({ title: "One" })).rejects.toThrow(Unclear);
      await expect(opened.issue(1)).rejects.toThrow(NotDone);
    }
  });
  it("gives the oldest issue with the mark, of the newest ones, and never a pull request", async () => {
    const one = (number: number, body: string, more: object = {}) => ({ id: number, number, title: `Issue ${number}`, body, state: "open", labels: [], assignees: [], html_url: `https://github.com/example/map/issues/${number}`, created_at: "2027-03-01T15:00:00Z", updated_at: "2027-03-01T15:00:00Z", user: { id: 1, login: "someone" }, ...more });
    const pull = { pull_request: { url: "https://api.github.com/repos/example/map/pulls/5" } };
    const { opened } = await open(() => Response.json([one(9, "mark-1"), one(8, "other"), one(7, "mark-1"), one(6, "other"), one(5, "mark-1", pull), one(4, "mark-3", pull)]));
    expect((await opened.withMark("mark-1"))?.issue.number).toBe(7);
    expect([await opened.withMark("mark-2"), await opened.withMark("mark-3")]).toEqual([null, null]);
  });
  it("can ask for a break, of at least a minute", async () => {
    for (const [response, ms] of [[() => new Response("", { status: 429 }), 60_000], [() => new Response("", { status: 403, headers: { "retry-after": "300" } }), 300_000], [() => new Response("You have exceeded a secondary rate limit", { status: 403 }), 60_000]] as const) {
      const error = await (await open(response)).opened.makeIssue({ title: "One" }).catch((one: unknown) => one);
      expect(error).toBeInstanceOf(SlowDown);
      expect((error as SlowDown).ms).toBe(ms);
    }
    await expect((await open(() => new Response("{}", { status: 403 }))).opened.makeIssue({ title: "One" })).rejects.toThrow(NotDone);
  });
  it("finds nothing in another private repo", async () => {
    const opened = await (await getPublisher(APP, hub().fetcher))!.open(repo, true);
    await expect(opened.issueIn({ id: "78", name: "example/private" }, 1)).rejects.toThrow(NotDone);
  });
});
