import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { withRunnerHeaders } from "../scripts/runner-assets/plugin";
import { keepAddressPrivate, keepOutOfSearch, ROBOTS_HEADER, ROBOTS_RULE } from "./robots";

/** robots.txt as groups: who each one is for, and its rules in order. */
function groups(text: string) {
  const found: { agents: string[]; rules: string[] }[] = [];
  let naming = false;
  for (const line of text.split("\n").map((each) => each.replace(/#.*/, "").trim()).filter(Boolean)) {
    const [field, value] = line.split(/:\s*/, 2) as [string, string];
    if (field === "User-agent") {
      if (!naming) found.push({ agents: [], rules: [] });
      found.at(-1)!.agents.push(value);
    } else found.at(-1)!.rules.push(`${field} ${value}`);
    naming = field === "User-agent";
  }
  return found;
}

describe("keeping the platform out of search engines", () => {
  it("adds the header and keeps the rest of the answer", async () => {
    const answer = keepOutOfSearch(new Response("hello", { status: 404, headers: { ETag: "x" } }));
    expect([answer.status, answer.headers.get("ETag"), answer.headers.get(ROBOTS_HEADER), await answer.text()]).toEqual([404, "x", ROBOTS_RULE, "hello"]);
  });

  it("works on a redirect and on an answer without a body", () => {
    expect(keepOutOfSearch(Response.redirect("https://example.org/sign-in", 307)).headers.get(ROBOTS_HEADER)).toBe(ROBOTS_RULE);
    expect(keepOutOfSearch(new Response(null, { status: 304 })).headers.get(ROBOTS_HEADER)).toBe(ROBOTS_RULE);
  });

  it("is what the Worker runs, and the build writes it for static files", () => {
    expect(readFileSync("wrangler.jsonc", "utf8")).toContain('"main": "./worker/index.ts"');
    expect(withRunnerHeaders("")).toContain(`/*\n  ${ROBOTS_HEADER}: ${ROBOTS_RULE}`);
  });
});

describe("robots.txt", () => {
  const all = groups(readFileSync("public/robots.txt", "utf8"));
  const rulesFor = (agent: string) => all.find((group) => group.agents.includes(agent))?.rules;

  it("turns crawlers away, by name for AI", () => {
    for (const agent of ["*", "GPTBot", "ClaudeBot", "CCBot", "Google-Extended", "PerplexityBot", "Bytespider"]) expect(rulesFor(agent), agent).toEqual(["Disallow /"]);
  });

  it("lets search engines open a page, or they never see that it isn't to be listed", () => {
    expect(rulesFor("Googlebot")).toEqual(["Allow /"]);
    expect(rulesFor("Bingbot")).toEqual(["Allow /"]);
  });

  it("lets link previews open profiles and their pictures only", () => {
    expect(rulesFor("LinkedInBot")).toEqual(["Allow /people/", "Allow /api/avatars/", "Disallow /"]);
  });

  it("names each crawler once and has no sitemap", () => {
    const agents = all.flatMap((group) => group.agents);
    expect(new Set(agents).size).toBe(agents.length);
    expect(readFileSync("public/robots.txt", "utf8")).not.toMatch(/^sitemap/im);
  });
});

it("tells the next page only the site, and leaves a stricter rule as it is", () => {
  expect(keepAddressPrivate(new Response("hello")).headers.get("Referrer-Policy")).toBe("strict-origin");
  expect(keepAddressPrivate(new Response("hello", { headers: { "Referrer-Policy": "no-referrer" } })).headers.get("Referrer-Policy")).toBe("no-referrer");
});
