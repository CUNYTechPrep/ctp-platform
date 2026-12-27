import { expect, it } from "vitest";

import type { SectionRole } from "../../generated/prisma/enums";
import { ROLES } from "../roles";
import { inProgram } from "./access";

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
