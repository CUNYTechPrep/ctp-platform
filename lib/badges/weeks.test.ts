import { describe, expect, it } from "vitest";

import type { HomeworkWeek, Progress } from "../homework/fellow";
import { cellInWords, cellOf as cellOfPieces, pauseNote, semesterInWords, soFar, toWeekCounts } from "./weeks";

const now = new Date("2027-02-20T12:00:00Z");
const cellOf = (all: Progress[], pastDue: boolean) => cellOfPieces(all.map((progress) => ({ progress, pastDue })));
const DUE = ["2027-02-05T20:00:00Z", "2027-02-12T20:00:00Z", "2027-02-19T20:00:00Z", "2027-02-26T20:00:00Z"];
const week = (number: number, homework: Progress[], entry: Progress | null): HomeworkWeek =>
  ({ week: number, due: new Date(DUE[number - 1]!), current: number === 4, waiting: [], items: [...homework.map((progress) => ({ kind: "CODE", progress, title: "A private title", slug: "a" })), ...(entry ? [{ kind: "ENTRY", progress: entry, title: "Entry", slug: "e" }] : [])] }) as unknown as HomeworkWeek;

describe("one week", () => {
  it.each([
    [["turned-in", "turned-in"], true, "on-time", "2 of 2"],
    [["turned-in", "excused"], true, "on-time", "1 of 1"],
    [["turned-in", "turned-in-late"], true, "late", "1 late"],
    [["turned-in-late", "past-due"], true, "missing", "1 missing"],
    [["excused"], true, "excused", "Excused"],
    [["turned-in", "started"], false, "open", "1 of 2"],
  ] as [Progress[], boolean, string, string][])("%j", (all, pastDue, state, words) => {
    const cell = cellOf(all, pastDue)!;
    expect([cell.state, cellInWords(cell)]).toEqual([state, words]);
  });

  it("never says that someone asked to be excused", () => {
    expect(cellOf(["excuse-asked"], true)).toEqual(cellOf(["past-due"], true));
    expect(cellOf(["excuse-asked"], false)).toEqual(cellOf(["not-started"], false));
    expect(cellOf([], true)).toBeNull();
  });
});

describe("a semester", () => {
  const weeks = toWeekCounts([week(1, ["turned-in"], "turned-in"), week(2, ["turned-in-late"], "turned-in"), week(3, ["turned-in"], "turned-in"), week(4, ["started"], "not-started")], now);

  it("goes by a vote's own date, before and after the class", () => {
    const withVote = (votes: Date, progress: Progress) => {
      const one = week(3, ["turned-in"], "turned-in");
      return toWeekCounts([{ ...one, items: [...one.items, { ...one.items[0]!, kind: "PITCH", progress, closes: { pitches: votes, votes } }] }], now)[0]!.homework;
    };
    const [later, earlier] = [new Date("2027-02-22T20:00:00Z"), new Date("2027-02-18T20:00:00Z")];
    expect(withVote(later, "not-started")).toMatchObject({ state: "open", of: 2, done: 1, missing: 0 });
    expect(withVote(earlier, "past-due")).toMatchObject({ state: "missing", missing: 1 });
    expect(withVote(earlier, "excused")).toMatchObject({ state: "on-time", of: 1, missing: 0 });
  });

  it("counts, and has no titles", () => {
    expect(JSON.stringify(weeks)).not.toMatch(/private|title/);
    // How many kudos someone got isn't a measure of anything.
    expect(JSON.stringify(weeks)).not.toMatch(/kudos/i);
    expect(semesterInWords(weeks)).toBe("Everything that's due is turned in, and 1 came in late.");
    expect(semesterInWords([])).toBe("Nothing is turned in or due yet.");
  });

  it("leaves out what's optional", () => {
    const [one] = toWeekCounts([{ ...week(1, ["turned-in"], "turned-in"), items: [...week(1, ["turned-in"], "turned-in").items, { slug: "o", title: "O", kind: "REPO", quiz: false, progress: "not-started", shared: false, interviewPrep: true, optional: true }] }], now);
    expect(cellInWords(one!.homework!)).toBe("1 of 1");
  });

  it("pauses at a late week, and doesn't start again from zero", () => {
    expect(soFar(weeks, "homework")).toBe("2 weeks on time");
    expect(soFar(weeks, "entry")).toBe("3 weeks in a row");
    expect(pauseNote(weeks)).toMatch(/^Something was late or missing in Week 2,/);
    expect(pauseNote(weeks.slice(0, 1))).toBeNull();
  });
});
