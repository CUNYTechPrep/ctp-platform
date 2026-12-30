import { describe, expect, it } from "vitest";

import type { HomeworkViewer } from "../homework/access";
import { ROLES } from "../roles";
import { DROPPED, NO_SECTION, NOT_YET, ownPages } from "./own-pages";

const viewer = (...places: [role: "FELLOW" | "TA" | "INSTRUCTOR", section: string, cohort?: string][]): HomeworkViewer => ({
  userId: "me",
  places: places.map(([role, sectionName, cohortId = "now"]) => ({ role, sectionId: `${cohortId}-${sectionName}`, sectionName, sectionSlug: sectionName.toLowerCase(), cohortId, semesterId: cohortId, track: "WEB_DEV" as const })),
});
const hrefs = (...input: Parameters<typeof ownPages>) => ownPages(...input).links.map(({ href }) => href);

describe("what a dashboard has for someone's roles", () => {
  it("has each page once, also for someone with several roles, and none that the header has", () => {
    const all = hrefs(["STAFF", "INSTRUCTOR", "TA"], viewer(["INSTRUCTOR", "Friday"], ["TA", "Tuesday"]), [], true);
    expect(all).toEqual(["/homework/review", "/teaching/attendance", "/teaching/projects", "/teaching/team-notes", "/admin/homework", "/teaching/badges", "/teaching/teams", "/admin/people", "/admin/invitations", "/admin/tokens", "/admin", "/platform"]);
    for (const role of ROLES) for (const href of ["/homework", "/directory", "/docs", "/me"]) expect(hrefs([role], viewer())).not.toContain(href);
  });

  it("goes by the newest cohort of a TA", () => {
    const ta = ownPages(["ALUMNI", "TA"], viewer(["TA", "Friday"], ["TA", "Tuesday"], ["FELLOW", "Monday", "before"]));
    expect(ta).toMatchObject({ notes: ["You're a TA for Friday and Tuesday. You can read the work of the other sections too."], links: [{ href: "/homework/review" }, { href: "/teaching/attendance" }, { href: "/teaching/projects" }, { href: "/teaching/team-notes" }, { href: "/platform" }] });
    expect(ownPages(["TA"], viewer(["FELLOW", "Friday"], ["TA", "Tuesday", "before"]))).toEqual({ notes: [NO_SECTION], waiting: [], links: [] });
  });

  it("links an instructor of the semester that's running to badges and teams", () => {
    expect(hrefs(["INSTRUCTOR"], viewer(["INSTRUCTOR", "Friday"]))).toEqual(["/homework/review", "/teaching/attendance", "/teaching/projects", "/teaching/team-notes", "/admin/homework", "/platform"]);
    expect(hrefs(["TA"], viewer(["TA", "Friday"]), [], true)).toEqual(["/homework/review", "/teaching/attendance", "/teaching/projects", "/teaching/team-notes", "/platform"]);
    expect(hrefs(["FELLOW"], viewer(["FELLOW", "Friday"]), [], true)).toEqual(["/platform"]);
  });

  it("says what waits for whoever teaches, and only for them", () => {
    const flagged = [{ slug: "friday", name: "Friday", count: 2 }];
    for (const role of ["TA", "INSTRUCTOR"] as const)
      expect(ownPages(["STAFF", role], viewer([role, "Friday"]), flagged, false, 3).waiting).toEqual([
        { href: "/teaching/attendance", text: "3 asked to be excused from class" },
        { href: "/homework/share?section=friday", text: "2 flagged to share, Friday" },
      ]);
    expect(ownPages(["FELLOW"], viewer(["FELLOW", "Friday"]), flagged, false, 3).waiting).toEqual([]);
  });

  it("says which classes someone still has to confirm", () => {
    const text = (weeks: number[]) => ownPages(["TA"], viewer(["TA", "Friday"]), [], false, 0, weeks).waiting.map((one) => one.text);
    expect([text([]), text([3]), text([3, 4])]).toEqual([[], ["Week 3's class isn't confirmed"], ["2 classes aren't confirmed"]]);
  });

  it("tells a fellow without a section, and one who was dropped", () => {
    expect(ownPages(["FELLOW"], viewer()).notes).toEqual([NOT_YET]);
    expect(ownPages(["FELLOW"], { ...viewer(), droppedOut: true })).toEqual({ notes: [DROPPED], waiting: [], links: [] });
    expect(ownPages(["FELLOW"], viewer(["FELLOW", "Friday"])).notes).toEqual([]);
  });

  it("only links staff to the staff pages", () => {
    for (const role of ROLES) expect(hrefs([role], viewer()).some((href) => href.startsWith("/admin"))).toBe(role === "STAFF");
  });
});
