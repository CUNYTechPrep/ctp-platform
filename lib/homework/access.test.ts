import { expect, it } from "vitest";

import type { SectionRole } from "../../generated/prisma/enums";
import { ROLES } from "../roles";
import { hasHomework, inProgram } from "./access";

const place = (role: SectionRole) => ({ places: [{ role, sectionId: "s", sectionName: "Friday", sectionSlug: "friday", cohortId: "c", semesterId: "c", track: "WEB_DEV" as const }] });

it("counts fellows and staff as in the program, and nobody else by their account alone", () => {
  expect(ROLES.filter((role) => inProgram([role], null))).toEqual(["FELLOW", "STAFF"]);
  expect(ROLES.filter((role) => inProgram([role], { places: [] }))).toEqual(["FELLOW", "STAFF"]);
});

it("counts a TA and an instructor, whatever their account says, but never one without a role", () => {
  for (const role of ["TA", "INSTRUCTOR"] as const) {
    expect(inProgram(["ALUMNI"], place(role))).toBe(true);
    expect(inProgram(["MENTOR"], place(role))).toBe(true);
    expect(inProgram([], place(role))).toBe(false);
  }
  expect(inProgram(["MENTOR"], place("FELLOW"))).toBe(false);
});

it("has homework for a fellow and whoever looks after a section, and not for someone who's only on staff", () => {
  expect(ROLES.filter((role) => hasHomework([role], { places: [] }))).toEqual(["FELLOW"]);
  expect(hasHomework(["FELLOW"], { places: [], droppedOut: true })).toBe(false);
  expect(hasHomework(["STAFF"], place("INSTRUCTOR"))).toBe(true);
  // Dropped from the newest cohort, and done with one before. The pages show only the newest.
  const [now] = place("FELLOW").places;
  expect(hasHomework(["FELLOW"], { places: [{ ...now!, dropped: true }, { ...now!, sectionId: "old", cohortId: "old", semesterId: "old" }], droppedOut: true })).toBe(false);
  // Someone on staff who's still in a section as a fellow.
  expect(hasHomework(["STAFF"], place("FELLOW"))).toBe(true);
});
