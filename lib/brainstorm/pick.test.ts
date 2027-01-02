import { describe, expect, it } from "vitest";

import { INSTRUCTOR } from "../team-plan/live";
import { EMPTY, takeStep, viewOf, type Board, type BoardIssue, type Facts } from "./board";
import { firstWeek, onlyPicks, pickOf, picksToSend, pickStepSchema, toStep, type PickStep } from "./pick";

const day = (date: number) => new Date(Date.UTC(2027, 0, date, 20));
const issue = (number: number, title: string, more: Partial<BoardIssue> = {}): BoardIssue => {
  const week = more.week === undefined ? 5 : more.week;
  return { key: `r#${number}`, number, title, url: `#${number}`, open: true, own: true, team: { id: "owls", name: "Owls" }, size: null, due: week === null ? null : day(8 + (week - 5) * 7), assigneeIds: [], blockedBy: [], ...more, week };
};
const facts = (...issues: BoardIssue[]): Facts => ({
  team: { id: "owls", name: "Owls" },
  weeks: [{ week: 5, due: day(8) }, { week: 6, due: day(15) }],
  sprintOf: (week) => Math.max(1, Math.floor((week - 1) / 2)),
  members: [{ id: "ana", name: "Ana", gitHubIds: ["1"] }, { id: "ben", name: "Ben", gitHubIds: ["2"] }],
  issues,
  now: day(2),
});
const about = facts(issue(1, "Map", { assigneeIds: ["1", "2"] }), issue(2, "Search", { week: null }), issue(3, "Old work", { week: 4, assigneeIds: ["2"] }), issue(4, "Theirs", { own: false }), issue(5, "Done", { open: false }));
type What = PickStep["step"];
const after = (...steps: What[]): Board => steps.reduce((board: Board, step) => { const next = takeStep(board, toStep(step, about), about); if (!next.ok) throw new Error(next.message); return next.board; }, EMPTY);
const rows = (board: Board, by = about) => pickOf(board, by).cards.map(({ number, spot, changed }) => [number, spot, changed]).sort();
const into = (card: string, member: string | null = null, week = 5): What => ({ is: "move", card, place: { member, week } });

describe("the work on the plan", () => {
  it("is the team's own open issues, in the sprint or in the Backlog", () => {
    expect(rows(EMPTY)).toEqual([[1, { member: "ana", week: 5 }, false], [2, null, false], [3, null, false]]);
    expect(pickOf(EMPTY, about).cards).toMatchObject([{ number: 3, with: ["Ben"], left: 1 }, { number: 1, with: ["Ben"], left: null }, { number: 2, with: [], left: null }]);
  });
  it("says what it is when it isn't a feature", () => {
    expect(pickOf(EMPTY, facts(issue(1, "Map"), issue(2, "Broken link", { kind: "bug" }))).cards.map(({ kind }) => kind)).toEqual([undefined, "bug"]);
  });
  it("goes in and out with a tick, and what's like on GitHub again isn't a change", () => {
    expect(rows(after(into("r#2", "ben", 6)))).toContainEqual([2, { member: "ben", week: 6 }, true]);
    expect(rows(after(into("r#2"), { is: "move", card: "r#2", place: "backlog" }))).toContainEqual([2, null, false]);
    // One that's left from an earlier sprint keeps its old week on GitHub until the team picks it.
    const back = after(into("r#3"), { is: "move", card: "r#3", place: "backlog" });
    expect([rows(back)[2], back.changes]).toEqual([[3, null, false], {}]);
  });
  it("counts the points of each person, with a size that isn't on GitHub yet", () => {
    expect(pickOf(after({ is: "size", card: "r#1", size: "large" }, into("r#2", "ben")), about)).toMatchObject({ points: { ana: 4, ben: 2 }, cards: expect.arrayContaining([expect.objectContaining({ number: 1, size: "large", spot: { member: "ana", week: 6 } })]) });
  });
  it("can't go to someone who isn't on the team, to a week of another sprint, or be someone else's issue", () => {
    for (const step of [into("r#2", "zoe"), into("r#2", null, 7), into("r#4"), into("r#5"), into("r#9")]) expect(takeStep(EMPTY, toStep(step, about), about)).toMatchObject({ ok: false });
  });
});

describe("live coding", () => {
  const live = { ...facts(issue(1, "Map", { assigneeIds: ["1"] }), issue(2, "Sign-in", { live: true }), issue(3, "Old work", { week: 4, live: true }), issue(4, "Search", { week: null })), canLive: true };
  const step = (what: What, by: Facts = live) => takeStep(EMPTY, toStep(what, by), by);
  const boardOf = (what: What) => { const next = step(what); if (!next.ok) throw new Error(next.message); return next.board; };
  const one = (board: Board, number: number) => pickOf(board, live).cards.find((card) => card.number === number);

  it("has an issue in place of a teammate, and counts it for no points", () => {
    expect(one(EMPTY, 2)).toMatchObject({ spot: { member: INSTRUCTOR, week: 5 }, with: [], live: false, changed: false });
    const given = boardOf(into("r#1", INSTRUCTOR));
    expect(one(given, 1)).toMatchObject({ spot: { member: INSTRUCTOR, week: 5 }, changed: true });
    expect([pickOf(EMPTY, live).points, pickOf(given, live).points]).toEqual([{ ana: 2 }, {}]);
  });
  it("stays with the instructor until the team puts it back", () => {
    // It wasn't done in its class, and nothing moves it by itself.
    expect(one(EMPTY, 3)).toMatchObject({ spot: null, live: true, left: 1, changed: false });
    const back = boardOf({ is: "move", card: "r#3", place: "backlog" });
    expect(back.changes).toMatchObject({ "r#3": { place: "backlog" } });
    expect(one(back, 3)).toMatchObject({ spot: null, live: false, changed: true });
    expect(viewOf(back, live).cards.find(({ number }) => number === 3)!.changes).toEqual(["Into the Backlog, and not for live coding anymore"]);
    // Or they give it another class.
    expect(one(boardOf(into("r#3", INSTRUCTOR, 6)), 3)).toMatchObject({ spot: { member: INSTRUCTOR, week: 6 }, changed: true });
  });
  it("isn't there for a team without a class, and its label is only a label then", () => {
    const without = { ...live, canLive: false };
    expect(step(into("r#1", INSTRUCTOR), without)).toMatchObject({ ok: false, message: expect.stringContaining("Live coding isn't there for your team") });
    expect(pickOf(EMPTY, without)).toMatchObject({ canLive: false, cards: expect.arrayContaining([expect.objectContaining({ number: 2, spot: { member: null, week: 5 }, live: false })]) });
  });
});

it("asks for nothing when all that's left is someone without a GitHub account", () => {
  const members = [...about.members, { id: "cleo", name: "Cleo", gitHubIds: [] }];
  const [before, then] = [{ ...about, members }, { ...about, members, issues: [issue(2, "Search", { week: 5 })] }];
  const step = takeStep(EMPTY, into("r#2", "cleo"), before);
  if (!step.ok) throw new Error(step.message);
  expect(Object.keys(picksToSend(step.board, before).changes)).toEqual(["r#2"]);
  // The week is on GitHub now, and the page still knows who has it.
  expect(picksToSend(step.board, then).changes).toEqual({});
  expect(pickOf(step.board, then).cards).toMatchObject([{ number: 2, spot: { member: "cleo", week: 5 }, changed: false, noAccount: true }]);
});

describe("the rest of the board", () => {
  const board: Board = { ...EMPTY, drafts: [{ id: 1, rev: 1, title: "New card", done: "", size: null, place: { member: null, week: 5 }, blockedBy: [], type: "type: feature" }], changes: { "r#1": { title: "Better map", add: "More", size: "small" }, "r#2": { blockedBy: ["r#1"] }, "r#3": { close: true } } };
  it("isn't on the plan, and never goes to GitHub from there", () => {
    expect(onlyPicks(board)).toMatchObject({ drafts: [], suggestions: [], changes: { "r#1": { size: "small" } } });
    expect(Object.keys(onlyPicks(board).changes)).toEqual(["r#1"]);
    expect(Object.keys(onlyPicks(board).changes["r#1"]!)).toEqual(["size"]);
    // One that they close in Brainstorm isn't there to pick, and nothing says its new title.
    expect(pickOf(board, about).cards.map(({ title }) => title)).toEqual(["Map", "Search"]);
  });
  it("doesn't count the points of one that the team closes there", () => {
    const closed = { ...EMPTY, changes: { "r#1": { close: true as const } } };
    const { points, cards } = pickOf(closed, about);
    expect([points, cards.map(({ number }) => number)]).toEqual([{}, [3, 2]]);
  });
});

it("takes the first class that's still to come", () => {
  const weeks = about.weeks.map(({ week, due }) => ({ week, due: due.toISOString() }));
  expect([day(2), day(9), day(20)].map((now) => firstWeek(weeks, now))).toEqual([5, 6, 6]);
});

it("takes only a move and a size, for an issue that's on GitHub", () => {
  const read = (step: object) => pickStepSchema.safeParse({ teamId: "t", sprint: 2, step }).success;
  expect([into("r#1"), { is: "move", card: "r#1", place: "backlog" }, { is: "size", card: "r#1", size: null }].map(read)).toEqual([true, true, true]);
  for (const step of [{ is: "add", title: "New", done: "" }, { is: "close", card: "r#1", on: true }, { is: "edit", card: "r#1", rev: "a", title: "Mine", text: "", size: null }, { is: "link", card: "r#1", by: "r#2", on: true }, into("d1"), { is: "move", card: "r#1", place: null }, { ...into("r#1"), title: "Mine" }]) expect(read(step)).toBe(false);
});
