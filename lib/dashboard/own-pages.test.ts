import { describe, expect, it } from "vitest";

import type { HomeworkViewer } from "../homework/access";
import { DROPPED, NO_SECTION, NOT_YET, ownPages } from "./own-pages";

const viewer = (...places: [role: "FELLOW" | "TA" | "INSTRUCTOR", section: string, cohort?: string][]): HomeworkViewer => ({
  userId: "me",
  places: places.map(([role, sectionName, cohortId = "now"]) => ({ role, sectionId: `${cohortId}-${sectionName}`, sectionName, sectionSlug: sectionName.toLowerCase(), cohortId, semesterId: cohortId, track: "WEB_DEV" as const })),
});

const needs = (week: number, count = 0, section: string | null = null) => ({ id: `c${week}`, week, section, count });

describe("what a dashboard says for someone's roles", () => {
  it("goes by the newest cohort of a TA", () => {
    expect(ownPages(["ALUMNI", "TA"], viewer(["TA", "Friday"], ["TA", "Tuesday"], ["FELLOW", "Monday", "before"])).notes).toEqual(["You're a TA for Friday and Tuesday. You can read the work of the other sections too."]);
    expect(ownPages(["TA"], viewer(["FELLOW", "Friday"], ["TA", "Tuesday", "before"]))).toEqual({ notes: [NO_SECTION], waiting: [] });
  });

  it("says what waits for whoever teaches, and only for them", () => {
    const flagged = [{ slug: "friday", name: "Friday", count: 2 }];
    for (const role of ["TA", "INSTRUCTOR"] as const)
      expect(ownPages(["STAFF", role], viewer([role, "Friday"]), flagged, [needs(4, 3)]).waiting).toEqual([
        { href: "/teaching/attendance/c4", text: "3 asked to be excused from Week 4's class" },
        { href: "/homework/share?section=friday", text: "2 flagged to share, Friday" },
      ]);
    expect(ownPages(["FELLOW"], viewer(["FELLOW", "Friday"]), flagged, [needs(4, 3)]).waiting).toEqual([]);
  });

  it("tells whoever answers for a section that claims came again, from any week", () => {
    const again = [{ slug: "friday", name: "Friday", count: 1 }, { slug: "tuesday", name: "Tuesday", count: 2 }];
    for (const role of ["TA", "INSTRUCTOR"] as const)
      expect(ownPages([role], viewer([role, "Friday"]), [], [], [], [], again).waiting).toMatchObject([
        { href: "/homework/review?section=friday&week=all", text: "1 claim sent again, Friday" },
        { href: "/homework/review?section=tuesday&week=all", text: "2 claims sent again, Tuesday" },
      ]);
    expect(ownPages(["FELLOW"], viewer(["FELLOW", "Friday"]), [], [], [], [], again).waiting).toEqual([]);
  });

  it("says which of a fellow's claims got “not yet”, and goes to one page when there are many", () => {
    const claim = (week: number) => ({ part: "collaboration" as const, name: "Collaboration", week, slug: `entry-${week}` });
    const waiting = (...weeks: number[]) => ownPages(["FELLOW"], viewer(["FELLOW", "Friday"]), [], [], [], weeks.map(claim)).waiting;
    expect(waiting(4)).toEqual([{ href: "/homework/week/4/entry-4", text: "Your Collaboration claim from Week 4 got “Not yet”", about: "Read the note, change the claim and send it again. It has no due date." }]);
    expect(waiting(1, 2, 3)).toHaveLength(3);
    expect(waiting(1, 2, 3, 4)).toEqual([{ href: "/me/advancement#self-advocacy", text: "4 of your claims got “Not yet”", about: expect.stringContaining("no due date") }]);
  });

  it("goes to the class itself, and to the list when there are many", () => {
    const waiting = (...unconfirmed: ReturnType<typeof needs>[]) => ownPages(["TA"], viewer(["TA", "Friday"]), [], [], unconfirmed).waiting;
    expect(waiting()).toEqual([]);
    expect(waiting(needs(3), needs(4, 0, "Friday"))).toEqual([{ href: "/teaching/attendance/c3", text: "Week 3's class isn't confirmed" }, { href: "/teaching/attendance/c4", text: "Week 4's class of Friday isn't confirmed" }]);
    expect(waiting(needs(1), needs(2), needs(3), needs(4))).toEqual([{ href: "/teaching/attendance", text: "4 classes aren't confirmed" }]);
  });

  it("tells a fellow without a section, and one who was dropped", () => {
    expect(ownPages(["FELLOW"], viewer()).notes).toEqual([NOT_YET]);
    expect(ownPages(["FELLOW"], { ...viewer(), droppedOut: true })).toEqual({ notes: [DROPPED], waiting: [] });
    expect(ownPages(["FELLOW"], viewer(["FELLOW", "Friday"])).notes).toEqual([]);
  });
});
