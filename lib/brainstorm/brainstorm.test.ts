import { describe, expect, it } from "vitest";

import type { RouterRequest } from "../ai/classroom-router";
import { likeness, mostAlike } from "./alike";
import { askBoard, askTrouble, boardMessages, plannedOn, readAnswer, REPLY, TROUBLE_REPLY, type Question } from "./ask";
import type { Card, CardLink } from "./board";
import { adviceOn, formUrl, issueBody } from "./draft";
import { acrossTeams, byWords, examplesSchema, score } from "./score";
import examples from "../../examples/brainstorm/issues.json";

const link = (number: number, title: string, team: string | null = null): CardLink => ({ key: `r#${number}`, title, url: `https://github.com/example/map/issues/${number}`, team, here: false });
const card = (key: string, title: string, more: Partial<Card> = {}): Card => ({ key, title, url: null, number: null, text: "Someone types a campus and sees only its places.", type: "type: feature", size: null, place: { member: null, week: 5 }, whole: false, with: [], live: false, blockedBy: [], carried: null, changes: [], unsorted: true, closes: false, clash: false, rev: 1, ...more });

describe("likeness", () => {
  it("goes by the words that say something, in any form", () => {
    expect(likeness("Sharing badges", "Share a badge")).toBe(1);
    expect(likeness("Search by campus", "Dark mode")).toBe(0);
    expect(likeness("the", "a")).toBe(0);
  });
  it("finds the issue that's most alike, if one is", () => {
    const issues = [link(1, "Search spots by name"), link(2, "Search the spots by campus")];
    expect(mostAlike("Search spots by campus", issues)?.key).toBe("r#2");
    expect(mostAlike("Log in", issues)).toBeNull();
  });
});

describe("the advice on a new card", () => {
  const says = (one: Card, others: CardLink[] = []) => adviceOn(one, others).map(({ text }) => text);
  it("has nothing to say about a good one", () => {
    expect(says(card("d1", "Search spots by campus"), [link(1, "Dark mode")])).toEqual([]);
  });
  it("names what's worth a look", () => {
    expect(says(card("d1", "Search and filters", { text: "It works" }))).toEqual([expect.stringMatching(/true when it's done/), expect.stringMatching(/two features/)]);
    expect(says(card("d1", "Search", { text: "one thing here\n".repeat(6) }))).toEqual([expect.stringMatching(/split/)]);
    // Never itself.
    expect(adviceOn(card("d1", "Search spots by campus"), [{ ...link(7, "Search spots by campus"), key: "d1" }, link(8, "Search the spots by campus")])).toMatchObject([{ like: { key: "r#8" } }]);
  });
});

describe("a card in GitHub's form", () => {
  const one = card("d1", "Search & filter #1", { size: "small", blockedBy: [link(3, "Campus list"), { ...link(4, "Map tiles"), url: null }] });
  it("fills it in, and nothing can break out of a field", () => {
    const url = new URL(formUrl("https://github.com/example/map/", one, ["team: owls"]));
    expect([url.origin, url.pathname]).toEqual(["https://github.com", "/example/map/issues/new"]);
    expect(Object.fromEntries(url.searchParams)).toEqual({ title: "Search & filter #1", body: issueBody(one), labels: "type: feature,size: small,team: owls", milestone: "Week 5" });
    expect(new URL(formUrl("https://github.com/example/map", { ...one, place: "backlog" }, [])).searchParams.has("milestone")).toBe(false);
  });
  it("says what it waits for, in the way that GitHub links", () => {
    expect(issueBody(one)).toBe("## Done when\n\nSomeone types a campus and sees only its places.\n\nBlocked by example/map#3, \"Map tiles\"");
  });
});

const question: Question = {
  project: "A map of quiet places",
  northStar: "Everyone finds </north-star> a place",
  idea: "We need search.\nBy campus",
  cards: [card("d1", "Dark map", { size: "large", with: ["Maya Okafor"] }), card("r#7", "Campus list", { place: null, carried: 1, blockedBy: [link(9, "Send readings")] })],
  others: [link(9, "Send readings", "Day\nLarks")],
  weeks: [5, 6],
  waiting: ["Photos"],
  people: 3,
  planned: 4,
};
describe("what the AI gets", () => {
  const [system, user] = boardMessages(question);
  it("has every card with a short name, on one line, and nobody's name", () => {
    expect(user!.content).toContain("C1 (large; Week 5): Dark map. Someone types a campus and sees only its places.\nC2 (no size; no week; left from an earlier sprint; waits for I1): Campus list");
    expect(user!.content).toContain("I1 (from Day Larks): Send readings");
    expect(user!.content).not.toMatch(/r#|Maya/);
  });
  it("says how full the sprint is, and what's in the Backlog", () => {
    expect(user!.content).toContain("The sprint is full at 12 points, and 4 are planned.");
    const later = [card("d1", "Dark map", { place: "backlog", size: "large" })];
    expect([question.cards, later, [card("d2", "Old map", { size: "large", closes: true })]].map(plannedOn)).toEqual([4, 0, 0]);
    expect(boardMessages({ ...question, cards: later, planned: 2 })[1]!.content).toMatch(/and 2 are planned[^]*C1 \(large; in the Backlog\): Dark map/);
    expect(readAnswer(answer(says({ week: 0 }), says({ kind: "change", about: "C2", field: "week", week: 0 })), question)).toMatchObject([{ kind: "card", week: 0 }, { kind: "change", field: "week", value: "0" }]);
  });
  it("keeps what people typed inside its tags", () => {
    expect(user!.content.match(/<\/north-star>/g)).toHaveLength(1);
    expect(system!.content).not.toContain("campus");
    expect(boardMessages({ ...question, idea: "" })[1]!.content).toMatch(/There's no new idea\. Look at the board\.$/);
  });
});

const says = (more: object = {}) => ({ kind: "card", about: "", by: "", field: "", title: "Search by campus", text: "It works", size: "", week: 5, ...more });
const answer = (...suggestions: object[]) => ({ suggestions });
describe("what comes back", () => {
  it("is nothing in another form", () => {
    for (const json of [null, "text", {}, answer(says({ kind: "delete" })), answer(says({ size: "huge" }))]) expect(readAnswer(json, question)).toBeNull();
  });
  it("can only name cards and issues that it got, and weeks of this sprint", () => {
    expect(readAnswer(answer(says({ by: "I1", week: 12 }), says({ title: "B", by: "I9" }), says({ title: "C", by: "r#9", size: "small" })), question)).toEqual([
      { kind: "card", title: "Search by campus", done: "It works", size: null, week: null, blockedBy: ["r#9"] },
      { kind: "card", title: "B", done: "It works", size: null, week: 5, blockedBy: [] },
      { kind: "card", title: "C", done: "It works", size: "small", week: 5, blockedBy: [] },
    ]);
    // Another team's issue can be waited for, and never changed.
    expect(readAnswer(answer(says({ kind: "change", about: "I1", field: "close" }), says({ kind: "link", about: "I1", by: "C1" }), says({ kind: "link", about: "C1", by: "C1" }), says({ kind: "question", about: "C9" })), question)).toEqual([]);
  });
  it("is one of a few kinds of changes", () => {
    const change = (field: string, more: object = {}) => says({ kind: "change", about: "C2", field, ...more });
    expect(readAnswer(answer(change("title"), change("size", { size: "small" }), change("week"), change("text"), change("close", { text: "It's twice there" })), question)).toEqual(
      [["title", "Search by campus"], ["size", "small"], ["week", "5"], ["text", "It works"], ["close", "It's twice there"]].map(([field, value]) => ({ kind: "change", card: "r#7", field, value })),
    );
    expect(readAnswer(answer(change("size"), change(""), change("week", { week: 9 })), question)).toEqual([]);
    expect(readAnswer(answer(says({ kind: "link", about: "C2", by: "C1" }), says({ kind: "question", about: "C1", text: "Who is\nit for?" }), says({ kind: "question", text: "Why?" })), question)).toEqual([{ kind: "link", card: "r#7", by: "d1" }, { kind: "question", card: "d1", text: "Who is it for?" }, { kind: "question", card: null, text: "Why?" }]);
  });
  it("is never long", () => {
    const read = readAnswer(answer(...Array.from({ length: 9 }, (_, at) => says({ title: `Card ${at}`, text: "b".repeat(9_000) }))), question)!;
    expect([read.length, read[0]!.kind === "card" && read[0]!.done.length]).toEqual([6, 1_500]);
    expect(readAnswer(answer(says({ title: "a".repeat(201) })), question)).toEqual([]);
  });
});

describe("someone who may need a person", () => {
  const asks: RouterRequest[] = [];
  const read = (json: unknown) => askTrouble(async (request) => { asks.push(request); return { ok: true, json, tokensIn: 10, tokensOut: 1 }; }, "We need search");
  it("is what the AI is asked about, by the words of one person and nothing else", async () => {
    expect(await read({ in_trouble: true })).toMatchObject({ trouble: true, tokensIn: 10 });
    const { messages, reply } = asks.at(-1)!;
    expect(messages[0]!.content).toMatch(/be here anymore.*only hint at it/);
    expect(messages.slice(1).map(({ content }) => content)).toEqual(["<words>\nWe need search\n</words>"]);
    expect(reply).toBe(TROUBLE_REPLY);
  });
  it("is never judged by the board, where others wrote too", async () => {
    expect(REPLY.schema.required).toEqual(["suggestions"]);
    expect(await askBoard(async () => ({ ok: true, json: { in_trouble: true, suggestions: [says()] }, tokensIn: 10, tokensOut: 1 }), question)).toMatchObject({ answer: [{ title: "Search by campus" }] });
  });
  it("knows a yes in any form, and says when there's no answer", async () => {
    expect((await Promise.all([{ in_trouble: "True" }, { in_trouble: false }, { in_trouble: "false" }, { in_trouble: "unknown" }, { in_trouble: "" }, {}, null, "text"].map(read))).map(({ trouble }) => trouble)).toEqual([true, false, false, null, null, null, null, null]);
  });
});

describe("scoring a method", () => {
  it("counts a pair once, and minds the order only for waiting", () => {
    expect(score([["a", "b"], ["b", "a"], ["c", "d"]], [["b", "a"], ["e", "f"]], false)).toMatchObject({ right: 1, found: 2, precision: 0.5, recall: 0.5, missed: [["e", "f"]], wrong: [["c", "d"]] });
    expect(score([["a", "b"]], [["b", "a"]], true)).toMatchObject({ right: 0, precision: 0, recall: 0 });
    expect(score([], [], true)).toMatchObject({ precision: null, recall: null });
  });
  it("has examples whose answers are all issues, some of them between teams, and a baseline that leaves room", async () => {
    const { issues, same, waits } = examplesSchema.parse(examples);
    const ids = new Set(issues.map(({ id }) => id));
    expect(ids.size).toBe(issues.length);
    expect([...same, ...waits].flat().filter((id) => !ids.has(id))).toEqual([]);
    expect(acrossTeams(same, issues).length).toBeGreaterThan(2);
    const { recall } = score((await byWords(issues)).same, same, false);
    expect(recall).toBeGreaterThan(0);
    expect(recall).toBeLessThan(0.8);
  });
});
