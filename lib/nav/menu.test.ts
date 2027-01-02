import { describe, expect, it } from "vitest";

import type { DashboardPages } from "../dashboard/pages";
import type { HomeworkViewer } from "../homework/access";
import type { StaffRole, TrackName } from "../permissions";
import type { Role } from "../roles";
import { currentUrl, hasDashboard, NO_MENU, type NavLink } from "./links";
import { menuFor, type MenuFacts } from "./menu";

type Place = "FELLOW" | "TA" | "INSTRUCTOR";
const viewer = (places: [role: Place, track?: TrackName][], droppedOut = false): HomeworkViewer => ({ userId: "me", droppedOut, places: places.map(([role, track = "WEB_DEV"], index) => ({ role, sectionId: `s${index}`, sectionName: "Friday", sectionSlug: "friday", cohortId: "now", semesterId: "now", track })) });
const OWN = { fellow: ["/me", "/me/sprint", "/me/sprint/teams", "/me/team", "/me/advancement", "/me/teams", "/me/ai"], teacher: ["/me", "/me/teams", "/me/ai"], plain: ["/me"] } as const;
const own = (urls: readonly string[]) => urls.map((url) => ({ url, title: url })) as unknown as DashboardPages;

const facts = (roles: Role[], more: Partial<Omit<MenuFacts, "who">> & { staff?: StaffRole[]; dropped?: boolean; ownsBackend?: boolean } = {}): MenuFacts => {
  const { staff = [], dropped = false, ownsBackend = false, ...rest } = more;
  return { who: { roles, staffRoles: staff, extraPermissions: [], dropped, ownsBackend }, viewer: viewer([]), own: own(OWN.plain), work: false, notes: false, teaches: false, looksAfter: false, syllabus: false, docs: false, teams: false, ...rest };
};
const titles = (links: NavLink[]) => links.map(({ title }) => title);
const menu = (...input: Parameters<typeof facts>) => {
  const { main, more } = menuFor(facts(...input));
  return [titles(main), titles(more)];
};

const TEACHER = { syllabus: true, docs: true, own: own(OWN.teacher), work: true, notes: true, looksAfter: true };

describe("the menu of each role", () => {
  it("has a fellow's own pages, and what they look at less often apart", () => {
    // Without a syllabus for them there's no link to one. A track can also have only the syllabus, as a document somewhere else.
    expect(menu(["FELLOW"], { viewer: viewer([["FELLOW"]]), own: own(OWN.fellow), syllabus: true })[0]!.slice(-2)).toEqual(["Advancement", "Syllabus"]);
    expect(menu(["FELLOW"], { viewer: viewer([["FELLOW"]]), own: own(OWN.fellow) })[0]).not.toContain("Class docs");
    expect(menu(["FELLOW"], { viewer: viewer([["FELLOW"]]), own: own(OWN.fellow), teams: true, syllabus: true, docs: true })).toEqual([["Dashboard", "Homework", "Sprint", "Your team", "Advancement", "Syllabus", "Class docs"], ["Sprint recap", "Your AI", "Directory", "Platform"]]);
  });

  it("has the teaching pages of a TA, and publishing and the fellows for an instructor", () => {
    expect(menu(["ALUMNI", "TA"], { ...TEACHER, viewer: viewer([["TA"]]) })).toEqual([["Dashboard", "Homework", "Attendance", "Teams", "Syllabus", "Class docs"], ["Sprint recap", "Your AI", "Directory", "Platform"]]);
    expect(menu(["INSTRUCTOR"], { ...TEACHER, own: own([...OWN.teacher, "/me/sprint/teams"]), viewer: viewer([["INSTRUCTOR"]]), teaches: true })).toEqual([["Dashboard", "Homework", "Attendance", "Publish homework", "Sprint", "Fellows", "Teams", "Syllabus", "Class docs"], ["Sprint recap", "Your AI", "Directory", "Platform"]]);
  });

  it("opens Sprint on someone's own team, and on every team for whoever has none that plans here", () => {
    const sprint = (urls: string[]) => menuFor(facts(["FELLOW"], { own: own(["/me", ...urls]) })).main.filter(({ title }) => title === "Sprint");
    expect(sprint(["/me/sprint", "/me/sprint/teams"])).toEqual([{ url: "/me/sprint", title: "Sprint" }]);
    expect(sprint(["/me/sprint/teams"])).toEqual([{ url: "/me/sprint/teams", title: "Sprint" }]);
    expect(sprint([])).toEqual([]);
    expect(currentUrl("/me/sprint/teams", sprint(["/me/sprint"]))).toBe("/me/sprint");
  });

  it("goes by what someone on staff may do", () => {
    const staff = (role: StaffRole, more = {}) => menu(["STAFF"], { staff: [role], own: own(["/me", "/me/ai"]), ...more });
    expect(staff("WEB_DEV", { work: true, notes: true, syllabus: true, docs: true })[0]).toEqual(["Dashboard", "People", "Fellows", "Teams", "Cohorts", "AI", "Audit log", "Syllabus", "Class docs"]);
    expect(staff("ADMIN")[0]).toEqual(["Dashboard", "People", "Cohorts", "AI", "Platform", "Audit log"]);
    expect(staff("COHORT_MANAGER")[0]).toEqual(["Dashboard", "People", "Cohorts", "Audit log"]);
    expect(staff("PROGRAM")[0]).toEqual(["Dashboard", "People"]);
    for (const role of ["ADMIN", "COHORT_MANAGER", "PROGRAM"] as const) expect(staff(role)[1]).toEqual(["Your AI", "Directory"]);
  });

  it("gives a partner three pages and the directory", () => {
    expect(menu(["EPL_PARTNER"])).toEqual([["Dashboard", "Your models", "History"], ["Directory"]]);
  });

  it("starts a mentor or an alum on the directory, until they have something of their own", () => {
    for (const role of ["MENTOR", "ALUMNI"] as const) {
      const theirs = menuFor(facts([role]));
      expect([titles(theirs.main), titles(theirs.more), hasDashboard(theirs)]).toEqual([[], ["Directory"], false]);
    }
    expect(menu(["ALUMNI"], { own: own(["/me", "/me/advancement"]) })).toEqual([["Advancement"], ["Directory"]]);
    expect(hasDashboard(menuFor(facts(["ALUMNI"], { teams: true })))).toBe(true);
    expect(hasDashboard(NO_MENU)).toBe(false);
  });

  it("has no directory for a fellow who was dropped, and their old homework on a page of its own", () => {
    const dropped = menuFor(facts(["FELLOW"], { dropped: true, viewer: viewer([], true), own: own(["/me", "/me/homework"]) }));
    expect(dropped).toMatchObject({ main: [{ url: "/me" }, { url: "/me/homework", title: "Homework" }], more: [] });
  });

  it("makes one menu of two roles, with each page once", () => {
    const { main, more } = menuFor(facts(["STAFF", "INSTRUCTOR"], { ...TEACHER, staff: ["ADMIN"], viewer: viewer([["INSTRUCTOR"]]), teaches: true }));
    const all = [...main, ...more];
    expect(new Set(titles(all)).size).toBe(all.length);
    expect(new Set(all.map(({ url }) => url)).size).toBe(all.length);
    expect(titles(all)).toEqual(expect.arrayContaining(["Attendance", "Fellows", "People", "AI", "Platform"]));
  });

  it("opens Homework on who turned in what for whoever reads it, and on their own for a fellow who's a TA too", () => {
    const homework = (places: [Place][], roles: Role[]) => menuFor(facts(roles, { viewer: viewer(places) })).main.find(({ title }) => title === "Homework")!.url;
    expect(homework([["TA"]], ["TA"])).toBe("/homework/review");
    expect(homework([["FELLOW"], ["TA"]], ["FELLOW", "TA"])).toBe("/homework");
  });

  it("keeps voting and placing about teams under one entry, and only what each may open", () => {
    const tabs = (more: object) => titles(menuFor(facts(["TA"], { viewer: viewer([["TA"]]), ...more })).teams);
    expect(tabs(TEACHER)).toEqual(["This week", "Pitches"]);
    expect(tabs({ ...TEACHER, teaches: true })).toEqual(["This week", "Pitches", "Live coding", "Placing"]);
  });
});

describe("the entry a page belongs to", () => {
  const links: NavLink[] = [{ url: "/me", title: "Dashboard" }, { url: "/homework/review", title: "Homework", also: ["/homework"] }, { url: "/me/teams/work", title: "Teams", also: ["/teaching/projects"] }, { url: "/me/teams", title: "Sprint recap" }];

  it("is the one with the longest address it starts with", () => {
    expect(currentUrl("/teaching/projects", links)).toBe("/me/teams/work");
    expect(currentUrl("/me/teams/recap", links)).toBe("/me/teams");
    expect(currentUrl("/homework/week/3/coat-check", links)).toBe("/homework/review");
  });

  it("is the dashboard only on the dashboard itself, and nothing on another page", () => {
    expect(currentUrl("/me", links)).toBe("/me");
    expect(currentUrl("/me/profile", links)).toBeNull();
    expect(currentUrl("/homeworks", links)).toBeNull();
    expect(currentUrl(null, links)).toBeNull();
  });
});
