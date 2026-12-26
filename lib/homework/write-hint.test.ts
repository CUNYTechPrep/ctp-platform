import { describe, expect, it, vi } from "vitest";

import type { AskRouter, RouterAnswer } from "../ai/classroom-router";
import { NO_CLAIMS } from "./entry";
import { hintMessages, writeHint, type HintQuestion } from "./write-hint";

const question: HintQuestion = {
  tier: 2,
  prompt: "Find the longest name.",
  map: null,
  work: { body: "", claims: NO_CLAIMS, language: "python", drafts: { python: "longest = 0" }, answers: [] },
  earlier: ["What does longest hold?"],
  notes: { neverSay: ["compare lengths"], interview: null, hints: [1, 2, 3, 4].map((tier) => ({ tier, note: `note ${tier}`, writtenHint: `Written ${tier}?` })) },
};
const says = (hint: unknown): RouterAnswer => ({ ok: true, json: { hint }, tokensIn: 100, tokensOut: 10 });
const router = (...answers: RouterAnswer[]) => vi.fn<AskRouter>(async () => answers.shift()!);
const down: RouterAnswer = { ok: false, reason: "unavailable", tokensIn: 0, tokensOut: 0 };

describe("writeHint", () => {
  it("gives the written one with no router, or when it's down, without asking twice", async () => {
    expect(await writeHint(null, question)).toEqual({ text: "Written 2?", source: "WRITTEN", tokensIn: 0, tokensOut: 0, tokensCached: 0, tokensStored: 0 });
    const ask = router(down);
    expect(await writeHint(ask, question)).toMatchObject({ source: "WRITTEN" });
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it("gives Haiku's when it passes", async () => {
    expect(await writeHint(router(says(" What is it called? ")), question)).toEqual({ text: "What is it called?", source: "HAIKU", tokensIn: 100, tokensOut: 10, tokensCached: null, tokensStored: null });
  });

  it.each([["a never-say phrase", "Could you Compare Lengths?"], ["code", "Try?\n```\nx\n```"], ["a line of code", "What if longest = names[0] came first?"], ["a return", "What happens for an empty list?\nreturn 0"], ["no question", "Look again."], ["nothing", null]])("asks once more after %s, and says why", async (_name, bad) => {
    const ask = router(says(bad), says("Which name is first?"));
    expect(await writeHint(ask, question)).toEqual({ text: "Which name is first?", source: "HAIKU", tokensIn: 200, tokensOut: 20, tokensCached: null, tokensStored: null });
    expect(ask.mock.calls[1]![0].messages.at(-1)!.content).toContain("can't be shown");
    expect(await writeHint(router(says(bad), says(bad)), question)).toMatchObject({ text: "Written 2?", source: "WRITTEN", tokensIn: 200 });
  });
});

it("lets a hint talk about what is returned", async () => {
  const text = "What would it return for one name?\nReturn to your first line and read it out loud.";
  expect(await writeHint(router(says(text)), question)).toMatchObject({ text, source: "HAIKU" });
});

it("tells Haiku about this hint only, and keeps the work out of the rules", () => {
  const [system, user] = hintMessages(question);
  expect(system!.content).toContain("note 2");
  expect(system!.content).toContain("What does longest hold?");
  for (const hidden of ["note 3", "note 1", "Written 2?", "longest = 0"]) expect(system!.content).not.toContain(hidden);
  expect(user!.content).toBe("<work>\nlongest = 0\n</work>");
});

it("keeps everything about one fellow out of the part that's the same for all of them", () => {
  const fixed = (some: Partial<HintQuestion>) => (hintMessages({ ...question, ...some })[0] as { fixed?: string }).fixed!;
  expect(fixed({})).toContain(question.prompt);
  expect(fixed({ tier: 3, earlier: ["An earlier hint"], work: { ...question.work, language: "typescript" } })).toBe(fixed({}));
  expect(hintMessages(question)[0]!.content.startsWith(fixed({}))).toBe(true);
});
