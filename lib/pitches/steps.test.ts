import { describe, expect, it } from "vitest";

import { PREP, type Picked } from "./rules";
import { addPick, howManyToRank, isAStep, optionsOf, rankAgain, stepHref, stepsOfBar, type Flow } from "./steps";

const flow: Flow = { week: 1, slug: "project-pitches", inSection: "" };
const START = "/homework/week/1/project-pitches";
const list: Picked[] = ["pitch:a", "choice:b", "choice:c", "choice:d", "prep"];

describe("the addresses of the steps", () => {
  it("start with the page of the homework, and keep the section that staff picked", () => {
    expect((["pitch", "read", "rank", "about-you"] as const).map((step) => stepHref(flow, step))).toEqual([START, `${START}/read`, `${START}/rank`, `${START}/about-you`]);
    expect(stepHref(flow, "read", "pitch:a")).toBe(`${START}/read?show=pitch%3Aa`);
    expect(stepHref({ ...flow, inSection: "?section=friday" }, "pitch")).toBe(`${START}?section=friday`);
    expect(stepHref({ ...flow, inSection: "?section=friday" }, "read", "prep")).toBe(`${START}/read?section=friday&show=prep`);
  });

  it("are the only pages that have what they filled in", () => {
    const is = (path: string) => isAStep(flow, new URL(path, "https://ctp.example"));
    expect([START, `${START}/rank`, `${START}/read?show=prep`].map(is)).toEqual([true, true, true]);
    expect(["/homework?week=1", `${START}-two`, "/homework/week/2/project-pitches/rank"].map(is)).toEqual([false, false, false]);
  });
});

describe("the line in the bar", () => {
  const along = { ranks: true, ranked: false, turnedIn: false, looking: false };
  const line = (...rest: [Parameters<typeof stepsOfBar>[1], Parameters<typeof stepsOfBar>[2]]) => stepsOfBar(flow, ...rest).map(({ text, is, href }) => `${text} ${is}${href ? "" : " plain"}`);

  it("has the questions as a link once the ranking is long enough", () => {
    expect(line("read", along)).toEqual(["Pitch done", "Read here", "Rank ahead", "About you ahead plain", "Your team ahead plain"]);
    expect(line("read", { ...along, ranked: true })).toEqual(["Pitch done", "Read here", "Rank ahead", "About you ahead", "Your team ahead plain"]);
    expect(line("about-you", { ...along, ranked: true })).toEqual(["Pitch done", "Read done", "Rank done", "About you here", "Your team ahead plain"]);
    // They have the address of the questions, and didn't rank yet.
    expect(line("about-you", along)).toEqual(["Pitch done", "Read done", "Rank ahead", "About you here", "Your team ahead plain"]);
  });

  it("is done once it's turned in, wherever they look", () => {
    expect(line("pitch", { ...along, ranked: true, turnedIn: true })).toEqual(["Pitch here", "Read done", "Rank done", "About you done", "Your team ahead plain"]);
  });

  it("leaves out what isn't for them", () => {
    expect(line("pitch", { ...along, ranks: false })).toEqual(["Pitch here", "Read ahead", "Your team ahead plain"]);
    expect(line("read", { ...along, ranks: false, looking: true })).toEqual(["Pitch done", "Read here"]);
  });
});

it("has their own pitch, the others, the instructor's list and interview prep, in that order", () => {
  const words = { title: "Idea", problem: "It's slow.", audience: "Everyone", canDo: ["One", "Two", "Three"], solo: true, lookingFor: "" };
  const options = optionsOf({ own: { ...words, id: "mine", credit: "NO", updatedAt: "" }, others: [{ ...words, id: "a", by: "Ana Lima", changed: true }], lines: [{ id: "b", title: "Garden map", about: "Maps." }], prepAbout: "Mock interviews." });
  expect(options.map(({ key, name, by, alone, about, changed }) => [key, name, by, alone, about, changed])).toEqual([
    ["pitch:mine", "Idea, your pitch", "Your own pitch", false, "", false],
    ["pitch:a", "Idea, by Ana Lima", "Pitched by Ana Lima", true, "", true],
    ["choice:b", "Garden map", null, false, "Maps.", false],
    ["prep", PREP.title, null, false, "Mock interviews.", false],
  ]);
});

it("adds a choice at the end, or in the place that's empty", () => {
  expect(addPick([], "prep", list)).toEqual({ picks: ["prep"], place: 1 });
  expect(addPick(["pitch:a", "choice:b"], "prep", list)).toEqual({ picks: ["pitch:a", "choice:b", "prep"], place: 3 });
  for (const gone of [null, "pitch:gone"] as const) expect(addPick(["pitch:a", gone, "choice:b"], "prep", list)).toEqual({ picks: ["pitch:a", "prep", "choice:b"], place: 2 });
});

it("says how many to rank, also when the list is short", () => {
  expect([list, list.slice(0, 4), list.slice(0, 1)].map(howManyToRank)).toEqual(["Rank at least four choices.", "Rank all four choices.", "There's one choice to rank."]);
});

it("says why they have to rank again, only when they turned one in", () => {
  expect(rankAgain(null, list)).toBeNull();
  expect(rankAgain(["pitch:a", "choice:b", "choice:c", "prep"], list)).toBeNull();
  expect(rankAgain(["pitch:a", null, "choice:c", "prep"], list)).toMatch(/^Something you ranked isn't on the list anymore\./);
  expect(rankAgain(["pitch:a", "prep"], list)).toMatch(/^The list is longer now\. Rank at least 4,/);
});
