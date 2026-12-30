import { describe, expect, it } from "vitest";

import { asksForProject, creditNeedsProject, creditOrder, datesInWords, datesOf, fromColumns, isOpen, MAX, pickIsGone, pitchSchema, ranked, startWith, toColumns, voteProblem, voteSchema, type Picked } from "./rules";

const pitch = { title: " Lost umbrellas ", problem: "They get lost.", audience: "Commuters", canDo: ["Report one", "Find one", "Give one away"], solo: false, lookingFor: "Two people" };
const problems = (input: object) => (pitchSchema.safeParse(input).error?.issues ?? []).map(({ path, message }) => `${path.join(".")}: ${message}`);

describe("a pitch", () => {
  it("needs every part, and someone to look for unless they build it alone", () => {
    expect(pitchSchema.parse(pitch).title).toBe("Lost umbrellas");
    expect(problems({ ...pitch, title: " ", canDo: ["One", "", "Three"] })).toEqual(["title: Give it a title.", "canDo.1: Write 3 things."]);
    expect(problems({ ...pitch, canDo: ["One", "Two"] })).toEqual(["canDo: Write 3 things."]);
    expect(problems({ ...pitch, lookingFor: "" })).toEqual(["lookingFor: Say who you're looking for, or that you want to build it alone."]);
    expect(pitchSchema.parse({ ...pitch, solo: true })).toMatchObject({ solo: true, lookingFor: "" });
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

describe("a pick that's gone", () => {
  it("is one they have to replace", () => {
    const list: Picked[] = ["choice:b", "choice:c", "prep"];
    expect(pickIsGone({ first: "choice:b", second: "prep" }, list, false)).toBe(false);
    expect(pickIsGone({ first: "pitch:a", second: "prep" }, list, false)).toBe(true);
    expect(pickIsGone({ first: "choice:b", second: "pitch:a" }, list, false)).toBe(true);
    expect(pickIsGone({ first: "choice:b", second: "pitch:a" }, list, true)).toBe(false);
    // They only have to add one, which is something else.
    expect(pickIsGone({ first: "choice:b", second: null }, list, false)).toBe(false);
  });
});

describe("a vote", () => {
  const list: Picked[] = ["pitch:a", "choice:b", "choice:c"];
  const vote = { first: "pitch:a", second: "choice:b", reason: "Because.", work: ["AI"] } as const;

  it("needs two different picks from the list and a reason", () => {
    expect(voteProblem(vote, list, false)).toBeNull();
    expect(voteProblem({ ...vote, second: null }, list, false)?.field).toBe("second");
    expect(voteProblem({ ...vote, second: "pitch:a" }, list, false)?.field).toBe("second");
    expect(voteProblem({ ...vote, first: "pitch:gone" }, list, false)?.field).toBe("first");
    expect(voteProblem({ ...vote, second: "choice:gone" }, list, false)?.field).toBe("second");
    expect(voteProblem({ ...vote, reason: "" }, list, false)?.field).toBe("reason");
    // With one thing on the list, one is enough.
    expect(voteProblem({ ...vote, second: null }, ["pitch:a"], false)).toBeNull();
  });

  it("is one backup, without a reason if they like, for someone who pitched", () => {
    expect(voteProblem({ ...vote, first: "choice:b", second: null, reason: "" }, list, true)).toBeNull();
    expect(voteProblem(vote, list, true)?.field).toBe("second");
  });

  it("asks what they want to work on, unless interview prep is what they want most", () => {
    const withPrep: Picked[] = [...list, "prep"];
    expect(voteProblem({ ...vote, work: [] }, withPrep, false)?.field).toBe("work");
    expect(voteProblem({ ...vote, second: "prep", work: [] }, withPrep, false)?.field).toBe("work");
    expect(voteProblem({ ...vote, first: "prep", work: [] }, withPrep, false)).toBeNull();
    expect(voteProblem({ ...vote, first: "prep", second: "prep" }, withPrep, false)?.field).toBe("second");
    // Their own pitch is what they want most then.
    expect(voteProblem({ ...vote, first: "prep", second: null, work: [] }, withPrep, true)?.field).toBe("work");
    expect([asksForProject("prep", false), asksForProject("prep", true), asksForProject("choice:b", false), asksForProject(null, false)]).toEqual([false, true, true, true]);
  });

  it("flags interview prep next to class credit, as a first or a second choice", () => {
    expect(creditNeedsProject(["prep", "choice:b"], "YES")).toBe(true);
    expect(creditNeedsProject(["choice:b", "prep"], "YES")).toBe(true);
    expect(creditNeedsProject(["choice:b", null], "YES")).toBe(false);
    for (const credit of ["NO", "NOT_SURE", null] as const) expect(creditNeedsProject(["prep", null], credit)).toBe(false);
  });

  it("takes only picks that look like one, and puts the kinds of work in order", () => {
    const rest = { reason: "", teammates: "", credit: "YES" };
    expect(voteSchema.parse({ ...rest, first: "choice:b", second: null, work: ["AI", "FRONT_END", "AI"] }).work).toEqual(["FRONT_END", "AI"]);
    for (const wrong of [{ first: "b" }, { first: "team:b" }, { first: "prep:b" }, { credit: "MAYBE" }]) expect(voteSchema.safeParse({ ...rest, first: "choice:b", second: null, work: ["AI"], ...wrong }).success).toBe(false);
  });

  it("comes after their own pitch, and moves up without it", () => {
    const saved = { first: "choice:b", second: "choice:c" } as const;
    expect(ranked("pitch:mine", saved)).toEqual(["pitch:mine", "choice:b"]);
    expect(ranked(null, saved)).toEqual(["choice:b", "choice:c"]);
    expect(ranked("pitch:mine", null)).toEqual(["pitch:mine", null]);
    expect(ranked(null, null)).toEqual([null, null]);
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
  expect(on("2027-02-03T15:00:00Z")).toBe("Pitches close Friday at 5:00 PM. Votes close Sunday at 5:00 PM.");
  // A day on its own could be another week's.
  expect(on("2027-01-20T15:00:00Z")).toBe("Pitches close Friday, February 5 at 5:00 PM. Votes close Sunday, February 7 at 5:00 PM.");
  expect(on("2027-02-05T22:00:00Z")).toBe("Pitches closed Friday, February 5 at 5:00 PM. Votes close Sunday at 5:00 PM.");
  expect(on("2027-02-07T22:00:00Z")).toBe("Pitches closed Friday, February 5 at 5:00 PM. Votes closed Sunday, February 7 at 5:00 PM.");
  expect(on("2027-02-03T15:00:00Z", { pitches: votes, votes })).toBe("Pitches and votes close Sunday at 5:00 PM.");
  expect(on("2027-02-03T15:00:00Z", { pitches: null, votes: null })).toBe("Pitches and votes close when the next class starts, which has no date yet.");
});

it("puts whoever needs class credit first, and whoever doesn't last", () => {
  expect(["NO" as const, null, "YES" as const, "NOT_SURE" as const].sort((x, y) => creditOrder(x) - creditOrder(y))).toEqual(["YES", null, "NOT_SURE", "NO"]);
});
