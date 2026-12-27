import { describe, expect, it } from "vitest";

import type { HomeworkViewer } from "../homework/access";
import { ROLES } from "../roles";
import { roleCards } from "./role-cards";

const viewer = (...places: [role: "FELLOW" | "TA" | "INSTRUCTOR", section: string, cohort?: string][]): HomeworkViewer => ({
  userId: "me",
  places: places.map(([role, sectionName, cohortId = "now"]) => ({ role, sectionId: `${cohortId}-${sectionName}`, sectionName, sectionSlug: sectionName.toLowerCase(), cohortId, semesterId: cohortId })),
});
const titles = (...input: Parameters<typeof roleCards>) => roleCards(...input).map(({ title }) => title);

describe("the cards on a dashboard", () => {
  it("has one for each role, in the order of the roles", () => {
    expect(titles(["ALUMNI", "MENTOR"], viewer())).toEqual(["Alumni", "Mentor"]);
    for (const role of ROLES) expect(roleCards([role], viewer())).toHaveLength(1);
  });

  it("adds one for a TA or an instructor of the newest cohort", () => {
    expect(titles(["STAFF"], viewer(["INSTRUCTOR", "Friday"]))).toEqual(["Staff", "Instructor"]);
    const [, ta] = roleCards(["ALUMNI"], viewer(["TA", "Friday"], ["TA", "Tuesday"], ["FELLOW", "Monday", "before"]));
    expect(ta).toMatchObject({ title: "TA", about: "The fellows in Friday and Tuesday.", links: [{ href: "/homework/review" }] });
    expect(titles(["FELLOW"], viewer(["FELLOW", "Friday"], ["TA", "Tuesday", "before"]))).toEqual(["Fellow"]);
  });

  it("links whoever teaches to what's flagged in their sections", () => {
    const flagged = [{ slug: "friday", name: "Friday", count: 2 }];
    for (const role of ["TA", "INSTRUCTOR"] as const) expect(roleCards(["STAFF"], viewer([role, "Friday"]), flagged)[1]!.links).toContainEqual({ href: "/homework/share?section=friday", text: "Flagged to share, Friday (2)" });
    expect(JSON.stringify(roleCards(["FELLOW"], viewer(["FELLOW", "Friday"]), flagged))).not.toContain("Flagged");
  });

  it("only links staff to the staff pages", () => {
    for (const role of ROLES) {
      const hrefs = roleCards([role], viewer()).flatMap(({ links }) => links.map(({ href }) => href));
      expect(hrefs.some((href) => href.startsWith("/admin"))).toBe(role === "STAFF");
    }
  });
});
