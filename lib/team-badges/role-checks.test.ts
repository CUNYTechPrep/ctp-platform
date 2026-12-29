import { describe, expect, it } from "vitest";

import { countsFrom } from "./milestones";
import { isEarned, mainDays, notCounted, roleProgress, weekdays, type Build, type RoleRepo } from "./role-checks";

const at = (day: number, hour = 20) => new Date(Date.UTC(2027, 2, day, hour));
/** Fridays. Week 5's class is on March 5, and Sprint 2 is Weeks 5 and 6. */
const classes = [{ week: 4, startsAt: new Date("2027-02-26T20:00:00Z") }, { week: 5, startsAt: at(5) }, { week: 6, startsAt: at(12) }, { week: 7, startsAt: at(19) }];
const dates = { weeks: [5, 6], from: classes[0]!.startsAt, until: at(12), classes };
const build = (day: number, passed: boolean, more: Partial<Build> = {}, hour = 15): Build => ({ workflow: "1", sha: `${day}-${hour}`, passed, scan: false, endedAt: at(day, hour), ...more });
const feature = (done: boolean) => ({ number: 1, title: "A feature", url: "https://github.com/o/r/issues/1", assigneeIds: [], done });
const plan = (...done: boolean[]) => ({ url: "https://github.com/o/r/milestone/1", features: done.map(feature), unseen: false });
const repo = (more: Partial<RoleRepo> = {}): RoleRepo => ({ plans: new Map(), url: "https://github.com/o/r", builds: [], alerts: [], shared: false, ownCommits: new Set(), ...more });
const states = (of: Partial<RoleRepo>, now: Date) => mainDays(repo(of), dates, now).map(({ is }) => is);
const checks = (role: "TPM" | "DEVOPS" | "SECURITY", of: Partial<RoleRepo>, now: Date) => roleProgress(role, repo(of), dates, now)!.checks.map(({ is }) => is);
const earned = (role: "TPM" | "DEVOPS" | "SECURITY", of: Partial<RoleRepo>, now = at(12)) => isEarned(roleProgress(role, repo(of), dates, now), dates, now);

it("has the weekdays after one class, up to the next sprint's", () => {
  expect(weekdays(dates.from, dates.until)).toEqual(["01", "02", "03", "04", "05", "08", "09", "10", "11", "12"].map((day) => `2027-03-${day}`));
});

describe("DevOps", () => {
  it("looks at main at the end of each weekday", () => {
    const builds = [build(1, true), build(3, false), build(3, true, {}, 16), build(6, false), build(7, true)];
    expect(states({ builds }, at(9))).toEqual(["green", "green", "fixed", "green", "green", "green", "green", "ahead", "ahead", "ahead"]);
    expect(checks("DEVOPS", { builds }, at(9))).toEqual(["so far", "so far"]);
    expect(earned("DEVOPS", { builds }, at(9))).toBe(false);
    expect(earned("DEVOPS", { builds })).toBe(true);
  });
  it("is lost when a day ends red, and red today can still be fixed", () => {
    expect(states({ builds: [build(1, true), build(2, false)] }, at(2, 16)).slice(0, 2)).toEqual(["green", "red now"]);
    expect(checks("DEVOPS", { builds: [build(1, true), build(2, false)] }, at(2, 16))).toEqual(["open", "open"]);
    expect(checks("DEVOPS", { builds: [build(1, true), build(2, false), build(3, true)] }, at(4))).toEqual(["missed", "missed"]);
  });
  it("counts each workflow by its newest run, so one that passes doesn't hide one that fails", () => {
    expect(states({ builds: [build(1, false, { workflow: "tests" }), build(1, true, { workflow: "deploy" }, 16)] }, at(2)).at(0)).toBe("red");
  });
  it("needs a build at all", () => {
    expect(earned("DEVOPS", {})).toBe(false);
  });
  it("counts a red build in a shared repo only for the team that it came from", () => {
    const builds = [build(1, true), build(2, false, { sha: "theirs" })];
    expect(states({ builds, shared: true }, at(3)).slice(0, 2)).toEqual(["green", "green"]);
    expect(states({ builds, shared: true, ownCommits: new Set(["theirs"]) }, at(3)).slice(0, 2)).toEqual(["green", "red"]);
  });
});

describe("TPM", () => {
  it("needs every week's milestone finished", () => {
    expect(earned("TPM", { plans: new Map([[5, plan(true)], [6, plan(true, true)]]) })).toBe(true);
    expect(earned("TPM", { plans: new Map([[5, plan(true)], [6, plan(true, false)]]) })).toBe(false);
  });
  it("gives nothing for a week with nothing planned", () => {
    expect(checks("TPM", { plans: new Map([[5, plan(true)]]) }, at(12))).toEqual(["done", "open"]);
    expect(checks("TPM", { plans: new Map([[5, plan(true)], [6, plan()]]) }, at(12))).toEqual(["done", "open"]);
  });
  it("waits with a week that's ahead, because more can be planned for it", () => {
    expect(checks("TPM", { plans: new Map([[5, plan(true)], [6, plan(true)]]) }, at(3))).toEqual(["done", "so far"]);
  });
});

describe("Security", () => {
  const scan = build(2, true, { scan: true });
  const alert = (opened: number, closed: number | null) => ({ kind: "code", openedAt: at(opened), closedAt: closed === null ? null : at(closed) });
  it("needs a scan, and no open alert when a week ends", () => {
    expect(earned("SECURITY", { builds: [scan], alerts: [alert(1, 3), alert(8, 9)] })).toBe(true);
    expect(earned("SECURITY", { alerts: [] })).toBe(false);
    expect(checks("SECURITY", { builds: [scan], alerts: [alert(1, 8)] }, at(12))).toEqual(["done", "missed", "done"]);
    expect(checks("SECURITY", { builds: [scan], alerts: [alert(8, null)] }, at(9))).toEqual(["done", "done", "open"]);
  });
});

it("counts from the semester's start, or from the first class when that's earlier", () => {
  const startsOn = new Date("2027-01-25T00:00:00Z");
  expect(countsFrom({ startsOn }, classes)).toEqual(startsOn);
  expect(countsFrom({ startsOn: at(20) }, classes)).toEqual(new Date("2027-02-19T20:00:00Z"));
  expect(countsFrom({ startsOn: null }, classes)).toEqual(new Date(0));
});

it("says when a role can't be counted, and then nobody earns it", () => {
  expect(notCounted("PLATFORM", false)).not.toBeNull();
  expect(notCounted("SECURITY", true)).not.toBeNull();
  expect([notCounted("TPM", true), notCounted("DEVOPS", true), notCounted("SECURITY", false)]).toEqual([null, null, null]);
  expect(isEarned(roleProgress("PLATFORM", repo(), dates, at(12)), dates, at(12))).toBe(false);
});
