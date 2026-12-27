import { describe, expect, it } from "vitest";
import { code, commentFor, inTerminal, MARK, statusFor } from "./words.mjs";

const SHA = "0123456789abcdef0123456789abcdef01234567";
const FINDINGS = [
  { kind: "file", path: "lib/permissions.ts" },
  { kind: "use", path: "app/people/[id]/page.tsx", line: 12, what: "getRouter", from: "lib/ai/classroom-router.ts", text: "getRouter ( )" },
];
const comment = (state, findings = FINDINGS) => commentFor({ state, findings, who: "ryan", repo: "org/repo", sha: SHA });

describe("the comment", () => {
  it("says who has to look, at what, and where", () => {
    const words = comment("waiting");
    expect(words.startsWith(MARK)).toBe(true);
    expect(words).toContain("This needs ryan's review.");
    expect(words).toContain(`[\`app/people/[id]/page.tsx line 12\`](https://github.com/org/repo/blob/${SHA}/app/people/%5Bid%5D/page.tsx#L12) uses \`getRouter\` from \`lib/ai/classroom-router.ts\``);
    expect(words).toContain("Checked at 0123456");
  });
  it("lists nothing once there's nothing left", () => expect(comment("clear", [])).not.toContain("**Protected"));
  it("cuts a long list", () => expect(comment("waiting", Array.from({ length: 40 }, (_, index) => ({ kind: "file", path: `lib/ai/${index}.ts` })))).toContain("- and 15 more"));
  it("keeps what the PR says as code, so it can't link, mention or close anything", () => {
    const text = "x`) @everyone [click](https://example.com) <img src=x>\nCloses #1 `";
    const [line] = comment("waiting", [{ kind: "around", how: "outside", path: "a.ts", line: 1, text }]).split("\n").filter((each) => each.includes("everyone"));
    // Only the marks around the two pieces of code are left.
    expect(line.split("`").length - 1).toBe(4);
    expect(code("a`b\nc")).toBe("`a'b c`");
  });
});

it("tells it in a terminal without marks", () => expect(inTerminal(FINDINGS)).toBe("Protected code it starts to use\n  app/people/[id]/page.tsx:12 uses getRouter from lib/ai/classroom-router.ts\n\nProtected files it changes\n  lib/permissions.ts"));

it.each(["waiting", "mixed", "moved", "unknown", "approved", "own", "clear"])("has a status for %s that GitHub takes", (state) => {
  const status = statusFor(state, 3, "a-login-as-long-as-github-allows-them-xx");
  expect(status.description.length).toBeLessThan(141);
  expect(status.state).toBe(["waiting", "mixed", "moved", "unknown"].includes(state) ? "failure" : "success");
});
