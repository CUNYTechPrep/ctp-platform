import { describe, expect, it } from "vitest";

import { Season } from "../../generated/prisma/enums";
import { mayMoveTrack } from "../admin/scope";
import { lastDayCame } from "../going-on";
import type { StaffRole, Who } from "../permissions";
import { cohortSchema, daysInWords, SEASONS, slugFor } from "./cohorts";

const staff = (...staffRoles: StaffRole[]): Who => ({ roles: ["STAFF"], staffRoles, extraPermissions: [] });
const spring = { id: null, name: "Spring 2027", season: "SPRING", year: 2027, startsOn: "2027-01-25", endsOn: "2027-05-14" };

it("has the seasons of the database", () => expect(Object.keys(Season)).toEqual([...SEASONS]));

describe("a cohort that staff type in", () => {
  it("needs a name, a season and a year. The days can come later", () => {
    expect(cohortSchema.safeParse(spring).success).toBe(true);
    expect(cohortSchema.safeParse({ ...spring, startsOn: "", endsOn: "" }).success).toBe(true);
    for (const wrong of [{ name: " " }, { season: "" }, { year: NaN }, { startsOn: "2027-02-30" }, { endsOn: "2027-01-24" }]) expect(cohortSchema.safeParse({ ...spring, ...wrong }).success, JSON.stringify(wrong)).toBe(false);
  });
  it("gets an address nobody else has", () => {
    expect(slugFor({ season: "SPRING", year: 2027 }, [])).toBe("spring-2027");
    expect(slugFor({ season: "SPRING", year: 2027 }, ["spring-2027", "spring-2027-2"])).toBe("spring-2027-3");
  });
  it("says its days", () => {
    expect(daysInWords("2027-01-25", "2027-05-14")).toBe("Jan 25, 2027 to May 14, 2027");
    expect([daysInWords("2027-01-25", null), daysInWords(null, "2027-05-14"), daysInWords(null, null)]).toEqual(["From Jan 25, 2027", "Until May 14, 2027", "No dates yet"]);
  });
  it("can be finished from its last day on, in New York", () => {
    const endsOn = new Date("2027-05-14");
    expect(lastDayCame({ endsOn }, new Date("2027-05-14T03:59:00Z"))).toBe(false);
    expect(lastDayCame({ endsOn }, new Date("2027-05-14T04:00:00Z"))).toBe(true);
    expect(lastDayCame({ endsOn: null }, new Date("2099-01-01"))).toBe(false);
  });
});

describe("a fellow's track", () => {
  it("is changed by the staff of the one they leave and the one they join", () => {
    const web = staff("ADMIN", "WEB_DEV");
    expect(mayMoveTrack(web, null, "WEB_DEV")).toBe(true);
    expect(mayMoveTrack(web, "WEB_DEV", null)).toBe(true);
    expect(mayMoveTrack(web, null, "DATA_SCIENCE")).toBe(false);
    expect(mayMoveTrack(web, "WEB_DEV", "DATA_SCIENCE")).toBe(false);
    expect(mayMoveTrack(web, "DATA_SCIENCE", null)).toBe(false);
    expect(mayMoveTrack(staff("WEB_DEV", "DATA_SCIENCE"), "WEB_DEV", "DATA_SCIENCE")).toBe(true);
    expect(mayMoveTrack(web, "WEB_DEV", "WEB_DEV")).toBe(false);
  });
  it("isn't for a Cohort manager or an Admin alone", () => {
    for (const role of ["ADMIN", "COHORT_MANAGER", "PROGRAM"] as const) for (const [from, to] of [[null, "WEB_DEV"], ["WEB_DEV", null], ["WEB_DEV", "DATA_SCIENCE"]] as const) expect(mayMoveTrack(staff(role), from, to)).toBe(false);
  });
});
