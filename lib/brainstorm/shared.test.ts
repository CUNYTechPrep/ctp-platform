import { describe, expect, it } from "vitest";

import { OWN_REPO, sharedPage, takenFrom, takeSchema, whoHas, whyNotFree, type Looked, type LookedAtTeams, type Holders, type RepoIssue, type Sharing } from "./shared";

const sharing: Sharing = { repoId: "1", name: "ctp/app", teams: [{ id: "larks", name: "Day Larks", labels: ["module: larks"] }, { id: "owls", name: "Night Owls", labels: ["module: owls"] }], taken: ["module: larks", "module: owls", "module: last year"] };
const free: Looked = { open: true, pull: false, labels: ["type: bug", "size: small"], assigned: false, known: true };

describe("an issue that a team can take", () => {
  it("is open, and nobody's", () => {
    const why = (more: Partial<Looked>, where: Sharing = sharing) => whyNotFree({ ...free, ...more }, where);
    expect(why({})).toBeNull();
    expect([{ open: false }, { pull: true }, { assigned: true }, { known: false }, { labels: ["Status: Doing"] }, { labels: ["Module: Owls"] }, { labels: ["module: last year"] }].map((more) => why(more) === null)).toEqual(Array(7).fill(false));
    // A module that no team has yet is only a team's in our own repo.
    expect([why({ labels: ["module: search"] }), why({ labels: ["module: search"] }, { ...sharing, name: OWN_REPO })]).toEqual([null, "A team has it already."]);
    expect(why({}, { ...sharing, teams: [...sharing.teams, { id: "new", name: "New", labels: [] }] })).toMatch(/no label of its own/);
  });
  it("is the only one with a button, on top of the list", () => {
    const issue = (number: number, more: Partial<RepoIssue> = {}): RepoIssue => ({ ...free, held: false, who: { names: [], more: false }, number, title: `Issue ${number}`, url: `#${number}`, size: null, ...more });
    const page = sharedPage([issue(1, { labels: ["module: owls"] }), issue(2, { labels: ["module: larks"] }), issue(3), issue(4, { labels: ["module: larks", "module: owls"], assigned: true }), issue(5, { assigned: true }), issue(6, { known: false }), issue(7, { open: false })], sharing, "owls", "#");
    expect(page.nobody.map(({ number, free: can, teams }) => [number, can, teams.map(({ id }) => id)])).toEqual([[3, true, []], [2, false, ["larks"]], [1, false, ["owls"]]]);
    expect(page.someone.map(({ number, teams }) => [number, teams.length])).toEqual([[4, 2]]);
    expect([page.more, page.team]).toEqual([2, "Night Owls"]);
    expect(Object.keys(page.nobody[0]!).sort()).toEqual(["free", "moves", "number", "size", "teams", "title", "url", "who"]);
  });
  it("says who has it in one place", () => {
    expect([[[], false], [[], true], [["ana"], false], [["ana", "ben"], false], [["ana"], true], [["ana", "ben"], true]].map(([names, more]) => whoHas({ names, more } as Holders))).toEqual(["", "Someone else", "ana", "ana and ben", "ana and someone else", "ana, ben, and someone else"]);
  });
  it("can be another team's of the app, when they don't need it", () => {
    const theirs: LookedAtTeams = { ...free, labels: ["module: larks", "type: bug"], held: false };
    const from = (more: Partial<LookedAtTeams> = {}, app = ["larks"]) => takenFrom({ ...theirs, ...more }, sharing, "owls", app)?.id ?? null;
    expect([from(), from({}, []), takenFrom(theirs, sharing, "larks", ["larks"])]).toEqual(["larks", null, null]);
    expect([{ held: true }, { open: false }, { pull: true }, { assigned: true }, { known: false }, { labels: [] }, ...["module: owls", "Module: last year", "module: search", "status: doing", "carried over: sprint 1"].map((label) => ({ labels: ["module: larks", label] }))].map((more) => from(more))).toEqual(Array(11).fill(null));
    expect(["Live coding", "live coding notes"].map((label) => from({ labels: ["module: larks", label] }))).toEqual([null, "larks"]);
    expect(takenFrom(theirs, { ...sharing, teams: [...sharing.teams, { id: "new", name: "New", labels: [] }] }, "owls", ["larks"])).toBeNull();
  });
  it("is asked for by its number, and nothing else", () => {
    expect([{ teamId: "owls", number: 5 }, { teamId: "owls", number: "5" }, { teamId: "owls", number: 0 }, { teamId: "owls", number: 5, repo: "x/y" }, { teamId: "owls", number: 5, label: "x" }].map((body) => takeSchema.safeParse(body).success)).toEqual([true, false, false, false, false]);
  });
});
