import { describe, expect, it } from "vitest";
import { githubReader } from "./github.mjs";

const reader = (answer) => {
  const asked = [];
  const github = githubReader({ repo: "owner/repo", token: "made-up" }, async (url) => {
    asked.push(url);
    const { status = 200, body } = answer(new URL(url));
    return new Response(JSON.stringify(body), { status });
  });
  return { github, asked };
};
const events = (count, at) => Array.from({ length: count }, () => ({ event: "milestoned", created_at: at }));

describe("githubReader", () => {
  it("reads every page of planned features", async () => {
    const { github, asked } = reader((url) => ({ body: url.searchParams.get("page") === "1" ? Array(100).fill({}) : [{}] }));
    expect((await github.featureIssues()).length).toBe(101);
    expect(asked[0]).toContain("labels=type%3A%20feature");
    expect(asked[0]).toContain("state=all");
  });
  it("stops reading events once they're too old", async () => {
    const { github, asked } = reader((url) => ({ body: url.searchParams.get("page") === "1" ? events(100, "2027-03-08T00:00:00Z") : events(100, "2027-03-01T00:00:00Z") }));
    expect((await github.eventsSince("2027-03-05T14:17:00Z")).length).toBe(100);
    expect(asked.length).toBe(2);
  });
  it("says what failed, without the token", async () => {
    const { github } = reader(() => ({ status: 403, body: {} }));
    const error = await github.featureIssues().catch((caught) => caught);
    expect(error.message).toBe("GitHub answered 403 for /issues");
  });
});
