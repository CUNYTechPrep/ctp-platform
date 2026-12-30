import { describe, expect, it } from "vitest";

import type { HomeworkViewer } from "../homework/access";
import { ROLES } from "../roles";
import { roleCards } from "./role-cards";

const viewer = (...places: [role: "FELLOW" | "TA" | "INSTRUCTOR", section: string, cohort?: string][]): HomeworkViewer => ({
  userId: "me",
  places: places.map(([role, sectionName, cohortId = "now"]) => ({ role, sectionId: `${cohortId}-${sectionName}`, sectionName, sectionSlug: sectionName.toLowerCase(), cohortId, semesterId: cohortId, track: "WEB_DEV" as const })),
});
const titles = (...input: Parameters<typeof roleCards>) => roleCards(...input).map(({ title }) => title);

describe("the cards on a dashboard", () => {
  it("has one for each role, in the order of the roles", () => {
    expect(titles(["ALUMNI", "MENTOR"], viewer())).toEqual(["Alumni", "Mentor"]);
    for (const role of ROLES) expect(roleCards([role], viewer())).toHaveLength(1);
  });

  it("fills the one of a TA or an instructor from their sections of the newest cohort", () => {
    expect(titles(["STAFF", "INSTRUCTOR"], viewer(["INSTRUCTOR", "Friday"]))).toEqual(["Staff", "Instructor"]);
    const [, ta] = roleCards(["ALUMNI", "TA"], viewer(["TA", "Friday"], ["TA", "Tuesday"], ["FELLOW", "Monday", "before"]));
    expect(ta).toMatchObject({ title: "TA", about: "The fellows in Friday and Tuesday. You can read the work of the other sections too.", links: [{ href: "/homework/review" }, { href: "/teaching/attendance" }, { href: "/teaching/projects" }, { href: "/platform" }] });
    expect(roleCards(["TA"], viewer(["FELLOW", "Friday"], ["TA", "Tuesday", "before"]))[0]!.links).toEqual([{ href: "/docs", text: "Help pages" }]);
  });

  it("links an instructor of the semester that's running to badges and teams, and whoever teaches to attendance and project pitches", () => {
    const hrefs = (...input: Parameters<typeof roleCards>) => roleCards(...input).flatMap(({ links }) => links.map(({ href }) => href)).filter((href) => href.startsWith("/teaching"));
    expect(hrefs(["INSTRUCTOR"], viewer(["INSTRUCTOR", "Friday"]), [], true)).toEqual(["/teaching/attendance", "/teaching/projects", "/teaching/badges", "/teaching/teams"]);
    expect(hrefs(["INSTRUCTOR"], viewer(["INSTRUCTOR", "Friday"]))).toEqual(["/teaching/attendance", "/teaching/projects"]);
    expect(hrefs(["TA"], viewer(["TA", "Friday"]), [], true)).toEqual(["/teaching/attendance", "/teaching/projects"]);
    expect(hrefs(["FELLOW"], viewer(["FELLOW", "Friday"]), [], true)).toEqual([]);
  });

  it("links whoever teaches to what's flagged in their sections", () => {
    const flagged = [{ slug: "friday", name: "Friday", count: 2 }];
    for (const role of ["TA", "INSTRUCTOR"] as const) expect(roleCards(["STAFF", role], viewer([role, "Friday"]), flagged)[1]!.links).toContainEqual({ href: "/homework/share?section=friday", text: "Flagged to share, Friday (2)" });
    expect(JSON.stringify(roleCards(["FELLOW"], viewer(["FELLOW", "Friday"]), flagged))).not.toContain("Flagged");
  });

  it("says which classes someone still has to confirm, and who asked", () => {
    const text = (asked: number, weeks: number[]) => roleCards(["TA"], viewer(["TA", "Friday"]), [], false, asked, weeks)[0]!.links.find(({ href }) => href === "/teaching/attendance")!.text;
    expect([text(0, []), text(2, []), text(0, [3]), text(1, [3, 4])]).toEqual(["Attendance", "Attendance (2 asked to be excused)", "Attendance (Week 3 isn't confirmed)", "Attendance (2 classes aren't confirmed, 1 asked to be excused)"]);
  });

  it("only links staff to the staff pages", () => {
    for (const role of ROLES) {
      const hrefs = roleCards([role], viewer()).flatMap(({ links }) => links.map(({ href }) => href));
      expect(hrefs.some((href) => href.startsWith("/admin"))).toBe(role === "STAFF");
    }
  });
});
