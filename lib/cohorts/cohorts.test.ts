import { describe, expect, it } from "vitest";

import { Term } from "../../generated/prisma/enums";
import { mayMoveTrack } from "../admin/scope";
import { lastDayCame } from "../going-on";
import type { StaffRole, Who } from "../permissions";
import { TERMS } from "../semesters";
import { closingWords, cohortSchema, daysInWords, saysToClose, slugFor } from "./cohorts";

const staff = (...staffRoles: StaffRole[]): Who => ({ roles: ["STAFF"], staffRoles, extraPermissions: [] });
const c12 = { id: null, name: "C12", fallStartsOn: "2026-08-31", fallEndsOn: "2026-12-18", springStartsOn: "2027-01-25", springEndsOn: "2027-05-14" };

it("has the semesters of the database", () => expect(Object.keys(Term)).toEqual([...TERMS]));

describe("a cohort that staff type in", () => {
  it("needs a name. The days can come later, and spring comes after fall", () => {
    expect(cohortSchema.safeParse(c12).success).toBe(true);
    expect(cohortSchema.safeParse({ ...c12, fallStartsOn: "", fallEndsOn: "", springStartsOn: "", springEndsOn: "" }).success).toBe(true);
    for (const wrong of [{ name: " " }, { springStartsOn: "2027-02-30" }, { springEndsOn: "2027-01-24" }, { fallEndsOn: "2026-08-30" }, { fallEndsOn: "2027-01-25" }, { springStartsOn: "", springEndsOn: "2026-12-01" }]) expect(cohortSchema.safeParse({ ...c12, ...wrong }).success, JSON.stringify(wrong)).toBe(false);
  });
  it("gets an address from its name that nobody else has, and none of its semesters either", () => {
    const none = { cohorts: [], semesters: [] };
    expect([slugFor("C13", none), slugFor(" C 13, Año ", none), slugFor("!", none)]).toEqual(["c13", "c-13-ano", "cohort"]);
    expect(slugFor("C13", { cohorts: ["c13"], semesters: ["c13-2-fall"] })).toBe("c13-3");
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

it("knows the words that finish a cohort", () => {
  expect(closingWords("C11")).toBe("close cohort c11");
  for (const typed of ["close cohort c11", " Close Cohort C11  "]) expect(saysToClose(typed, "C11")).toBe(true);
  for (const typed of ["", "c11", "close cohort", "close cohort c12", "close cohort c11!"]) expect(saysToClose(typed, "C11")).toBe(false);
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
