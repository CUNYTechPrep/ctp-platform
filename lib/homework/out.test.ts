import { describe, expect, it } from "vitest";

import { planOf, versionsOut } from "./out";
import { fromNewYorkClock, toNewYorkClock } from "./weeks";

const at = new Date("2027-02-12T20:00:00Z");
const moment = (seconds: number) => new Date(at.getTime() + seconds * 1000);
const version = (number: number, createdAt: Date, published: Date[] = []) => ({ id: `v${number}`, number, createdAt, published });
const plan = { at, held: false, by: "class" as const };

describe("when an item goes out", () => {
  const classes = [{ week: 3, startsAt: at }];
  const later = moment(3600);
  it("is the start of that week's class, unless someone picked a time for the week, or for the item", () => {
    expect(planOf({ id: "a", week: 3 }, [], classes)).toEqual({ at, held: false, by: "class" });
    const week = { week: 3, itemId: null, goesOutAt: later };
    expect(planOf({ id: "a", week: 3 }, [week], classes)).toEqual({ at: later, held: false, by: "week" });
    expect(planOf({ id: "a", week: 3 }, [week, { week: null, itemId: "a", goesOutAt: null }], classes)).toEqual({ at: null, held: true, by: "item" });
    expect(planOf({ id: "b", week: 3 }, [week, { week: null, itemId: "a", goesOutAt: null }], classes)).toMatchObject({ by: "week" });
    expect(planOf({ id: "a", week: 4 }, [week], classes)).toEqual({ at: null, held: false, by: "class" });
    // A week on its own isn't an item, so what's set for an item isn't about it.
    expect(planOf({ week: 4 }, [{ week: null, itemId: "a", goesOutAt: later }], classes).by).toBe("class");
  });
});

describe("what's out", () => {
  const drafts = [version(1, moment(-900)), version(2, moment(-60)), version(3, moment(60))];
  it("is nothing until the very moment, and then the newest import from before it", () => {
    expect(versionsOut(drafts, plan, moment(-0.001)).ids).toEqual([]);
    expect(versionsOut(drafts, plan, at)).toEqual({ ids: ["v2"], byItself: "v2", since: at });
    // What was imported since then waits.
    expect(versionsOut(drafts, plan, moment(9999)).ids).toEqual(["v2"]);
    expect(versionsOut([drafts[2]!], plan, moment(9999)).ids).toEqual([]);
  });

  it("is never something that's held, or without a date", () => {
    for (const held of [true, false]) expect(versionsOut(drafts, { at: null, held, by: "item" }, moment(9999)).ids).toEqual([]);
  });

  it("is what was published by hand, right away and next to the one that went out", () => {
    const early = [version(1, moment(-900), [moment(-800)]), drafts[1]!];
    // With one out, the newer draft doesn't go out with the class.
    expect(versionsOut(early, plan, moment(9999))).toEqual({ ids: ["v1"], byItself: null, since: moment(-800) });
    const after = [drafts[0]!, drafts[1]!, version(3, moment(60), [moment(120)])];
    expect(versionsOut(after, plan, moment(9999))).toEqual({ ids: ["v3", "v2"], byItself: "v2", since: at });
  });

  it("stays the same when what went out was written down and the class then moves", () => {
    const kept = [drafts[0]!, version(2, moment(-60), [at]), drafts[2]!];
    for (const moved of [moment(7 * 86_400), moment(0)]) expect(versionsOut(kept, { ...plan, at: moved }, moment(8 * 86_400)).ids).toEqual(["v2"]);
    expect(versionsOut(kept, { ...plan, at: null }, moment(1)).ids).toEqual(["v2"]);
  });
});

describe("a time on the clock in New York", () => {
  it("is the same after the clocks change", () => {
    for (const [clock, utc] of [["2027-03-12T15:00", "2027-03-12T20:00:00.000Z"], ["2027-03-19T15:00", "2027-03-19T19:00:00.000Z"], ["2026-11-01T01:30", "2026-11-01T05:30:00.000Z"]]) {
      expect(fromNewYorkClock(clock!)?.toISOString()).toBe(utc);
      expect(toNewYorkClock(new Date(utc!))).toBe(clock);
    }
  });
  it("is nothing for an hour that isn't there, or for something else", () => {
    for (const clock of ["2027-03-14T02:30", "2027-02-30T10:00", "", "tomorrow", "2027-02-12", "2027-02-12T25:00", "2027-02-12T15:00Z"]) expect(fromNewYorkClock(clock)).toBeNull();
  });
});
