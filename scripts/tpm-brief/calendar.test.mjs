import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { addDays, CLASSES, isBriefDay, isDay, LAST_WEEK, newYorkDay, nextClass, previousBrief, RUN_TIME_UTC } from "./calendar.mjs";

const weekday = (day) => new Date(`${day}T12:00:00Z`).getUTCDay();

describe("the class calendar", () => {
  it("has 13 weeks in order, on Tuesdays and Fridays", () => {
    expect(CLASSES.map((entry) => entry.week)).toEqual(Array.from({ length: LAST_WEEK }, (_, index) => index + 1));
    for (const section of ["tuesday", "friday"]) {
      const days = CLASSES.map((entry) => entry[section]);
      expect(days).toEqual([...days].sort());
      expect(days.every((day) => isDay(day) && weekday(day) === (section === "tuesday" ? 2 : 5))).toBe(true);
    }
  });

  it("runs at the time in the workflow", () => {
    const workflow = readFileSync(new URL("../../.github/workflows/tpm-brief.yml", import.meta.url), "utf8");
    const [hour, minute] = RUN_TIME_UTC.split(":").map(Number);
    expect(workflow).toContain(`cron: "${minute} ${hour} * * 2,5"`);
  });

  it("finds the next class, today's included, and none after the last", () => {
    expect(nextClass("tuesday", "2027-03-09")).toEqual({ week: 6, day: "2027-03-09" });
    expect(nextClass("friday", "2027-03-09")).toEqual({ week: 6, day: "2027-03-12" });
    // No class on February 12.
    expect(nextClass("friday", "2027-02-09")).toEqual({ week: 3, day: "2027-02-19" });
    expect(nextClass("tuesday", "2027-04-16")).toEqual({ week: 12, day: "2027-05-04" });
    expect(nextClass("tuesday", "2027-05-12")).toBe(null);
  });

  it("sends briefs from each section's Week 2 class to its last class, with spring break off", () => {
    expect(isBriefDay("friday", "2027-02-05")).toBe(true);
    expect(isBriefDay("tuesday", "2027-02-05")).toBe(false);
    expect(isBriefDay("tuesday", "2027-02-09")).toBe(true);
    expect(isBriefDay("tuesday", "2027-02-10")).toBe(false);
    for (const day of ["2027-04-20", "2027-04-23", "2027-04-27", "2027-04-30"]) expect(isBriefDay("friday", day)).toBe(false);
    expect(isBriefDay("friday", "2027-05-04")).toBe(true);
    expect(isBriefDay("tuesday", "2027-05-14")).toBe(false);
    expect(isBriefDay("friday", "2027-05-14")).toBe(true);
  });

  it("looks back to the brief before, across the break", () => {
    expect(previousBrief("tuesday", "2027-02-09")).toBe(null);
    expect(previousBrief("tuesday", "2027-02-12")).toBe("2027-02-09T14:17:00Z");
    expect(previousBrief("friday", "2027-05-04")).toBe("2027-04-16T14:17:00Z");
  });

  it("goes by New York's date", () => {
    expect(newYorkDay(new Date("2027-03-10T03:30:00Z"))).toBe("2027-03-09");
    expect(addDays("2027-02-28", 1)).toBe("2027-03-01");
    expect(isDay("2027-02-30")).toBe(false);
    expect(isDay("March 9")).toBe(false);
  });
});
