// Runs the real script against a stand-in for GitHub, the router and Slack.

import { execFile } from "node:child_process";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SAMPLE_EVENTS, SAMPLE_ISSUES, SAMPLE_PULL_REQUESTS } from "./sample.mjs";

const script = fileURLToPath(new URL("../tpm-brief.mjs", import.meta.url));
let server, base, posts, asked, words, refuse, pullsWork;

beforeEach(async () => {
  [posts, asked, refuse, pullsWork] = [[], 0, false, true];
  words = { summary: "The plan is on pace.", question: "What could slow you down?" };
  server = createServer(async (request, response) => {
    let body = "";
    for await (const chunk of request) body += chunk;
    const send = (value) => response.end(JSON.stringify(value));
    if (request.url.startsWith("/repos/owner/repo/issues/events")) return send(SAMPLE_EVENTS);
    if (request.url.startsWith("/repos/owner/repo/issues")) return send(SAMPLE_ISSUES);
    if (request.url === "/graphql") {
      if (!pullsWork) return send({ errors: [{ message: "Resource not accessible" }] });
      // Two pages, one pull request each.
      const second = JSON.parse(body).variables.after === "1";
      return send({ data: { repository: { pullRequests: { pageInfo: { hasNextPage: !second, endCursor: "1" }, nodes: [SAMPLE_PULL_REQUESTS[second ? 1 : 0]] } } } });
    }
    if (request.url === "/v1/chat/completions") {
      asked += 1;
      return send({ choices: [{ message: { content: JSON.stringify(words) } }] });
    }
    posts.push(JSON.parse(body));
    response.statusCode = refuse ? 403 : 200;
    return response.end("ok");
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  base = `http://127.0.0.1:${server.address().port}`;
});
afterEach(() => new Promise((done) => server.close(done)));

// Posting only works for today, so these runs start on a class day.
const onClassDay = `const Real = Date; globalThis.Date = class extends Real { constructor(...given) { super(...(given.length ? given : ["2027-03-09T14:17:00Z"])); } };`;
const run = (args, env = {}, clock = "") =>
  new Promise((done) => {
    execFile(process.execPath, ["--import", `data:text/javascript,${encodeURIComponent(clock)}`, script, ...args], { env: { PATH: process.env.PATH, ...env } }, (error, stdout, stderr) => done({ code: error?.code ?? 0, stdout, stderr }));
  });
const github = () => ({ GITHUB_TOKEN: "made-up", GITHUB_REPOSITORY: "owner/repo", GITHUB_API_URL: base, GITHUB_GRAPHQL_URL: `${base}/graphql` });
const router = () => ({ CLASSROOM_ROUTER_URL: `${base}/v1`, CLASSROOM_ROUTER_KEY: "made-up-key", CLASSROOM_ROUTER_MODEL: "haiku" });

describe("tpm-brief.mjs", () => {
  it("prints all five briefs in plain words with nothing set up", async () => {
    const { code, stdout } = await run(["--sample", "--today", "2027-03-09"]);
    expect(code).toBe(0);
    expect(stdout.match(/Ask at standup/g).length).toBe(5);
    expect(stdout).toContain("Haiku isn't set up");
    expect(stdout).toContain("Nothing was posted.");
  });

  it("reads GitHub, uses Haiku's words, and still posts nothing by default", async () => {
    const { code, stdout } = await run(["--today", "2027-03-09"], { ...github(), ...router(), TPM_BRIEF_SLACK_WEBHOOK: `${base}/slack` });
    expect(code).toBe(0);
    expect(asked).toBe(5);
    expect(stdout.match(/The plan is on pace\./g).length).toBe(5);
    expect(posts).toEqual([]);
  });

  it("shows open pull requests, and goes out without them when GitHub won't say", async () => {
    const withThem = await run(["--today", "2027-03-09"], github());
    expect(withThem.stdout).toContain("2 open CodeRabbit comments (1 major or critical), 1 open review comment from people, new commits since its last review");
    expect(withThem.stdout).toContain("#132 Search people by campus>: no review yet");
    pullsWork = false;
    const without = await run(["--today", "2027-03-09"], github());
    expect(without.code).toBe(0);
    expect(without.stderr).toContain("No pull requests in these briefs.");
    expect(without.stdout).toContain("Can you show #112 working in the app on Friday?");
  });

  it("falls back to plain words when Haiku makes up a number", async () => {
    words = { summary: "You have 88 features left.", question: "Ready?" };
    const { stdout } = await run(["--today", "2027-03-09"], { ...github(), ...router() });
    expect(stdout.includes("88 features")).toBe(false);
    expect(stdout).toContain("What's left to answer or fix on #131?");
    expect(stdout.includes("made-up-key")).toBe(false);
  });

  it("posts each team once with --post, in its thread when it has one", async () => {
    const env = { ...github(), TPM_BRIEF_SLACK_WEBHOOK: `${base}/slack`, TPM_BRIEF_THREADS: '{"events":"1801234567.123456"}' };
    const { code, stdout } = await run(["--post"], env, onClassDay);
    expect(code).toBe(0);
    expect(posts.length).toBe(5);
    expect(posts.filter((post) => post.thread_ts).map((post) => post.text.split(":")[0])).toEqual(["*Events and Notifications"]);
    expect(stdout.includes("/slack")).toBe(false);
  });

  it("tries every team and then fails when Slack says no", async () => {
    refuse = true;
    const { code, stderr } = await run(["--post"], { ...github(), TPM_BRIEF_SLACK_WEBHOOK: `${base}/slack` }, onClassDay);
    expect(code).toBe(1);
    expect(stderr.match(/Slack answered 403/g).length).toBe(5);
  });

  it("won't post without a webhook", async () => {
    const { code, stderr } = await run(["--post"], github(), onClassDay);
    expect(code).toBe(2);
    expect(stderr).toContain("TPM_BRIEF_SLACK_WEBHOOK");
  });

  it("only posts a brief on its own day, never a sample or an old one", async () => {
    const env = { ...github(), TPM_BRIEF_SLACK_WEBHOOK: `${base}/slack` };
    expect((await run(["--sample", "--today", "2027-03-09", "--post"], env)).code).toBe(2);
    expect((await run(["--today", "2001-01-02", "--post"], env)).code).toBe(2);
    expect(posts).toEqual([]);
  });

  it("does nothing on a day without briefs, and stops on a bad date", async () => {
    const quiet = await run(["--today", "2027-04-20"]);
    expect([quiet.code, quiet.stdout.trim()]).toEqual([0, "No team gets a brief on 2027-04-20."]);
    expect((await run(["--today", "tomorrow"])).code).toBe(2);
  });
});
