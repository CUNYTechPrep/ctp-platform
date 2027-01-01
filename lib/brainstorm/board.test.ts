import { describe, expect, it } from "vitest";

import { becomesIssue, cut, digest, EMPTY, MAX_DRAFTS, MAX_SUGGESTIONS, readBoard, settle, stepSchema, suggest, takeStep, viewOf, writtenIn, type Board, type BoardIssue, type Facts, type NewSuggestion, type Step } from "./board";

const day = (date: number) => new Date(Date.UTC(2027, 0, date, 20));
const issue = (number: number, title: string, more: Partial<BoardIssue> = {}): BoardIssue => {
  const week = more.week === undefined ? 5 : more.week;
  return { key: `r#${number}`, number, title, url: `#${number}`, open: true, own: true, team: { id: "owls", name: "Owls" }, size: null, due: week === null ? null : day(8 + (week - 5) * 7), assigneeIds: [], blockedBy: [], ...more, week };
};
const facts = (...issues: BoardIssue[]): Facts => ({
  team: { id: "owls", name: "Owls" },
  weeks: [{ week: 5, due: day(8) }, { week: 6, due: day(15) }],
  sprintOf: (week) => Math.max(1, Math.floor((week - 1) / 2)),
  members: [{ id: "ana", name: "Ana", gitHubIds: ["1"] }, { id: "ben", name: "Ben", gitHubIds: [] }],
  issues,
  now: day(2),
});
/** Takes steps one after another, and each has to work. */
const after = (about: Facts, ...steps: Step[]): Board => steps.reduce((board, step) => { const next = takeStep(board, step, about); if (!next.ok) throw new Error(next.message); return next.board; }, EMPTY);
const add = (title: string, done = ""): Step => ({ is: "add", title, done });
const move = (card: string, member: string | null, week: number): Step => ({ is: "move", card, place: { member, week } });
const cards = (board: Board, about: Facts) => viewOf(board, about).cards;
const edit = (card: string, rev: number, more: Partial<Extract<Step, { is: "edit" }>> = {}): Step => ({ is: "edit", card, rev, title: "Search", text: "", size: null, ...more });
/** An issue that nobody changed here. */
const said = (title: string, text = "", size: BoardIssue["size"] = null) => digest({ title, text, size });

describe("a new card", () => {
  it("starts without a place, and goes to a teammate and a week", () => {
    const board = after(facts(), add("Search", "It finds a spot"));
    expect(cards(board, facts())).toMatchObject([{ key: "d1", title: "Search", text: "It finds a spot", place: null, url: null }]);
    expect(cards(after(facts(), add("Search"), move("d1", "ana", 5)), facts())).toMatchObject([{ place: { member: "ana", week: 5 }, whole: false }]);
  });
  it("takes the whole sprint when it's large", () => {
    const board = after(facts(), add("Search"), move("d1", "ana", 5), edit("d1", 1, { size: "large" }));
    expect(viewOf(board, facts())).toMatchObject({ cards: [{ whole: true, place: { week: 6 } }], points: { ana: 4 } });
    expect(cards(after(facts(), add("Search"), edit("d1", 1, { size: "large" }), move("d1", "ben", 5)), facts())).toMatchObject([{ whole: true, place: { member: "ben", week: 6 } }]);
  });
  it("can't have the title of another one or of an open issue, or go somewhere that isn't there", () => {
    const about = facts(issue(1, "Map"));
    const board = after(about, add("Search"));
    for (const step of [add("search "), add("MAP"), move("d1", "cleo", 5), move("d1", "ana", 7), move("d9", "ana", 5), edit("d1", 1, { title: "Map" })]) expect(takeStep(board, step, about)).toMatchObject({ ok: false });
    expect(takeStep({ ...EMPTY, drafts: Array.from({ length: MAX_DRAFTS }, (_, at) => ({ ...board.drafts[0]!, id: at + 1, title: `Card ${at}` })) }, add("One more"), about)).toMatchObject({ ok: false });
  });
  it("isn't written over by someone who had an older one", () => {
    const board = after(facts(), add("Search"), edit("d1", 1, { title: "Search by name" }));
    expect(takeStep(board, edit("d1", 1, { title: "Mine" }), facts())).toMatchObject({ ok: false, message: expect.stringContaining("Someone else changed this card") });
  });
});

it("knows which lines someone wrote, and which were on the card before", () => {
  expect(writtenIn(add("Search", "It finds a spot"), null)).toBe("Search\nIt finds a spot");
  expect(writtenIn(edit("d1", 1, { title: "Search", text: "A teammate's line\nMine" }), { title: "Search", text: "A teammate's line" })).toBe("Mine");
  expect(writtenIn({ is: "accept", suggestion: 1, answer: "Only open ones" }, null)).toBe("Only open ones");
  for (const step of [edit("d1", 1, { size: "small" }), move("d1", "ana", 5), { is: "accept", suggestion: 1 } as const]) expect(writtenIn(step, { title: "Search", text: "" })).toBe("");
});

describe("a new card that Publish just made an issue of", () => {
  const made = { key: "r#9", body: "", sized: false };
  it("goes to the Backlog when someone took its place away meanwhile, because an issue always has one", () => {
    expect(becomesIssue(after(facts(), add("Photos")), "d1", made).changes).toEqual({ "r#9": { title: "Photos", place: "backlog", blockedBy: [] } });
  });
  it("has no size anymore when someone took it off meanwhile", () => {
    expect(becomesIssue(after(facts(), add("Photos")), "d1", { ...made, sized: true }).changes).toMatchObject({ "r#9": { size: null } });
  });
  it("keeps what someone changed on the issue already", () => {
    const board: Board = { ...after(facts(), add("Pictures", "It shows two"), move("d1", "ana", 5)), changes: { "r#9": { size: "large", add: "It has a name", close: true, blockedBy: ["r#2"] } } };
    expect(becomesIssue(board, "d1", made)).toMatchObject({ drafts: [], changes: { "r#9": { title: "Pictures", size: "large", place: { member: "ana", week: 5 }, add: "It shows two\nIt has a name", close: true, blockedBy: ["r#2"] } } });
  });
});

describe("an issue on the board", () => {
  it("is there from GitHub: this sprint's in its place, one left from before first, one that's later in the Backlog, and none that's done or another team's", () => {
    const about = facts(issue(1, "Map", { assigneeIds: ["1", "9"] }), issue(2, "Left", { week: 4 }), issue(3, "No week", { week: null }), issue(4, "Later", { week: 7 }), issue(5, "Done", { open: false }), issue(6, "Theirs", { own: false }));
    const view = viewOf(EMPTY, about);
    expect(view.cards.map(({ title, place, carried }) => [title, place, carried])).toEqual([["Left", null, 1], ["Map", { member: "ana", week: 5 }, null], ["No week", "backlog", null], ["Later", "backlog", null]]);
    expect(view.done).toBe(1);
    // Its week stays on GitHub until someone moves it.
    expect(view.cards.at(-1)!.changes).toEqual([]);
  });
  it("keeps only what's different, and says it in words", () => {
    const about = facts(issue(1, "Map", { assigneeIds: ["1"] }), issue(2, "Tiles"));
    const board = after(about, move("r#1", "ben", 6), { is: "link", card: "r#1", by: "r#2", on: true }, edit("r#1", said("Map"), { title: "Map of spots", text: "Also at night", size: "small" }));
    expect(cards(board, about)[0]!.changes).toEqual(["Title: it's “Map” now", "Size: from no size to small", "Week 6", "For Ben", "Add words at the end", "Blocked by “Tiles”"]);
    expect(after(about, move("r#1", "ben", 6), move("r#1", "ana", 5)).changes).toEqual({});
    expect(after(about, move("r#1", "ben", 6), { is: "undo", card: "r#1" }).changes).toEqual({});
  });
  it("lets go of a change once GitHub has it", () => {
    const board = after(facts(issue(1, "Map")), move("r#1", "ana", 6), edit("r#1", said("Map"), { title: "Map", size: "small" }));
    expect(board.changes["r#1"]).toMatchObject({ size: "small", place: { week: 6 } });
    expect(settle(board, facts(issue(1, "Map", { week: 6, assigneeIds: ["1"] }))).changes["r#1"]).toEqual({ size: "small" });
    expect(settle(board, facts(issue(1, "Map", { week: 6, assigneeIds: ["1"], size: "small" }))).changes).toEqual({});
    expect(settle(board, facts(issue(1, "Map", { open: false }))).changes).toEqual({});
  });
  it("isn't written over by someone who had older words, here or on GitHub", () => {
    const about = facts(issue(1, "Map"));
    const mine = edit("r#1", said("Map"), { title: "Mine" });
    // Someone else's change went away, and then came another one.
    const board = after(about, edit("r#1", said("Map"), { title: "Big map" }), { is: "undo", card: "r#1" }, edit("r#1", said("Map"), { title: "Dark map" }));
    expect(takeStep(board, edit("r#1", said("Big map"), { title: "Mine" }), about)).toMatchObject({ ok: false, message: expect.stringContaining("Someone else changed this card") });
    // Their change is on GitHub by now, so the board let go of it.
    expect(takeStep(board, mine, facts(issue(1, "Dark map")))).toMatchObject({ ok: false });
    expect(takeStep(EMPTY, mine, about)).toMatchObject({ ok: true });
  });
  it("keeps the title it gets for itself", () => {
    const about = facts(issue(1, "Map"), issue(2, "Tiles"));
    const board = after(about, edit("r#1", said("Map"), { title: "Dark map" }));
    for (const step of [add("dark map"), add("Map"), edit("r#2", said("Tiles"), { title: "Dark map" })]) expect(takeStep(board, step, about)).toMatchObject({ ok: false });
    expect(suggest(board, [{ kind: "card", title: "Dark map", done: "", size: null, week: null, blockedBy: [] }], about).added).toBe(0);
  });
  it("waits for ten others here at most, and says so", () => {
    const about = facts(issue(1, "Map"), ...Array.from({ length: 11 }, (_, at) => issue(at + 2, `Part ${at}`)));
    const link = (number: number): Step => ({ is: "link", card: "r#1", by: `r#${number}`, on: true });
    const board = after(about, ...Array.from({ length: 10 }, (_, at) => link(at + 2)));
    expect(takeStep(board, link(12), about)).toMatchObject({ ok: false, message: expect.stringContaining("10 others") });
    expect(takeStep(board, link(2), about)).toMatchObject({ ok: true });
  });
  it("closes as not planned, and then waits for nothing and counts for nobody", () => {
    const about = facts(issue(1, "Map", { assigneeIds: ["1"], blockedBy: ["r#2"] }), issue(2, "Tiles"));
    expect(viewOf(EMPTY, about).warnings).toHaveLength(1);
    expect(viewOf(after(about, { is: "close", card: "r#1", on: true }), about)).toMatchObject({ warnings: [], points: {}, cards: [{ closes: true, changes: ["Close it as not planned"] }, {}] });
  });
  it("has the names of teammates who are on it, and nobody else", () => {
    const about = { ...facts(issue(1, "Map", { assigneeIds: ["1", "2", "77"] })), members: [{ id: "ana", name: "Ana", gitHubIds: ["1"] }, { id: "ben", name: "Ben", gitHubIds: ["2"] }] };
    expect(cards(EMPTY, about)[0]!.with).toEqual(["Ben"]);
  });
});

describe("the Backlog", () => {
  const about = facts(issue(1, "Map", { assigneeIds: ["1"] }), issue(2, "Someday", { week: null }), issue(3, "Left", { week: 4 }));
  const later = (card: string): Step => ({ is: "move", card, place: "backlog" });
  it("has what has no week, without a person and without points", () => {
    const board = after(about, add("Search"), edit("d1", 1, { size: "large" }), later("d1"), later("r#1"));
    const view = viewOf(board, about);
    expect(view.cards.filter(({ place }) => place === "backlog").map(({ title, changes, whole }) => [title, changes, whole])).toEqual([["Search", [], false], ["Map", ["Into the Backlog, without a week or a person"], false], ["Someday", [], false]]);
    expect(view.points).toEqual({});
  });
  it("gives a card back with a person and a week", () => {
    const board = after(about, later("r#1"), move("r#1", "ana", 5), move("r#2", "ben", 6));
    expect(board.changes).toEqual({ "r#2": { place: { member: "ben", week: 6 } } });
    expect(cards(board, about).find(({ key }) => key === "r#2")!.changes).toEqual(["Week 6", "For Ben"]);
  });
  it("is where an issue goes that isn't in a week, and never back to the unsorted ones", () => {
    expect(takeStep(EMPTY, { is: "move", card: "r#1", place: null }, about)).toMatchObject({ ok: false, message: expect.stringContaining("Backlog") });
    expect(takeStep(after(about, later("r#3")), { is: "move", card: "r#3", place: null }, about)).toMatchObject({ ok: true, board: { changes: {} } });
    expect(cards(EMPTY, about).map(({ title, unsorted }) => [title, unsorted])).toEqual([["Left", true], ["Map", false], ["Someday", false]]);
  });
  it("is never late itself, and what's planned can't wait for it", () => {
    expect(viewOf(after(about, later("r#1"), { is: "link", card: "r#1", by: "r#3", on: true }), about).warnings).toEqual([]);
    const view = viewOf(after(about, later("r#3"), { is: "link", card: "r#1", by: "r#3", on: true }), about);
    expect(view.warnings[0]!.parts.map(({ text }) => text).join("")).toBe("You can't start Map until you finish Left, and nobody planned that yet.");
  });
  it("can be what the AI suggests", () => {
    const { board } = suggest(EMPTY, [{ kind: "card", title: "Photos", done: "", size: null, week: 0, blockedBy: [] }, { kind: "change", card: "r#1", field: "week", value: "0" }, { kind: "change", card: "r#2", field: "week", value: "0" }], about);
    expect(viewOf(board, about).suggestions.map(({ text, more }) => [text, more])).toEqual([["Photos", "Backlog"], ["Move “Map” to the Backlog", ""]]);
    const all = board.suggestions.reduce((now, { id }) => { const next = takeStep(now, { is: "accept", suggestion: id }, about); if (!next.ok) throw new Error(next.message); return next.board; }, board);
    expect([all.drafts[0]!.place, all.changes["r#1"]!.place]).toEqual(["backlog", "backlog"]);
  });
});

describe("a card that's on GitHub now", () => {
  const made = after(facts(), add("Search"), add("Map"), move("d1", "ana", 5), { is: "link", card: "d2", by: "d1", on: true });
  it("becomes its issue, with what GitHub doesn't have yet", () => {
    const about = facts(issue(9, "search", { week: null }));
    const board = settle(made, about);
    expect(board.drafts).toMatchObject([{ id: 2, blockedBy: ["r#9"] }]);
    expect(board.changes).toEqual({ "r#9": { place: { member: "ana", week: 5 } } });
  });
  it("keeps the size that someone gave the issue", () => {
    expect(settle(made, facts(issue(9, "Map", { week: null, size: "small" }))).changes["r#9"]).toEqual({ blockedBy: ["d1"] });
  });
  it("doesn't get a suggestion again that the team skipped before", () => {
    const again = [{ kind: "change", card: "d2", field: "text", value: "Fast" }, { kind: "link", card: "d1", by: "d2" }] as const;
    const before = suggest(after(facts(), add("Search"), add("Map")), again, facts()).board;
    const skipped = before.suggestions.reduce((now, { id }) => { const next = takeStep(now, { is: "skip", suggestion: id }, facts()); return next.ok ? next.board : now; }, before);
    const about = facts(issue(8, "Search"), issue(9, "Map"));
    expect(suggest(settle(skipped, about), [{ kind: "change", card: "r#9", field: "text", value: "Fast" }, { kind: "link", card: "r#8", by: "r#9" }], about).added).toBe(0);
  });
  it("isn't gone because of an issue that another team has, or a closed one", () => {
    expect(settle(made, facts(issue(9, "Search", { own: false }), issue(10, "Search", { open: false }))).drafts).toHaveLength(2);
  });
});

describe("what waits for what", () => {
  const about = facts(issue(1, "Map"), issue(2, "Theirs", { own: false, team: { id: "larks", name: "Larks" }, week: 6 }));
  it("warns by the same rule as the plan, in the team's words", () => {
    const board = after(about, add("Search"), move("d1", "ana", 5), { is: "link", card: "d1", by: "r#1", on: true }, { is: "link", card: "r#1", by: "r#2", on: true });
    const view = viewOf(board, about);
    expect(view.warnings.map(({ parts }) => parts.map(({ text }) => text).join(""))).toEqual(["You can't start Search until you finish Map, and both are due Jan 8.", "You can't start Map until Larks finishes Theirs, and that's due Jan 15, after this one on Jan 8."]);
    expect(view.cards.map(({ clash }) => clash)).toEqual([true, true]);
    // A card has no address yet, so its name is no link.
    expect(view.warnings[0]!.parts[1]).toEqual({ text: "Search" });
    expect(viewOf(after(about, add("Search"), move("d1", "ana", 6), { is: "link", card: "d1", by: "r#1", on: true }), about).warnings).toEqual([]);
  });
  it("never goes in a circle, or to itself", () => {
    const board = after(about, add("A"), add("B"), { is: "link", card: "d1", by: "d2", on: true }, { is: "link", card: "d2", by: "r#1", on: true });
    for (const [card, by] of [["r#1", "d1"], ["d2", "d1"], ["d1", "d1"], ["d1", "r#99"]] as const) expect(takeStep(board, { is: "link", card, by, on: true }, about), `${card} ${by}`).toMatchObject({ ok: false });
    expect(after(about, add("A"), { is: "link", card: "d1", by: "r#1", on: true }, { is: "link", card: "d1", by: "r#1", on: false }).drafts[0]!.blockedBy).toEqual([]);
  });
});

describe("what the AI suggests", () => {
  const about = facts(issue(1, "Map", { size: "small" }));
  const board = after(about, add("Search", "Finds a spot"));
  const card = (title: string): NewSuggestion => ({ kind: "card", title, done: "", size: "small", week: 6, blockedBy: ["r#1", "r#99"] });
  const change = (field: "title" | "size" | "week" | "text" | "close", value: string, key = "r#1"): NewSuggestion => ({ kind: "change", card: key, field, value });
  const listed = (...some: NewSuggestion[]) => suggest(board, some, about).board;
  const accept = (from: Board, answer?: string) => takeStep(from, { is: "accept", suggestion: from.suggestions[0]!.id, ...(answer !== undefined && { answer }) }, about);
  it("changes nothing until someone accepts it", () => {
    const before = listed(card("Photos"), change("size", "large"));
    expect([before.drafts.length, before.changes]).toEqual([1, {}]);
    const next = accept(before);
    expect(next).toMatchObject({ ok: true, board: { suggestions: [{ kind: "change" }], drafts: [{ title: "Search" }, { title: "Photos", place: { member: null, week: 6 }, size: "small", blockedBy: ["r#1"] }] } });
    expect(takeStep((next as { board: Board }).board, { is: "accept", suggestion: before.suggestions[0]!.id }, about)).toMatchObject({ ok: false, message: "Someone answered that already." });
  });
  it("says each kind in words", () => {
    const words = (one: NewSuggestion) => viewOf(listed(one), about).suggestions.map(({ text, more }) => [text, more])[0];
    expect(words(change("title", "Big map"))).toEqual(["Call “Map” “Big map”", ""]);
    expect(words(change("size", "large"))).toEqual(["Make “Map” large", ""]);
    expect(words(change("week", "6"))).toEqual(["Move “Map” to Week 6", ""]);
    expect(words(change("text", "Works offline"))).toEqual(["Add to “Map”", "Works offline"]);
    expect(words(change("close", "It's twice there"))).toEqual(["Close “Map” as not planned", "It's twice there"]);
    expect(words({ kind: "link", card: "d1", by: "r#1" })).toEqual(["“Search” waits for “Map”", ""]);
    expect(words({ kind: "question", card: "d1", text: "Which spots?" })).toEqual(["Which spots?", ""]);
  });
  it("puts each kind of change where it belongs", () => {
    const worked = (one: NewSuggestion, answer?: string) => { const next = accept(listed(one), answer); return next.ok ? next.board : next.message; };
    expect(worked(change("title", "Big map"))).toMatchObject({ changes: { "r#1": { title: "Big map" } } });
    expect(worked(change("week", "6"))).toMatchObject({ changes: { "r#1": { place: { member: null, week: 6 } } } });
    expect(worked(change("text", "Works offline", "d1"))).toMatchObject({ drafts: [{ done: "Finds a spot\nWorks offline" }] });
    expect(worked(change("close", "It's twice there"))).toMatchObject({ changes: { "r#1": { close: true } } });
    expect(worked({ kind: "link", card: "d1", by: "r#1" })).toMatchObject({ drafts: [{ blockedBy: ["r#1"] }] });
    expect(worked({ kind: "question", card: "d1", text: "Which spots?" }, "Only open ones")).toMatchObject({ drafts: [{ done: "Finds a spot\nWhich spots? Only open ones" }], suggestions: [] });
    expect(worked({ kind: "question", card: "d1", text: "Which spots?" })).toBe("Write an answer first.");
  });
  it("leaves out what's there, what changes nothing and what the team skipped", () => {
    for (const one of [card("map"), card("Search"), change("size", "small"), change("week", "5"), change("title", "x", "r#5"), { kind: "link", card: "r#1", by: "r#1" } as NewSuggestion]) expect([one, suggest(board, [one], about).added]).toEqual([one, 0]);
    expect(suggest(board, [card("map"), card("Search"), change("size", "small"), change("week", "5"), change("title", "x", "r#5"), { kind: "link", card: "r#1", by: "r#1" }], about).added).toBe(0);
    const before = listed(card("Photos"), change("size", "large"));
    const skipped = before.suggestions.reduce((now, { id }) => { const next = takeStep(now, { is: "skip", suggestion: id }, about); return next.ok ? next.board : now; }, before);
    expect(skipped.suggestions).toEqual([]);
    expect(suggest(skipped, [card("Photos"), change("size", "large")], about).added).toBe(0);
  });
  it("adds all of the words or none", () => {
    const full = after(about, add("Search", "a".repeat(1_495)));
    expect(suggest(full, [change("text", "Works offline", "d1")], about).added).toBe(0);
    const before = suggest(board, [change("text", "Works offline", "d1")], about).board;
    const longer = takeStep(before, edit("d1", 1, { text: "a".repeat(1_495) }), about);
    expect(accept((longer as { board: Board }).board)).toMatchObject({ ok: false, message: expect.stringContaining("no room") });
    expect(cut("ab😀", 3)).toBe("ab");
    expect(cut("ab😀", 4)).toBe("ab😀");
  });
  it("goes when its card is another team's now, or done", () => {
    const before = listed(change("size", "large"));
    for (const more of [{ own: false }, { open: false }]) expect(settle(before, facts(issue(1, "Map", { size: "small", ...more }))).suggestions).toEqual([]);
  });
  it("goes when its card does, and there are never many", () => {
    const next = takeStep(listed(change("text", "Fast", "d1")), { is: "undo", card: "d1" }, about);
    expect(next).toMatchObject({ ok: true, board: { drafts: [], suggestions: [] } });
    const words = "one two three four five six seven eight nine ten eleven twelve thirteen fourteen".split(" ");
    expect(listed(...words.map((word) => card(`${word}ish`))).suggestions).toHaveLength(MAX_SUGGESTIONS);
  });
});

it("puts a card of someone who left with nobody", () => {
  const board = after(facts(), add("Search"), move("d1", "ben", 5));
  expect(cards(board, { ...facts(), members: [] })).toMatchObject([{ place: { member: null, week: 5 } }]);
});

it("takes only steps it knows, and starts empty when what's saved can't be read", () => {
  expect(stepSchema.safeParse(add("Search")).success).toBe(true);
  for (const step of [{ is: "publish" }, add(" "), add("a".repeat(201)), { ...add("a"), url: "x" }, { is: "move", card: "../x", place: null }, { is: "accept", suggestion: 0 }]) expect(stepSchema.safeParse(step).success, JSON.stringify(step).slice(0, 60)).toBe(false);
  for (const value of [null, {}, { drafts: "x" }]) expect(readBoard(value)).toEqual(EMPTY);
});
