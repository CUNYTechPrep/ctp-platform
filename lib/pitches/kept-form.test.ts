import { describe, expect, it } from "vitest";

import { dropOldForms, formKeeper, formKey, pitchBoxes, readForm, sameWords, voteBoxes } from "./kept-form";

function store(refuses = false) {
  const all = new Map<string, string>();
  return { getItem: (key: string) => all.get(key) ?? null, setItem: (key: string, value: string) => { if (refuses) throw new Error("full"); all.set(key, value); }, removeItem: (key: string) => void all.delete(key), key: (index: number) => [...all.keys()][index] ?? null, get length() { return all.size; } };
}
const now = new Date("2027-02-01T12:00:00Z");
const boxes = { title: "Half a", problem: "", audience: "", canDo: ["", "", ""], solo: false, lookingFor: "", credit: null };
const kept = { at: "2027-01-30T12:00:00.000Z", from: null, until: "2027-02-03T22:00:00.000Z", boxes };

describe("what's kept of a form", () => {
  it("comes back as it was, for one account and one part", () => {
    const [browser, key] = [store(), formKey("maya", "projects", "pitch")];
    formKeeper(key, () => browser).keep(kept);
    expect(readForm(formKeeper(key, () => browser).read(), pitchBoxes, now)).toEqual(kept);
    for (const other of [formKey("bo", "projects", "pitch"), formKey("maya", "projects", "vote")]) expect(formKeeper(other, () => browser).read()).toBeNull();
    const vote = { picks: ["pitch:a", null], reason: "", work: ["AI"], credit: null };
    expect(readForm(JSON.stringify({ ...kept, boxes: vote }), voteBoxes, now)?.boxes).toEqual(vote);
    // From when the form still asked who they'd like on their team. The rest comes back, and it counts as the same.
    const before = readForm(JSON.stringify({ ...kept, boxes: { picks: vote.picks, reason: "", teammates: "Ana", work: ["AI"], credit: null } }), voteBoxes, now)?.boxes;
    expect(before).toEqual(vote);
    expect(sameWords(before, vote)).toBe(true);
  });

  it("is nothing when it's too old, or anything else", () => {
    for (const stored of [null, "{", "[]", JSON.stringify({ ...kept, boxes: { title: 1 } }), JSON.stringify({ ...kept, at: "2026-12-30T12:00:00.000Z" })]) expect(readForm(stored, pitchBoxes, now)).toBeNull();
  });

  it("is deleted for everyone once it's too old, can't be read, or rankings closed", () => {
    const vote = { picks: [], reason: "Mine", work: [], credit: null };
    const all: Record<string, string> = {
      [formKey("maya", "projects", "pitch")]: JSON.stringify(kept),
      [formKey("bo", "projects", "vote")]: JSON.stringify({ ...kept, boxes: vote }),
      [formKey("maya", "undated", "pitch")]: JSON.stringify({ ...kept, until: null }),
      [formKey("maya", "undated", "vote")]: JSON.stringify({ ...kept, at: "2026-12-30T12:00:00.000Z", until: null, boxes: vote }),
      [formKey("maya", "broken", "vote")]: "{",
      "ctp-pitch:old": JSON.stringify(kept),
      "ctp-work:maya:projects": "theirs",
    };
    const left = (at: string, here?: { userId: string; itemId: string; open: boolean }) => {
      const browser = store();
      for (const [key, value] of Object.entries(all)) browser.setItem(key, value);
      dropOldForms(browser, new Date(at), here);
      return Object.keys(all).filter((key) => browser.getItem(key) !== null);
    };
    const [pitch, theirVote, undated, , , , work] = Object.keys(all);
    expect(left("2027-02-03T21:59:00Z")).toEqual([pitch, theirVote, undated, work]);
    expect(left("2027-02-03T22:00:00Z")).toEqual([undated, work]);
    // The page knows better for whoever is signed in, also when votes stay open longer, or close without a date.
    expect(left("2027-02-04T12:00:00Z", { userId: "maya", itemId: "projects", open: true })).toEqual([pitch, undated, work]);
    expect(left("2027-02-01T12:00:00Z", { userId: "maya", itemId: "projects", open: false })).toEqual([theirVote, undated, work]);
    expect(left("2027-02-01T12:00:00Z", { userId: "maya", itemId: "undated", open: false })).toEqual([pitch, theirVote, work]);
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

  it("stays for as long as the tab is open in a browser that refuses", () => {
    const [browser, key] = [store(true), formKey("maya", "refused", "vote")];
    formKeeper(key, () => browser).keep(kept);
    expect(browser.length).toBe(0);
    // The next step reads it with a keeper of its own. Nobody else's page does.
    const next = formKeeper(key, () => browser);
    expect(readForm(next.read(), pitchBoxes, now)).toEqual(kept);
    expect(formKeeper(formKey("bo", "refused", "vote"), () => browser).read()).toBeNull();
    next.drop();
    expect(formKeeper(key, () => browser).read()).toBeNull();
  });

  it("is the newest one, also when the browser was full by then", () => {
    let full = false;
    const [browser, key] = [store(), formKey("maya", "full", "pitch")];
    const setItem = browser.setItem;
    browser.setItem = (name, value) => { if (full) throw new Error("full"); setItem(name, value); };
    formKeeper(key, () => browser).keep(kept);
    full = true;
    const newer = { ...kept, boxes: { ...boxes, title: "Newer" } };
    formKeeper(key, () => browser).keep(newer);
    expect(readForm(formKeeper(key, () => browser).read(), pitchBoxes, now)).toEqual(newer);
    full = false;
    formKeeper(key, () => browser).keep(kept);
    expect(readForm(formKeeper(key, () => browser).read(), pitchBoxes, now)).toEqual(kept);
  });

  it("doesn't count spaces around words as a change", () => {
    expect(sameWords({ ...boxes, title: " Half a " }, boxes)).toBe(true);
    expect(sameWords({ ...boxes, title: "Half b" }, boxes)).toBe(false);
  });
});
