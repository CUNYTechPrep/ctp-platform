import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { githubClient } from "./github.mjs";

const reply = (body, { status = 200, link } = {}) => new Response(JSON.stringify(body), { status, headers: link ? { link } : {} });
const client = (answer) => githubClient({ repo: "org/repo", token: "made-up", fetcher: async (url, options) => answer(new URL(url), options) });

describe("who pushed to a branch", () => {
  const push = (login, after, activity_type = "push") => ({ actor: { login }, after, activity_type });
  it("reads back to when the branch was made, and no further", async () => {
    const pages = { null: [push("maya", "3"), push("ryan", "2")], two: [push("ryan", "1", "branch_creation"), push("sam", "0")] };
    const github = client((url) => reply(pages[url.searchParams.get("after")], url.searchParams.has("after") ? {} : { link: `<${url}&after=two>; rel="next"` }));
    expect(await github.pushes("feature/events")).toEqual([{ actor: "maya", after: "3" }, { actor: "ryan", after: "2" }, { actor: "ryan", after: "1" }]);
  });
  it("is unknown when the list ends early, or GitHub says no", async () => {
    expect(await client(() => reply([push("ryan", "1")])).pushes("x")).toBe(null);
    expect(await client(() => reply({}, { status: 403 })).pushes("x")).toBe(null);
  });
  it("never sends the token anywhere else", async () => {
    const seen = [];
    const github = client((url) => {
      seen.push(url.host);
      return reply([push("ryan", "1")], { link: `<https://example.com/next>; rel="next"` });
    });
    expect(await github.pushes("x")).toBe(null);
    expect(seen).toEqual(["api.github.com"]);
  });
});

it("reads every page of reviews", async () => {
  const github = client((url) => reply(url.searchParams.get("page") === "1" ? Array.from({ length: 100 }, () => ({ user: { login: "sam" }, state: "COMMENTED", commit_id: "1", submitted_at: "2027-02-01T12:00:00Z" })) : [{ user: null, state: "APPROVED", commit_id: "2", submitted_at: "2027-02-01T13:00:00Z" }]));
  const reviews = await github.reviews(1);
  expect(reviews.length).toBe(101);
  expect(reviews.at(-1)).toEqual({ user: "", state: "APPROVED", sha: "2", at: "2027-02-01T13:00:00Z" });
});
it("finds the last time a PR got another branch to go into", async () => {
  const event = (name, login, created_at) => ({ event: name, actor: login && { login }, created_at });
  const moved = (...events) => client(() => reply(events)).moved(1);
  expect(await moved(event("labeled", "sam", "2027-02-01T12:00:00Z"))).toBe(null);
  expect(await moved(event("base_ref_changed", "maya", "2027-02-01T12:00:00Z"), event("closed", "sam", "2027-02-01T13:00:00Z"))).toEqual({ actor: "maya", at: "2027-02-01T12:00:00Z" });
  expect(await moved(event("base_ref_changed", "ryan", "2027-02-01T12:00:00Z"), event("automatic_base_change_succeeded", null, "2027-02-01T13:00:00Z"))).toEqual({ actor: "", at: "2027-02-01T13:00:00Z" });
});
it("puts a label on a pull request and takes it off", async () => {
  const seen = [];
  const github = client((url, { method, body }) => {
    seen.push([method, url.pathname, body]);
    return reply([]);
  });
  await github.addLabel(3, "shared code");
  await github.removeLabel(3, "shared code");
  expect(seen).toEqual([["POST", "/repos/org/repo/issues/3/labels", '{"labels":["shared code"]}'], ["DELETE", "/repos/org/repo/issues/3/labels/shared%20code", undefined]]);
});
it("fails when GitHub does, and doesn't go on with half an answer", async () => {
  await expect(client(() => reply({}, { status: 500 })).reviews(1)).rejects.toThrow("GitHub answered 500");
});

describe("the workflows", () => {
  const read = (name) => readFileSync(`.github/workflows/${name}.yml`, "utf8");
  it("start the check with nothing a PR could use", () => {
    const start = read("protected-code-start");
    expect(start).toContain("permissions: {}");
    expect(start).not.toMatch(/uses:|secrets\.|github\.token/);
    expect(read("protected-code")).toContain(`workflows: [${/^name: (".*")$/m.exec(start)[1]}]`);
  });
  it("never check out or run a PR's code, and only use actions by their commit", () => {
    const check = read("protected-code");
    expect([...check.matchAll(/uses: actions\/checkout@.*\n\s+with:\n\s+ref: (\S+)/g)].map(([, ref]) => ref)).toEqual(["main", "main"]);
    expect(check.match(/^\s+(- )?uses: .*$/gm).filter((line) => !/@[0-9a-f]{40} # v/.test(line))).toEqual([]);
    expect(check).not.toMatch(/pull_request_target|run: .*\$\{\{/);
  });
});
