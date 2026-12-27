import { describe, expect, it } from "vitest";

import { runningTerm, trackGroups, type PlaceTracks, type TermName } from "./semesters";
import type { TrackName } from "./permissions";

const days = (fall: string | null, spring: string | null) => [
  { term: "FALL" as const, startsOn: fall ? new Date(fall) : null },
  { term: "SPRING" as const, startsOn: spring ? new Date(spring) : null },
];
const C12 = days("2026-08-31", "2027-01-25");
/** Spring starts at midnight in New York, which is 5:00 in UTC. */
const [SUMMER, AUTUMN, BREAK, LAST_MINUTE, SPRING] = ["2026-07-01T12:00:00Z", "2026-10-01T12:00:00Z", "2026-12-26T12:00:00Z", "2027-01-25T04:59:00Z", "2027-01-25T05:00:00Z"].map((at) => new Date(at)) as [Date, Date, Date, Date, Date];

describe("the semester that's running", () => {
  it("is fall until spring's first day in New York, also before fall and in the break", () => {
    expect([SUMMER, AUTUMN, BREAK, LAST_MINUTE, SPRING].map((now) => runningTerm(C12, now))).toEqual(["FALL", "FALL", "FALL", "FALL", "SPRING"]);
  });
  it("is the one that has a first day, when the other doesn't", () => {
    expect(runningTerm(days(null, "2027-01-25"), BREAK)).toBe("SPRING");
    expect(runningTerm(days("2026-08-31", null), SPRING)).toBe("FALL");
    expect(runningTerm(days(null, null), SPRING)).toBeNull();
  });
});

describe("whose fellow someone is", () => {
  const place = (tracks: Partial<Record<TermName, TrackName>>, semesters = C12): PlaceTracks => ({ tracks: Object.entries(tracks).map(([term, track]) => ({ track, semester: { term: term as TermName } })), cohort: { semesters } });
  const switched = place({ FALL: "DATA_SCIENCE", SPRING: "WEB_DEV" });

  it("is both tracks' until the next semester starts, and then only the new one's", () => {
    for (const now of [AUTUMN, BREAK, LAST_MINUTE]) expect(trackGroups([switched], now)).toEqual([["DATA_SCIENCE", "WEB_DEV"]]);
    expect(trackGroups([switched], SPRING)).toEqual([["WEB_DEV"]]);
  });
  it("is nobody's in particular without a track for the semester that's running", () => {
    expect(trackGroups([place({ SPRING: "WEB_DEV" })], BREAK)).toEqual([[]]);
    expect(trackGroups([place({ FALL: "WEB_DEV" })], SPRING)).toEqual([[]]);
  });
  it("takes the staff of each cohort they're in, and of both tracks when nobody can tell which semester it is", () => {
    expect(trackGroups([switched, place({ FALL: "WEB_DEV" })], AUTUMN)).toEqual([["DATA_SCIENCE", "WEB_DEV"], ["WEB_DEV"]]);
    expect(trackGroups([place({ FALL: "DATA_SCIENCE", SPRING: "WEB_DEV" }, days(null, null))], AUTUMN)).toEqual([["DATA_SCIENCE"], ["WEB_DEV"]]);
  });
});
