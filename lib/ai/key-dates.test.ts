import { describe, expect, it } from "vitest";

import { nextMiddleOfMay, lastDay, standing, stopped, stopsAfter, works } from "./key-dates";

const NOW = new Date("2026-12-26T18:00:00Z");

describe("nextMiddleOfMay", () => {
  it("is always within a year, by the date in New York", () => {
    const at = (now: string) => nextMiddleOfMay(new Date(now));
    expect(at("2026-12-26T18:00:00Z")).toBe("2027-05-15");
    expect(at("2027-01-01T03:00:00Z")).toBe("2027-05-15");
    // Still May 14 in New York.
    expect(at("2027-05-15T03:00:00Z")).toBe("2027-05-15");
    expect(at("2027-05-15T05:00:00Z")).toBe("2028-05-15");
    expect(at("2027-09-01T12:00:00Z")).toBe("2028-05-15");
  });
});

describe("stopsAfter", () => {
  it("is the midnight after that day in New York, in summer and in winter", () => {
    expect(stopsAfter("2027-05-15", NOW)?.toISOString()).toBe("2027-05-16T04:00:00.000Z");
    expect(stopsAfter("2027-01-31", NOW)?.toISOString()).toBe("2027-02-01T05:00:00.000Z");
    // The clocks change on March 14.
    expect(stopsAfter("2027-03-13", NOW)?.toISOString()).toBe("2027-03-14T05:00:00.000Z");
    expect(stopsAfter("2027-03-14", NOW)?.toISOString()).toBe("2027-03-15T04:00:00.000Z");
    expect(stopsAfter("2026-12-26", NOW)?.toISOString()).toBe("2026-12-27T05:00:00.000Z");
  });

  it("takes no day that's over, isn't there or is too far away", () => {
    for (const day of ["2026-12-25", "2027-02-30", "20277-05-15", "2040-05-15", "May 15", ""]) expect(stopsAfter(day, NOW)).toBeNull();
  });
});

it("says the last day, and not the moment after it", () => {
  const [later, before] = [{ expires: "2027-05-16T04:00:00.000Z" }, { expires: "2026-05-16T04:00:00.000Z" }];
  expect([later, before, {}].map((key) => [standing(key, NOW), works(key, NOW)])).toEqual([["works until May 15, 2027", true], ["stopped working after May 15, 2026", false], [null, true]]);
  expect(([{ ...later, state: "paused" }, { state: "off" }] as const).map((key) => [standing(key, NOW), works(key, NOW)])).toEqual([["is paused", false], ["is turned off", false]]);
  expect([lastDay(later.expires), lastDay()]).toEqual(["May 15, 2027", "No last day"]);
  expect(([later, before, {}, { ...before, state: "paused" }, { state: "off" }] as const).map((key) => stopped(key, NOW))).toEqual([null, "stopped working", null, "is paused", "is turned off"]);
});
