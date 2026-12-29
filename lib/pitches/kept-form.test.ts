import { describe, expect, it } from "vitest";

import { formKeeper, formKey, pitchBoxes, readForm, sameWords, voteBoxes } from "./kept-form";

function store(refuses = false) {
  const all = new Map<string, string>();
  return { getItem: (key: string) => all.get(key) ?? null, setItem: (key: string, value: string) => { if (refuses) throw new Error("full"); all.set(key, value); }, removeItem: (key: string) => void all.delete(key), key: (index: number) => [...all.keys()][index] ?? null, get length() { return all.size; } };
}
const now = new Date("2027-02-01T12:00:00Z");
const boxes = { title: "Half a", problem: "", audience: "", canDo: ["", "", ""], solo: false, lookingFor: "" };
const kept = { at: "2027-01-30T12:00:00.000Z", from: null, boxes };

describe("what's kept of a form", () => {
  it("comes back as it was, for one account and one part", () => {
    const [browser, key] = [store(), formKey("maya", "projects", "pitch")];
    formKeeper(key, () => browser).keep(kept);
    expect(readForm(formKeeper(key, () => browser).read(), pitchBoxes, now)).toEqual(kept);
    for (const other of [formKey("bo", "projects", "pitch"), formKey("maya", "projects", "vote")]) expect(formKeeper(other, () => browser).read()).toBeNull();
    const vote = { first: "pitch:a", second: null, reason: "", teammates: "", work: ["AI"], credit: null };
    expect(readForm(JSON.stringify({ ...kept, boxes: vote }), voteBoxes, now)?.boxes).toEqual(vote);
  });

  it("is nothing when it's too old, or anything else", () => {
    for (const stored of [null, "{", "[]", JSON.stringify({ ...kept, boxes: { title: 1 } }), JSON.stringify({ ...kept, at: "2026-12-30T12:00:00.000Z" })]) expect(readForm(stored, pitchBoxes, now)).toBeNull();
  });

  it("goes once it's saved, and stays when another tab wrote something newer", () => {
    const [browser, key] = [store(), formKey("maya", "projects", "pitch")];
    const [mine, theirs] = [formKeeper(key, () => browser), formKeeper(key, () => browser)];
    mine.keep(kept);
    theirs.keep({ ...kept, boxes: { ...boxes, title: "Theirs" } });
    mine.drop();
    expect(browser.length).toBe(1);
    theirs.drop();
    expect(browser.length).toBe(0);
  });

  it("does nothing in a browser that refuses", () => {
    const keeper = formKeeper("x", () => store(true));
    keeper.keep(kept);
    expect(keeper.read()).toBeNull();
  });

  it("doesn't count spaces around words as a change", () => {
    expect(sameWords({ ...boxes, title: " Half a " }, boxes)).toBe(true);
    expect(sameWords({ ...boxes, title: "Half b" }, boxes)).toBe(false);
  });
});
