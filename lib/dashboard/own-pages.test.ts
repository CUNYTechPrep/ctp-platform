import { describe, expect, it } from "vitest";

import type { HomeworkViewer } from "../homework/access";
import { DROPPED, NO_SECTION, NOT_YET, ownPages } from "./own-pages";

const viewer = (...places: [role: "FELLOW" | "TA" | "INSTRUCTOR", section: string, cohort?: string][]): HomeworkViewer => ({
  userId: "me",
  places: places.map(([role, sectionName, cohortId = "now"]) => ({ role, sectionId: `${cohortId}-${sectionName}`, sectionName, sectionSlug: sectionName.toLowerCase(), cohortId, semesterId: cohortId, track: "WEB_DEV" as const })),
});

describe("what a dashboard says for someone's roles", () => {
  it("goes by the newest cohort of a TA", () => {
    expect(ownPages(["ALUMNI", "TA"], viewer(["TA", "Friday"], ["TA", "Tuesday"], ["FELLOW", "Monday", "before"])).notes).toEqual(["You're a TA for Friday and Tuesday. You can read the work of the other sections too."]);
    expect(ownPages(["TA"], viewer(["FELLOW", "Friday"], ["TA", "Tuesday", "before"]))).toEqual({ notes: [NO_SECTION], waiting: [] });
  });

  it("says what waits for whoever teaches, and only for them", () => {
    const flagged = [{ slug: "friday", name: "Friday", count: 2 }];
    for (const role of ["TA", "INSTRUCTOR"] as const)
      expect(ownPages(["STAFF", role], viewer([role, "Friday"]), flagged, 3).waiting).toEqual([
        { href: "/teaching/attendance", text: "3 asked to be excused from class" },
        { href: "/homework/share?section=friday", text: "2 flagged to share, Friday" },
      ]);
    expect(ownPages(["FELLOW"], viewer(["FELLOW", "Friday"]), flagged, 3).waiting).toEqual([]);
  });

  it("says which classes someone still has to confirm", () => {
    const text = (weeks: number[]) => ownPages(["TA"], viewer(["TA", "Friday"]), [], 0, weeks).waiting.map((one) => one.text);
    expect([text([]), text([3]), text([3, 4])]).toEqual([[], ["Week 3's class isn't confirmed"], ["2 classes aren't confirmed"]]);
  });

  it("tells a fellow without a section, and one who was dropped", () => {
    expect(ownPages(["FELLOW"], viewer()).notes).toEqual([NOT_YET]);
    expect(ownPages(["FELLOW"], { ...viewer(), droppedOut: true })).toEqual({ notes: [DROPPED], waiting: [] });
    expect(ownPages(["FELLOW"], viewer(["FELLOW", "Friday"])).notes).toEqual([]);
  });
});
