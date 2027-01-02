import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { countsFrom } from "./milestones";
import { aboutThem, devOpsClasses, GOOD_WEEK, mainAt, notCounted, roleOutcome, roleProgress, SHARED_CODE, type Build, type Pull, type RoleRepo } from "./role-checks";

const at = (day: number, hour = 20) => new Date(Date.UTC(2027, 2, day, hour));
/** Fridays. Week 5's class is on March 5, and Sprint 2 is Weeks 5 and 6. */
const classes = [{ week: 4, startsAt: new Date("2027-02-26T20:00:00Z") }, { week: 5, startsAt: at(5) }, { week: 6, startsAt: at(12) }, { week: 7, startsAt: at(19) }];
const dates = { weeks: [5, 6], from: classes[0]!.startsAt, until: at(12), classes };
const build = (day: number, passed: boolean, more: Partial<Build> = {}, hour = 15): Build => ({ workflow: "1", sha: `${day}-${hour}`, passed, scan: false, endedAt: at(day, hour), ...more });
const feature = (done: boolean) => ({ number: 1, title: "A feature", url: "https://github.com/o/r/issues/1", assigneeIds: [], done });
const plan = (...done: boolean[]) => ({ url: "https://github.com/o/r/milestone/1", features: done.map(feature), unseen: false });
const repo = (more: Partial<RoleRepo> = {}): RoleRepo => ({ plans: new Map(), url: "https://github.com/o/r", builds: [], alerts: [], pulls: [], reviews: [], shared: false, ownCommits: new Set(), ...more });
const checks = (role: "TPM" | "DEVOPS" | "SECURITY", of: Partial<RoleRepo>, now: Date) => roleProgress(role, repo(of), dates, now)!.checks.map(({ is }) => is);
const good = (role: "TPM" | "DEVOPS" | "SECURITY", of: Partial<RoleRepo>, now = at(12), pickedAt: Date | null = null) => roleProgress(role, repo(of), dates, now, { pickedAt })!.good;

it("says the same about somebody else", () => {
  expect(aboutThem("You reviewed 3. 1 is waiting for you.")).toBe("They reviewed 3. 1 is waiting for them.");
  expect(aboutThem("Your team picked you after the sprint's last class, so this one isn't counted.")).toBe("Their team picked them after the sprint's last class, so this one isn't counted.");
  const all = (["TPM", "DEVOPS", "SECURITY", "PLATFORM"] as const).flatMap((role) => [notCounted(role, true), notCounted(role, false), ...(roleProgress(role, repo({ shared: role === "PLATFORM" }), dates, at(12))?.checks.flatMap(({ goal, now }) => [goal, now]) ?? [])]).concat(Object.values(GOOD_WEEK));
  for (const text of all) if (text) expect(aboutThem(text)).not.toMatch(/\byou/i);
});

describe("DevOps", () => {
  const next = new Date("2027-03-19T20:00:00Z");
  it("takes main being green when one class starts, and a red one doesn't undo it", () => {
    // Red in the middle of a week is nobody's business if it's green by class.
    const builds = [build(1, true), build(3, false), build(5, true), build(8, false)];
    expect(checks("DEVOPS", { builds }, at(12))).toEqual(["done", "missed"]);
    expect(good("DEVOPS", { builds })).toBe("good");
    expect(good("DEVOPS", { builds }, at(9))).toBe("good");
    expect(checks("DEVOPS", { builds: [build(1, false), build(8, true)] }, at(12))).toEqual(["missed", "done"]);
    expect(good("DEVOPS", { builds: [build(1, false)] })).toBe("none");
    expect(good("DEVOPS", {})).toBe("none");
  });
  it("looks at the moment that class starts, in builds that ended by then", () => {
    expect(mainAt(repo({ builds: [build(5, false, {}, 19), build(5, true, {}, 20)] }), at(5))).toBe("green");
    expect(mainAt(repo({ builds: [build(5, false, {}, 19), build(5, true, {}, 21)] }), at(5))).toBe("red");
    expect(mainAt(repo({ builds: [build(5, true, {}, 21)] }), at(5))).toBe("unknown");
  });
  it("says until when a red one can be made good", () => {
    const { checks: rows, good: is } = roleProgress("DEVOPS", repo({ builds: [build(1, true), build(4, false)] }), dates, at(4))!;
    expect(rows[0]).toEqual({ goal: "Main is green when your Week 5 class starts", now: "Main is red now. Get it green before class on Friday.", is: "open" });
    expect(rows[1]).toMatchObject({ is: "so far" });
    expect(is).toBe("can");
  });
  it("leaves out a class from before they were picked, and then counts the next sprint's first one too", () => {
    const weeks = (pickedAt: Date | null) => devOpsClasses(dates, pickedAt).map(({ week }) => week);
    expect(weeks(null)).toEqual([5, 6]);
    // In class right before the sprint starts.
    expect(weeks(at(-2, 21))).toEqual([5, 6]);
    expect(weeks(at(5, 21))).toEqual([6, 7]);
    // In the last sprint there's no next one.
    expect(devOpsClasses({ ...dates, classes: classes.slice(0, 3) }, at(5, 21)).map(({ week }) => week)).toEqual([6]);
    // Without a class in Week 6, Week 7's is the one that ends the sprint, and the next sprint's first one. So it counts.
    const without = { ...dates, until: at(19), classes: [...classes.filter(({ week }) => week !== 6), { week: 8, startsAt: at(26) }] };
    expect([null, at(5, 21)].map((pickedAt) => devOpsClasses(without, pickedAt).map(({ week }) => week))).toEqual([[5, 7], [7]]);
    // One of an earlier week never does, also when the sprint has no class at all.
    expect(devOpsClasses({ ...without, classes: without.classes.filter(({ week }) => week !== 5) }, at(-6)).map(({ week }) => week)).toEqual([7]);
    const picked = at(5, 21);
    const red = [build(9, false)];
    expect(good("DEVOPS", { builds: red }, at(12), picked)).toBe("can");
    expect(roleOutcome(roleProgress("DEVOPS", repo({ builds: red }), dates, at(12), { pickedAt: picked })!)).toBe("waiting");
    expect(good("DEVOPS", { builds: [...red, build(18, true)] }, next, picked)).toBe("good");
    expect(good("DEVOPS", { builds: red }, next, picked)).toBe("none");
  });
  it("counts each workflow by its newest run, so one that passes doesn't hide one that fails", () => {
    expect(mainAt(repo({ builds: [build(1, false, { workflow: "tests" }), build(1, true, { workflow: "deploy" }, 16)] }), at(2))).toBe("red");
  });
  it("counts a red build in a shared repo only for the team that it came from", () => {
    const builds = [build(1, true), build(2, false, { sha: "theirs" })];
    expect(mainAt(repo({ builds, shared: true }), at(3))).toBe("green");
    expect(mainAt(repo({ builds, shared: true, ownCommits: new Set(["theirs"]) }), at(3))).toBe("red");
  });
});

describe("TPM", () => {
  it("takes one finished milestone, whichever week it's in", () => {
    expect(good("TPM", { plans: new Map([[5, plan(true)], [6, plan(true, false)]]) })).toBe("good");
    expect(good("TPM", { plans: new Map([[5, plan(false)], [6, plan(true)]]) })).toBe("good");
    expect(good("TPM", { plans: new Map([[5, plan(false)], [6, plan(true, false)]]) })).toBe("none");
  });
  it("gives nothing for a week with nothing planned", () => {
    expect(checks("TPM", { plans: new Map([[5, plan(true)]]) }, at(12))).toEqual(["done", "open"]);
    expect(good("TPM", { plans: new Map([[5, plan()]]) })).toBe("none");
  });
  it("waits with a week that's ahead, because more can be planned for it", () => {
    expect(checks("TPM", { plans: new Map([[5, plan(false)], [6, plan(true)]]) }, at(3))).toEqual(["so far", "so far"]);
    expect(good("TPM", { plans: new Map([[6, plan(true)]]) }, at(3))).toBe("can");
  });
});

describe("Security", () => {
  const scan = build(2, true, { scan: true });
  const alert = (opened: number, closed: number | null) => ({ kind: "code", openedAt: at(opened), closedAt: closed === null ? null : at(closed) });
  it("takes a scan, and one week that ends with no open alert", () => {
    expect(checks("SECURITY", { builds: [scan], alerts: [alert(1, 8)] }, at(12))).toEqual(["done", "missed", "done"]);
    expect(good("SECURITY", { builds: [scan], alerts: [alert(1, 8)] })).toBe("good");
    expect(checks("SECURITY", { builds: [scan], alerts: [alert(8, null)] }, at(9))).toEqual(["done", "done", "open"]);
    expect(good("SECURITY", { builds: [scan], alerts: [alert(8, null)] })).toBe("good");
    expect(good("SECURITY", { builds: [scan], alerts: [alert(1, null)] })).toBe("none");
  });
  it("gives nothing while no scan ran, and it can still run", () => {
    expect(good("SECURITY", { alerts: [] })).toBe("none");
    expect(good("SECURITY", { alerts: [] }, at(9))).toBe("can");
    expect(good("SECURITY", { builds: [scan] }, at(4))).toBe("can");
  });
});

describe("Platform", () => {
  const pull = (number: number, merged: number | null, more: Partial<Pull> = {}): Pull => ({ number, sharedCode: true, own: true, authorId: "bo", mergedAt: merged === null ? null : at(merged), isOpen: merged === null, reverts: null, ...more });
  const review = (number: number, day: number, approved = true, reviewerId = "ana") => ({ pull: number, reviewerId, approved, submittedAt: at(day, 15) });
  const platform = (of: Partial<RoleRepo>, now = at(12), shared = true) => {
    const progress = roleProgress("PLATFORM", repo({ shared, ...of }), dates, now, { gitHubIds: ["ana"] });
    return { is: progress?.checks.map(({ is }) => is), now: progress?.checks.map((one) => one.now), good: progress?.good };
  };
  it("takes one week in which they reviewed each of the team's before it merged", () => {
    expect(platform({ pulls: [pull(1, 3), pull(2, 9)], reviews: [review(1, 3), review(2, 8, false)] })).toMatchObject({ is: ["done", "done"], good: "good" });
    expect(platform({ pulls: [pull(1, 3), pull(2, 9)], reviews: [review(1, 3), review(2, 10)] })).toMatchObject({ is: ["done", "missed"], now: ["You reviewed 1.", "1 pull request merged without your review."], good: "good" });
    expect(platform({ pulls: [pull(1, 3), pull(2, 4)], reviews: [review(1, 3)] })).toMatchObject({ is: ["missed", "missed"], good: "none" });
    expect(platform({ pulls: [pull(1, 3)], reviews: [review(1, 3, true, "someone else")] }).good).toBe("none");
  });
  it("counts a review from the week before the pull request merged", () => {
    expect(platform({ pulls: [pull(1, 9)], reviews: [review(1, 4)] }).is).toEqual(["done", "done"]);
  });
  it("leaves out their own, another team's, and ones that touch nothing shared", () => {
    const others = [pull(2, 4, { authorId: "ana" }), pull(3, 4, { own: false }), pull(4, 4, { sharedCode: false }), pull(5, 17), pull(6, null, { isOpen: false })];
    expect(platform({ pulls: [pull(1, 3), ...others], reviews: [review(1, 3)] }).is).toEqual(["done", "missed"]);
  });
  it("takes one of another team's in a week where the team has none, and gives nothing for no review", () => {
    expect(platform({ pulls: [pull(1, null, { own: false })], reviews: [review(1, 5)] }).good).toBe("good");
    expect(platform({ pulls: [pull(1, 3, { sharedCode: false })], reviews: [review(1, 3)] })).toMatchObject({ is: ["missed", "missed"], good: "none" });
  });
  it("says how it's going while the sprint is on", () => {
    expect(platform({}, at(3))).toMatchObject({ is: ["open", "so far"], now: ["You haven't reviewed one this week yet. One of another team's counts too.", "The week starts after class on Friday, March 5 at 3:00 PM."], good: "can" });
    expect(platform({ pulls: [pull(1, 3), pull(2, null)], reviews: [review(1, 3)] }, at(4))).toMatchObject({ is: ["open", "so far"], good: "can" });
    expect(platform({ pulls: [pull(1, 3)], reviews: [review(1, 3)] }, at(8))).toMatchObject({ is: ["so far", "open"], good: "holds" });
  });
  it("loses only the week of the approval that was reverted, and not one with only a comment", () => {
    const pulls = [pull(1, 3), pull(9, 11, { sharedCode: false, own: false, reverts: 1 })];
    expect(platform({ pulls, reviews: [review(1, 3)] })).toMatchObject({ is: ["missed", "missed"], good: "none" });
    expect(platform({ pulls: [...pulls, pull(2, 9)], reviews: [review(1, 3), review(2, 8)] })).toMatchObject({ is: ["missed", "done"], good: "good" });
    expect(platform({ pulls, reviews: [review(1, 3, false)] }).good).toBe("good");
    // After the sprint's last class it doesn't count anymore.
    expect(platform({ pulls: [pulls[0]!, { ...pulls[1]!, mergedAt: at(13) }], reviews: [review(1, 3)] }, at(14)).good).toBe("good");
  });
  it("is only for teams that share a repo", () => {
    expect(platform({ pulls: [pull(1, 3)], reviews: [review(1, 3)] }, at(12), false).is).toBeUndefined();
  });
  it("goes by the label that the check sets, and that the repo has", () => {
    expect(readFileSync("scripts/protected-code/answer.mjs", "utf8")).toContain(`const SHARED_CODE = "${SHARED_CODE}";`);
    expect(readFileSync(".github/labels.json", "utf8")).toContain(`"name": "${SHARED_CODE}"`);
  });
});

it("measures a week from the class before it, also after a week without one", () => {
  const late = { weeks: [5, 6], from: classes[0]!.startsAt, until: at(19), classes: [classes[0]!, classes[1]!, { week: 6, startsAt: at(19) }] };
  const alerts = [{ kind: "code", openedAt: at(8), closedAt: null }];
  expect(roleProgress("SECURITY", repo({ alerts, builds: [build(2, true, { scan: true })] }), late, at(9))!.checks.map(({ is }) => is)).toEqual(["done", "done", "open"]);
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
  expect(roleProgress("PLATFORM", repo(), dates, at(12))).toBeNull();
});
