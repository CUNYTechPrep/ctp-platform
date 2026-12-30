import { describe, expect, it } from "vitest";

import { draftKey, dropOldDrafts, readDraft } from "./drafts";
import { forgetDrafts, hasDrafts } from "./forget-drafts";
import { mostWorried, noteSchema, worriesByWeek } from "./notes";

describe("a note", () => {
  const note = { teamId: "t", week: 3, worry: 2, text: " Good ", followUp: "", seen: null };
  it("needs a number from 1 to 5 and why", () => {
    expect(noteSchema.parse(note).text).toBe("Good");
    for (const wrong of [{ worry: 0 }, { worry: 6 }, { worry: 2.5 }, { worry: null }, { text: "  " }]) expect(noteSchema.safeParse({ ...note, ...wrong }).success).toBe(false);
  });
});

it("shows both numbers of a week, and averages nothing", () => {
  expect(worriesByWeek([{ week: 4, worry: 5 }, { week: 3, worry: 2 }, { week: 4, worry: 2 }, { week: 4, worry: 5 }])).toEqual([{ week: 3, worries: [2] }, { week: 4, worries: [2, 5] }]);
});

it("puts the highest number first, and a team without a note last", () => {
  const team = (name: string, ...worries: (1 | 2 | 3 | 4 | 5)[]) => ({ name, notes: worries.map((worry) => ({ worry })) });
  expect(mostWorried([team("A"), team("B", 1), team("D", 1, 4), team("C", 4)]).map(({ name }) => name)).toEqual(["C", "D", "B", "A"]);
});

describe("what a browser keeps", () => {
  const storeOf = (all: Record<string, string>) => ({ all, get length() { return Object.keys(all).length; }, key: (at: number) => Object.keys(all)[at] ?? null, getItem: (key: string) => all[key] ?? null, setItem: (key: string, value: string) => void (all[key] = value), removeItem: (key: string) => void delete all[key] });
  const draft = (at: number) => JSON.stringify({ worry: 3, text: "Half a", followUp: "", seen: null, at });
  const DAY = 86_400_000;
  it("goes after a week, and what isn't a draft is never read", () => {
    expect(readDraft(draft(0), 6 * DAY)).toMatchObject({ text: "Half a" });
    expect(readDraft(draft(0), 8 * DAY)).toBeNull();
    for (const other of [null, "no", "{}"]) expect(readDraft(other)).toBeNull();
    const store = storeOf({ [draftKey("u", "t", 1)]: draft(0), [draftKey("u", "t", 2)]: draft(7 * DAY), theme: "dark" });
    dropOldDrafts(store, 8 * DAY);
    expect(Object.keys(store.all)).toEqual([draftKey("u", "t", 2), "theme"]);
  });
  it("is gone when someone signs out, and nothing else is", () => {
    const store = storeOf({ [draftKey("u", "t", 1)]: draft(0), [draftKey("v", "t", 1)]: draft(0), theme: "dark" });
    expect(hasDrafts(() => store)).toBe(true);
    forgetDrafts(() => store);
    expect(hasDrafts(() => store)).toBe(false);
    expect(Object.keys(store.all)).toEqual(["theme"]);
    expect(() => forgetDrafts(() => { throw new Error("refused"); })).not.toThrow();
  });
});
