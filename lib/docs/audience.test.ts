import { describe, expect, it } from "vitest";

import type { SectionRole } from "../../generated/prisma/enums";
import type { HomeworkViewer } from "../homework/access";
import { audiencesOf } from "./audience";

const place = (role: SectionRole, cohortId = "new") => ({ role, cohortId, sectionId: `${cohortId}-${role}`, sectionName: "Friday", sectionSlug: "friday" });
const viewer = (...places: HomeworkViewer["places"]): HomeworkViewer => ({ userId: "me", places });

describe("audiencesOf", () => {
  it("gives a fellow the fellows' pages, and not the TAs' or the staff's", () => {
    expect([...audiencesOf(["FELLOW"], viewer(place("FELLOW")))]).toEqual(["members", "homework"]);
  });
  it("gives a TA the review pages, and not publishing", () => {
    expect([...audiencesOf(["MENTOR"], viewer(place("TA")))]).toEqual(["members", "homework", "reviewers"]);
  });
  it("gives an instructor who is staff everything", () => {
    expect([...audiencesOf(["STAFF"], viewer(place("INSTRUCTOR")))]).toEqual(["members", "staff", "homework", "reviewers", "instructors"]);
  });
  it("gives staff outside every section no homework pages", () => {
    expect([...audiencesOf(["STAFF"], viewer())]).toEqual(["members", "staff"]);
  });
  it("goes by the newest cohort, so last year's TA who is a fellow now reads as a fellow", () => {
    expect(audiencesOf(["FELLOW"], viewer(place("FELLOW"), place("TA", "old"))).has("reviewers")).toBe(false);
  });
  it("gives an alum who is a TA now the review pages, and any other alum none about homework", () => {
    expect([...audiencesOf(["ALUMNI"], viewer(place("TA")))]).toEqual(["members", "homework", "reviewers"]);
    expect([...audiencesOf(["ALUMNI"], viewer())]).toEqual(["members"]);
  });
  it("gives an alum who is a TA now the review pages, and any other alum none about homework", () => {
    expect([...audiencesOf("ALUMNI", viewer(place("TA")))]).toEqual(["members", "homework", "reviewers"]);
    expect([...audiencesOf("ALUMNI", viewer())]).toEqual(["members"]);
  });
  it("gives a partner the pages about their account only, and a guest nothing", () => {
    expect([...audiencesOf(["EPL_PARTNER"], viewer())]).toEqual(["members"]);
    expect(audiencesOf(["GUEST"], viewer(place("FELLOW"))).size).toBe(0);
  });
});
