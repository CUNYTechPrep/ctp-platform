import { expect, it } from "vitest";

import type { Claim } from "../homework/entry";
import { changeInWords, hasNew, newIn, newWords } from "./new-words";

const marked = (before: string, now: string) =>
  newWords(before, now)
    .map(({ text, isNew }) => (isNew ? `[${text}]` : text))
    .join("");

it.each([
  ["added at the end", "I reviewed it.", "I reviewed it. I caught a bug.", "I reviewed it. [I caught a bug.]"],
  ["added in the middle", "I reviewed it.", "I carefully reviewed it.", "I [carefully] reviewed it."],
  ["changed in two places", "a b c d e", "a x c d y e", "a [x] c d [y] e"],
  ["all new", "", "I reviewed it.", "[I reviewed it.]"],
  ["only taken out", "I really reviewed it.", "I reviewed it.", "I reviewed it."],
  ["only spaces and lines", "I reviewed it. Twice.", "I reviewed it.\n\nTwice. ", "I reviewed it.\n\nTwice. "],
  ["nothing left", "I reviewed it.", "", ""],
])("marks what's new: %s", (_, before, now, said) => {
  expect(marked(before, now)).toBe(said);
});

it("never loses or adds a letter, however the two differ", () => {
  const some = ["the", "bug", "test", "\n", "review", "it.", "it"];
  const text = (seed: number) => Array.from({ length: 40 }, (_, at) => some[(seed * (at + 3) + at * at) % some.length]).join(" ");
  expect(new Set(Array.from({ length: some.length }, (_, seed) => text(seed))).size).toBe(some.length);
  for (let seed = 1; seed < 30; seed += 1) expect(newWords(text(seed), text(seed + 1)).map((piece) => piece.text).join("")).toBe(text(seed + 1));
});

it("stays quick with as many words as a claim can have", () => {
  const long = (start: number) => Array.from({ length: 5_000 }, (_, at) => `${start + at}`).join(" ");
  const from = performance.now();
  expect(newWords(long(0), long(9_000))).toEqual([{ text: long(9_000), isNew: true }]);
  expect(performance.now() - from).toBeLessThan(1_000);
});

const claim = (more: Partial<Claim>): Claim => ({ text: "I reviewed it.", link: "https://example.com/pull/14", ...more });
const turns = (text: string): NonNullable<Claim["picked"]>[number] => ({ from: "session", turns: [{ who: "You", text }] });

it("says when the link or the turns are new, and not when they're gone", () => {
  const before = claim({ picked: [turns("one")] });
  expect(newIn(before, claim({ link: "https://example.com/pull/15", picked: [turns("one"), turns("two")] }))).toMatchObject({ link: true, picked: [false, true] });
  expect(hasNew(before, claim({ link: "", picked: [] }))).toBe(false);
  // The same turns, with something left out between them.
  const [one] = before.picked!;
  expect(hasNew(before, claim({ picked: [{ ...one!, turns: [{ ...one!.turns[0]!, gap: true }] }] }))).toBe(true);
  expect(hasNew(before, before)).toBe(false);
});

it("says what happened since the last answer", () => {
  const day = () => "Tuesday, March 9";
  const round = { claim: claim({}), accepted: false, level: null, resentAt: "2027-03-09T15:00:00.000Z" } as const;
  const now = claim({ text: "I reviewed it. I caught a bug." });
  expect(changeInWords(round, now, day)).toBe("Sent again on Tuesday, March 9. What's new is underlined.");
  expect(changeInWords({ ...round, accepted: true, level: 2, resentAt: null }, claim({ text: "I reviewed" }), day)).toBe("Changed after the last answer. It was accepted for FE2 before that. Something was taken out, and nothing is new.");
  expect(changeInWords(round, claim({ text: "I reviewed it.\n" }), day)).toBe("Sent again on Tuesday, March 9. Only spaces or lines changed.");
  const [one, two] = [turns("one"), turns("two")];
  expect(changeInWords({ ...round, claim: claim({ picked: [one, two] }) }, claim({ picked: [two, one] }), day)).toBe("Sent again on Tuesday, March 9. Nothing is new. The turns from chats are in another order.");
  expect(changeInWords({ ...round, claim: claim({ picked: [one, two] }) }, claim({ picked: [two] }), day)).toMatch(/Something was taken out, and nothing is new\.$/);
  expect(changeInWords({ ...round, claim: null }, now, day)).toMatch(/didn't keep what it said before/);
});
