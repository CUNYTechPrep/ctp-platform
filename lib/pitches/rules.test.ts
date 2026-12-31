import { describe, expect, it } from "vitest";

import { asksForProject, creditNeedsProject, creditOrder, datesInWords, datesOf, fromColumns, isOpen, isTheirProject, leastRanked, MAX, MOST_RANKED, pickIsGone, pitchSchema, placeInWords, startWith, toColumns, voteProblem, voteSchema, type Picked } from "./rules";

const pitch = { title: " Lost umbrellas ", problem: "They get lost.", audience: "Commuters", canDo: ["Report one", "Find one", "Give one away"], solo: false, lookingFor: "Two people", credit: "NO" };
const problems = (input: object) => (pitchSchema.safeParse(input).error?.issues ?? []).map(({ path, message }) => `${path.join(".")}: ${message}`);

describe("a pitch", () => {
  it("needs every part, and someone to look for unless they build it alone", () => {
    expect(pitchSchema.parse(pitch).title).toBe("Lost umbrellas");
    expect(problems({ ...pitch, title: " ", canDo: ["One", "", "Three"] })).toEqual(["title: Give it a title.", "canDo.1: Write 3 things."]);
    expect(problems({ ...pitch, canDo: ["One", "Two"] })).toEqual(["canDo: Write 3 things."]);
    expect(problems({ ...pitch, lookingFor: "" })).toEqual(["lookingFor: Say who you're looking for, or that you want to build it alone."]);
    expect(pitchSchema.parse({ ...pitch, solo: true })).toMatchObject({ solo: true, lookingFor: "" });
    expect(problems({ ...pitch, credit: null })).toEqual(["credit: Pick one."]);
    expect(problems({ ...pitch, problem: "x".repeat(MAX.problem + 1) })).toHaveLength(1);
  });

  it("starts with what they wrote before, cut between two words", () => {
    expect(startWith("  Short.\n")).toBe("Short.");
    const cut = startWith("word ".repeat(400));
    expect(cut.length).toBeLessThanOrEqual(MAX.problem);
    expect(cut.endsWith("word")).toBe(true);
    expect(startWith("x".repeat(3000)).length).toBeGreaterThanOrEqual(MAX.problem / 2);
  });
});

it("is theirs to do only when they'd use it for class credit", () => {
  expect([{ credit: "YES" }, { credit: "NOT_SURE" }, { credit: "NO" }, { credit: null }, null].map((own) => isTheirProject(own as never))).toEqual([true, false, false, false, false]);
});

describe("a pick that's gone", () => {
  it("is one they have to replace", () => {
    const list: Picked[] = ["choice:b", "choice:c", "prep"];
    expect(pickIsGone(["choice:b", "prep"], list)).toBe(false);
    expect(pickIsGone(["pitch:a", "prep"], list)).toBe(true);
    expect(pickIsGone(["choice:b", null], list)).toBe(true);
    expect(pickIsGone([], list)).toBe(true);
  });
});

describe("a ranking", () => {
  const list: Picked[] = ["pitch:a", "choice:b", "choice:c", "choice:d", "prep"];
  const vote = { picks: ["pitch:a", "choice:b", "prep", "choice:d"] as (Picked | null)[], reason: "Because.", work: ["AI"] as const };

  it("needs four different picks from the list, and a reason", () => {
    expect(voteProblem(vote, list)).toBeNull();
    expect(voteProblem({ ...vote, picks: vote.picks.slice(0, 3) }, list)).toEqual({ field: "picks", message: "Rank at least 4 choices." });
    expect(voteProblem({ ...vote, picks: ["pitch:a", "choice:b", "prep", "pitch:a"] }, list)?.field).toBe("picks");
    for (const gone of ["pitch:gone", null] as const) expect(voteProblem({ ...vote, picks: [gone, ...vote.picks] }, list)?.message).toMatch(/isn't on the list anymore/);
    expect(voteProblem({ ...vote, reason: "" }, list)?.field).toBe("reason");
  });

  it("is all of a shorter list, and has a most", () => {
    expect([leastRanked(list), leastRanked(["prep", "choice:b"]), leastRanked(["prep"])]).toEqual([4, 2, 1]);
    expect(voteProblem({ ...vote, picks: ["choice:b"] }, ["choice:b", "prep"])?.message).toBe("Rank all 2 choices.");
    expect(voteProblem({ ...vote, picks: ["choice:b", "prep"] }, ["choice:b", "prep"])).toBeNull();
    const many = Array.from({ length: MOST_RANKED + 1 }, (_, index): Picked => `choice:${index}`);
    expect(voteProblem({ ...vote, picks: many }, many)?.field).toBe("picks");
    expect(voteProblem({ ...vote, picks: many.slice(1) }, many)).toBeNull();
  });

  it("asks what they want to work on, unless interview prep is what they want most", () => {
    expect(voteProblem({ ...vote, work: [] }, list)?.field).toBe("work");
    expect(voteProblem({ ...vote, picks: ["prep", "pitch:a", "choice:b", "choice:c"], work: [] }, list)).toBeNull();
    expect([asksForProject("prep"), asksForProject("choice:b"), asksForProject(null)]).toEqual([false, true, true]);
  });

  it("flags interview prep next to class credit", () => {
    expect(creditNeedsProject(["choice:b", "prep"], "YES")).toBe(true);
    expect(creditNeedsProject(["choice:b", null], "YES")).toBe(false);
    for (const credit of ["NO", "NOT_SURE", null] as const) expect(creditNeedsProject(["prep"], credit)).toBe(false);
  });

  it("takes only picks that look like one, and puts the kinds of work in order", () => {
    const rest = { picks: ["choice:b"], reason: "", teammates: "", credit: "YES", work: ["AI", "FRONT_END", "AI"] };
    expect(voteSchema.parse(rest).work).toEqual(["FRONT_END", "AI"]);
    // Nobody is asked who they'd like on their team anymore. A page from before still sends it.
    const { teammates: _gone, ...asked } = rest;
    expect(voteSchema.parse(asked)).not.toHaveProperty("teammates");
    for (const wrong of [{ picks: ["b"] }, { picks: ["team:b"] }, { picks: ["prep:b"] }, { picks: [null] }, { picks: [] }, { credit: "MAYBE" }]) expect(voteSchema.safeParse({ ...rest, ...wrong }).success).toBe(false);
  });

  it("says a place in words", () => {
    expect([1, 3, 10, 11].map(placeInWords)).toEqual(["first", "third", "tenth", "11th"]);
  });

  it("goes into its columns and back", () => {
    for (const pick of ["pitch:a", "choice:b", "prep", null] as const) {
      const { pitchId, choiceId, prep } = toColumns(pick);
      expect(fromColumns(pitchId, choiceId, prep)).toBe(pick);
    }
  });
});

it("closes at the section's own dates, or else with the next class", () => {
  const [a, b, next] = ["2027-02-01T22:00:00Z", "2027-02-03T22:00:00Z", "2027-02-05T20:00:00Z"].map((at) => new Date(at)) as [Date, Date, Date];
  expect(datesOf({ pitchesDueAt: a, votesDueAt: b }, next)).toEqual({ pitches: a, votes: b });
  expect(datesOf(null, next)).toEqual({ pitches: next, votes: next });
  expect(isOpen(a, new Date(a.getTime() - 1))).toBe(true);
  expect(isOpen(a, a)).toBe(false);
  expect(isOpen(null, b)).toBe(true);
});

it("says both dates, in New York time", () => {
  const [pitches, votes] = [new Date("2027-02-05T22:00:00Z"), new Date("2027-02-07T22:00:00Z")];
  const on = (now: string, dates = { pitches, votes } as Parameters<typeof datesInWords>[0]) => datesInWords(dates, new Date(now));
  expect(on("2027-02-03T15:00:00Z")).toBe("Pitches close Friday at 5:00 PM. Rankings close Sunday at 5:00 PM.");
  // A day on its own could be another week's.
  expect(on("2027-01-20T15:00:00Z")).toBe("Pitches close Friday, February 5 at 5:00 PM. Rankings close Sunday, February 7 at 5:00 PM.");
  expect(on("2027-02-05T22:00:00Z")).toBe("Pitches closed Friday, February 5 at 5:00 PM. Rankings close Sunday at 5:00 PM.");
  expect(on("2027-02-07T22:00:00Z")).toBe("Pitches closed Friday, February 5 at 5:00 PM. Rankings closed Sunday, February 7 at 5:00 PM.");
  expect(on("2027-02-03T15:00:00Z", { pitches: votes, votes })).toBe("Pitches and rankings close Sunday at 5:00 PM.");
  expect(on("2027-02-03T15:00:00Z", { pitches: null, votes: null })).toBe("Pitches and rankings close when the next class starts, which has no date yet.");
});

it("puts whoever needs class credit first, and whoever doesn't last", () => {
  expect(["NO" as const, null, "YES" as const, "NOT_SURE" as const].sort((x, y) => creditOrder(x) - creditOrder(y))).toEqual(["YES", null, "NOT_SURE", "NO"]);
});
