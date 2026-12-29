import { describe, expect, it } from "vitest";

import { keptPairs, pickedOf, readChats, readSessions, sessionTurns, suggestedAt, turnsAsText, turnsOf, turnsToPick, turnsToSend } from "./agent-logs";
import type { FeedItem } from "./feed";
import { feedbackNote } from "./interview-state";
import { chatKey } from "./kept-chat";
import { drawChatKey } from "./kept-draw-chat";
import { sessionKeys } from "./kept-sessions";
import { currentEntry } from "./load-agent-logs";

/** A browser's storage. `read` has every key whose words were asked for. */
function browser(values: Record<string, string>) {
  const read: string[] = [];
  const keys = Object.keys(values);
  return { read, length: keys.length, key: (index: number) => keys[index] ?? null, getItem: (key: string) => (read.push(key), values[key] ?? null) };
}
const line = (position: number, kind: string, text: string, tier: number | null = null) => ({ position, kind, text, tier });
const talk = JSON.stringify([line(1, "MESSAGE", "What if nobody comes?"), line(2, "ANSWER", "Give it `null`.")]);
const drawn = { text: "a pets table with id", state: "used", answer: { changes: [], leftOut: false, cantDraw: false } };
const session = (text: string, at: string) => JSON.stringify({ text, at });
const now = new Date("2027-02-10T12:00:00Z");

describe("the logs in this browser", () => {
  it("are only the ones of the account that's signed in", () => {
    const store = browser({
      [chatKey("me", "a")]: talk,
      [drawChatKey("me", "b", false)]: JSON.stringify([[drawn]]),
      [`${sessionKeys("me")}1`]: session("You: mine", "2027-02-09T12:00:00Z"),
      [chatKey("someone", "a")]: talk,
      [chatKey("me2", "a")]: talk,
      [drawChatKey("someone", "b", false)]: JSON.stringify([[drawn]]),
      [`${sessionKeys("someone")}1`]: session("You: theirs", "2027-02-09T12:00:00Z"),
      [`${sessionKeys("me2")}1`]: session("You: theirs", "2027-02-09T12:00:00Z"),
      [chatKey("me", "a", true)]: talk,
      "ctp-work:me:a": "{}",
      theme: "dark",
    });
    const pairs = keptPairs(store, "me");
    const mine = [drawChatKey("me", "b", false), chatKey("me", "a"), `${sessionKeys("me")}1`];
    expect(pairs.map(([key]) => key)).toEqual(mine);
    // Nobody else's words are read, not even to leave them out.
    expect(store.read.sort()).toEqual([...mine].sort());
    expect(readChats(pairs, "me").map(({ kind, itemId }) => [kind, itemId])).toEqual([["drawing", "b"], ["interview", "a"]]);
    expect(readSessions(pairs, "me", now).map(({ text }) => text)).toEqual(["You: mine"]);
    expect([readChats(pairs, "someone"), readSessions(pairs, "someone", now)]).toEqual([[], []]);
  });

  it("leave out what isn't one, what's empty, and sessions that are too old", () => {
    const pairs = keptPairs(browser({ [chatKey("me", "a")]: "{oops", [chatKey("me", "b")]: "[]", [chatKey("me", "")]: talk, [drawChatKey("me", "c", false)]: "[[],[]]", [`${sessionKeys("me")}1`]: "null", [`${sessionKeys("me")}2`]: session("You: old", "2027-01-01T12:00:00Z") }), "me");
    expect([readChats(pairs, "me"), readSessions(pairs, "me", now)]).toEqual([[], []]);
  });

  it("number the drawings of an exercise with more than one", () => {
    const of = (chats: unknown[]) => readChats([[drawChatKey("me", "b", false), JSON.stringify(chats)]], "me").map((log) => log.kind === "drawing" && log.number);
    expect(of([[drawn]])).toEqual([null]);
    expect(of([[], [drawn], [drawn]])).toEqual([2, 3]);
  });

  it("read the way the homework page puts it", () => {
    const [chat] = readChats([[chatKey("me", "a"), JSON.stringify([line(1, "STUCK", "I'm stuck."), line(2, "HINT", "What do you hold first?", 2), line(3, "FEEDBACK", "Keep going.")])]], "me");
    expect(turnsAsText(turnsOf(chat!, "tables"))).toBe(`You\nI'm stuck.\n\nHint 2 of 4: The idea to look at\nWhat do you hold first?\n\nFeedback\nKeep going.\n\n${feedbackNote("")}`);
    const [drawing] = readChats([[drawChatKey("me", "b", false), JSON.stringify([[drawn]])]], "me");
    expect(turnsOf(drawing!, "tables").map(({ who }) => who)).toEqual(["You", "Reply"]);
    expect(turnsOf(drawing!, "tables")[1]!.text).toContain("which tables you want");
    expect(turnsOf(drawing!, "system")[1]!.text).toContain("which pieces your system has");
  });

  it("split a session into turns, and copy them with who said it", () => {
    expect(sessionTurns("…the end of one\n\nYou: Why?\nReally.\n\nAgent: Because.")).toEqual([
      { who: "Session", theirs: false, text: "…the end of one" },
      { who: "You", theirs: true, text: "Why?\nReally.", copied: "You: Why?\nReally." },
      { who: "Agent", theirs: false, text: "Because.", copied: "Agent: Because." },
    ]);
    expect(sessionTurns("Just some text")).toEqual([{ who: "Session", theirs: false, text: "Just some text" }]);
  });
});

describe("the entry to use them in", () => {
  const entry = (week: number, at: string | null, rest: Partial<FeedItem> = {}): FeedItem => ({ itemId: `${week}`, week, title: `Week ${week}`, kind: "ENTRY", state: "not-started", at: at === null ? null : new Date(at), href: `/${week}`, shared: null, ...rest });

  it("is the next one due, then the newest one", () => {
    const past = entry(1, "2027-02-05T12:00:00Z");
    const next = entry(2, "2027-02-12T12:00:00Z");
    const done = entry(3, "2027-02-09T12:00:00Z", { state: "turned-in" });
    expect(currentEntry({ todo: [past, next], items: [done] }, now)?.title).toBe("Week 2");
    expect(currentEntry({ todo: [past], items: [done] }, now)?.title).toBe("Week 3");
    expect(currentEntry({ todo: [entry(4, null, { href: null }), entry(5, null, { kind: "CODE" })], items: [] }, now)).toBeNull();
  });
});

describe("picking turns", () => {
  const turns = turnsToPick("session", sessionTurns("You: Add a search box.\nmy password: hunter2\n\nAgent: Done, and I changed the whole page.\n\nYou: No, only touch the search file."));

  it("shows them the way they'd be saved", () => {
    expect(turns).toEqual([{ who: "You", text: "Add a search box.\nmy password: [hidden]" }, { who: "Agent", text: "Done, and I changed the whole page." }, { who: "You", text: "No, only touch the search file." }]);
    // Without who said what, each part of the text is one.
    expect(turnsToPick("session", sessionTurns("One part.\n\nAnother."))).toEqual([{ who: "Session", text: "One part." }, { who: "Session", text: "Another." }]);
    expect(turnsToPick("interview", [{ who: "Hint 1 of 4", theirs: false, text: "Look at the end." }])).toEqual([{ who: "Interviewer", text: "Look at the end." }]);
  });

  it("finds what's in the entry by its words", () => {
    expect([...pickedOf("session", turns, [{ from: "session", turns: [turns[2]!] }, { from: "interview", turns: [turns[0]!] }])]).toEqual([2]);
  });

  it("sends the end of a long chat, from the start of a turn", () => {
    expect(turnsToSend(turns)).toMatch(/^You: Add a search box[\s\S]+search file\.$/);
    const sent = turnsToSend([...turns, { who: "Agent", text: "a".repeat(39_980) }]);
    expect(sent).toMatch(/^Agent: a+$/);
    expect(turnsToSend([{ who: "Session", text: "b".repeat(50_000) }])).toHaveLength(40_000);
  });

  it("marks the turns of a suggestion, and none when one can't be found", () => {
    expect(suggestedAt("Agent: I changed the whole page.\n\nYou: only touch the search file.", turns)).toEqual([1, 2]);
    expect(suggestedAt("You: Add a search box.\n\n[…]\n\nYou: only touch the search file.", turns)).toEqual([0, 2]);
    expect(suggestedAt("You: I never said this.", turns)).toEqual([]);
    expect(suggestedAt("You: only touch the search file.\n\nAgent: Done", turns)).toEqual([]);
  });

  it("marks text that doesn't say who said what once, also when a suggestion has two parts of it", () => {
    const session = [{ who: "Session" as const, text: "Why is it slow?\nIt reads every row.\nAdd an index then." }, { who: "Session" as const, text: "Done." }];
    expect(suggestedAt("You: Why is it slow?\n\nAgent: It reads every row.\n\nYou: Add an index then.", session)).toEqual([0]);
    expect(suggestedAt("You: Why is it slow?\n\nAgent: Done.", session)).toEqual([0, 1]);
    expect(suggestedAt("Agent: It reads every row.\n\nYou: Why is it slow?", session)).toEqual([]);
  });
});
