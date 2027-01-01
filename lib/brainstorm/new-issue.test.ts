import { describe, expect, it } from "vitest";

import { boardOf, newIssueSchema, type NewIssue } from "./new-issue";

const issue: NewIssue = { teamId: "owls", title: "Free outlets", done: "", size: "small", type: "type: bug", waitsFor: ["r1#2", "r1#2", "r2#4"] };

describe("a new issue", () => {
  it("is one card in the Backlog, that no board has", () => {
    expect(boardOf(issue)).toMatchObject({ drafts: [{ id: 0, title: "Free outlets", size: "small", type: "type: bug", place: "backlog", blockedBy: ["r1#2", "r2#4"] }], changes: {} });
  });
  it("has only what the form has", () => {
    const read = (more: object) => newIssueSchema.safeParse({ ...issue, ...more }).success;
    expect(read({})).toBe(true);
    for (const more of [{ title: " " }, { size: "huge" }, { type: "module: larks" }, { labels: ["module: larks"] }, { assignees: ["ana"] }, { week: 5 }, { waitsFor: ["../x#1"] }, { waitsFor: Array(6).fill("r1#2") }, { teamId: "" }]) expect(read(more)).toBe(false);
  });
});
