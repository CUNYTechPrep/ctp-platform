import { describe, expect, it, vi } from "vitest";

import type { AskRouter, RouterAnswer } from "../ai/classroom-router";
import { NO_CLAIMS } from "./entry";
import { feedbackNote, type ChatLine } from "./interview-state";
import { feedbackProblems } from "./reply-rules";
import { writeFeedback, type FeedbackQuestion } from "./write-feedback";

const messages: ChatLine[] = ["I'd keep the longest one so far", "Each name gets one look, so it's quick", "ok"].map((text, index) => ({ position: index * 2 + 1, kind: "MESSAGE", text, tier: null }));
const question: FeedbackQuestion = {
  prompt: "Find the longest name.",
  map: null,
  work: { body: "", claims: NO_CLAIMS, language: "python", drafts: { python: "longest = None\nfor name in names:" }, answers: [] },
  notes: { neverSay: ["compare lengths"], hints: [], interview: { facts: [{ question: "Can it be empty?", answer: "Yes." }], theirsToDecide: ["Ties"], closingNote: "CLOSING NOTE", closingQuestions: ["One?", "Two?"] } },
  lines: messages,
  tests: { passed: 2, total: 5 },
};
const NOTE = "You name what you're holding, so someone can follow you.";
const point = (quote: string, note = NOTE) => ({ quote, note });
const part = (quote: string) => ({ keep: point(quote), next: point(quote) });
const good = { work: part("longest = None"), communication: part("one look") };
const says = (json: object): RouterAnswer => ({ ok: true, json, tokensIn: 900, tokensOut: 200 });
const down: RouterAnswer = { ok: false, reason: "unavailable", tokensIn: 0, tokensOut: 0 };
const router = (...answers: RouterAnswer[]) => vi.fn<AskRouter>(async () => answers.shift()!);

describe("writeFeedback", () => {
  it("puts one thing to keep and one to look at again in each part, with their own words", async () => {
    expect(await writeFeedback(router(says(good)), question)).toEqual({
      text: `Your work\n2 of 5 tests pass.\nKeep: “longest = None”\n${NOTE}\nLook again at: “longest = None”\n${NOTE}\n\nHow you talked it through\nKeep: “one look”\n${NOTE}\nNext time: “one look”\n${NOTE}`,
      source: "HAIKU",
      tokensIn: 900,
      tokensOut: 200,
      tokensCached: null,
      tokensStored: null,
    });
  });

  it("finds a quote that goes over two lines, or that came back in quote marks", async () => {
    const said = await writeFeedback(router(says({ ...good, work: part("“longest = None\n for name in names:”") })), question);
    expect(said.text).toContain("Keep: “longest = None for name in names:”");
    expect(feedbackNote(said.text)).toMatch(/^AI wrote this, and it can be wrong\. It's practice/);
  });

  it("shows a quote the way they typed it, and a note as one piece", async () => {
    const work = { ...question.work, drafts: { python: 'names = ["Ana  Maria"]' } };
    const { text } = await writeFeedback(router(says({ ...good, work: { keep: point('["Ana Maria"]', "One line.\n\nAnd another one."), next: point("names") } })), { ...question, work });
    expect(text).toContain('Keep: “["Ana  Maria"]”\nOne line. And another one.\nLook again at');
  });

  it("only takes what they wrote in a drawing as a quote, not our words around it", async () => {
    const node = { id: "a", type: "box", position: { x: 0, y: 0 }, data: { kind: "box", label: "Pickup queue" } };
    const work = { ...question.work, language: null, answers: [{ title: "", explanation: "It waits here.", diagram: { nodes: [node], edges: [] } }] } as unknown as FeedbackQuestion["work"];
    const ask = router(says({ ...good, work: part("Diagram 1") }), says({ ...good, work: part("Pickup queue") }));
    expect((await writeFeedback(ask, { ...question, work })).text).toContain("Keep: “Pickup queue”");
    expect(ask).toHaveBeenCalledTimes(2);
    // It's told which words are theirs, and which quote was wrong.
    expect(ask.mock.calls[0]![0].messages[1]!.content).toContain("<quotes>\nIt waits here.\nPickup queue\n</quotes>");
    expect(ask.mock.calls[1]![0].messages.at(-1)!.content).toContain('"Diagram 1" isn\'t what they wrote');
  });

  it("only counts quotes from their messages as talk", async () => {
    const ask = router(says({ ...good, communication: part("longest = None") }), says(good));
    expect((await writeFeedback(ask, question)).source).toBe("HAIKU");
    expect(ask).toHaveBeenCalledTimes(2);
    expect(ask.mock.calls[1]![0].messages.at(-1)!.content).toContain("word for word");
  });

  it("makes up nothing about the talk when they hardly wrote", async () => {
    const ask = router(says({ work: good.work }));
    const { text } = await writeFeedback(ask, { ...question, lines: messages.slice(1) });
    expect(text).toContain("There isn't enough of your chat here");
    expect(ask.mock.calls[0]![0].reply.schema).toMatchObject({ required: ["work"] });
  });

  it("gives them questions to ask themselves when Haiku is out, or twice writes something we can't show", async () => {
    const bad = says({ ...good, work: { keep: point("made up"), next: point("made up") } });
    for (const ask of [null, router(down), router(bad, bad)]) {
      const { text, source } = await writeFeedback(ask, question);
      expect(source).toBe("WRITTEN");
      expect(text).toContain("2 of 5 tests pass.");
      expect(text).toContain("Did you ask before you built?");
      expect(feedbackNote(text)).toMatch(/^No AI wrote this\..*nobody else sees it unless you share it/);
    }
  });

  it("says when the tests haven't run, and nothing about tests for a drawing", async () => {
    expect((await writeFeedback(null, { ...question, tests: null })).text).toContain("You haven't run the tests since your last change.");
    expect((await writeFeedback(null, { ...question, tests: null, work: { ...question.work, language: null, body: "One table" } })).text).not.toContain("tests");
  });
});

it.each([
  ["a grade", "That's a strong 8/10 for this one."],
  ["a grade", "I'd grade this well."],
  ["a letter grade", "I would give you an A+ for this."],
  ["a letter grade without a sign", "This would earn an A in class."],
  ["a verdict", "Your solution is correct."],
  ["how they sound", "You sound nervous when you explain."],
  ["how they sound", "Watch your grammar here."],
  ["how the tests went", "All five tests pass now."],
  ["how the tests went", "This passes every test."],
  ["a phrase from the list", "Next time, compare lengths."],
  ["code", "Write longest = name here."],
])("doesn't show %s", (_name, note) => {
  expect(feedbackProblems({ keep: point("one look"), next: point("one look", note) }, ["one look"], ["compare lengths"])).toHaveLength(1);
});
