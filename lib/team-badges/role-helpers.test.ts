import { describe, expect, it } from "vitest";

import { redTimes, roleHelper, type HelperRepo } from "./role-helpers";

const at = (day: number, hour = 15) => new Date(Date.UTC(2094, 2, day, hour));
const NOW = at(12);
const URL = "https://github.com/a/b";
const build = (id: string, day: number, passed: boolean, more = {}) => ({ id, workflow: "101", name: "Tests", sha: `sha-${id}`, passed, scan: false, endedAt: at(day), ...more });
const pull = (number: number, more = {}) => ({ number, title: `Pull ${number}`, draft: false, sharedCode: true, own: false, authorId: "7001", mergedAt: null as Date | null, isOpen: true, reverts: null, ...more });
const repo = (more: Partial<HelperRepo>): HelperRepo => ({ url: URL, plans: new Map(), builds: [], alerts: [], pulls: [], reviews: [], shared: false, ownCommits: new Set(), ...more });

describe("main", () => {
  it("is red from the first red run of a workflow until its next green one", () => {
    const builds = [build("1", 1, true), build("2", 2, false), build("3", 3, false), build("4", 4, true, { workflow: "102", name: null }), build("5", 5, true), build("6", 8, false)];
    expect(redTimes(repo({ builds }), NOW).map(({ url, from, fixed }) => [url, from, fixed])).toEqual([[`${URL}/actions/runs/2`, at(2), at(5)], [`${URL}/actions/runs/6`, at(8), null]]);
    expect(roleHelper("DEVOPS", repo({ builds }), at(6), NOW)).toMatchObject({ main: "red", red: [{ from: at(8) }], latest: [{ workflow: "Tests", at: at(8) }, { at: at(5) }, { workflow: "A workflow without a name" }, {}, {}] });
    expect(roleHelper("DEVOPS", repo({ builds: builds.slice(0, 5) }), at(6), NOW)).toMatchObject({ main: "green", red: [] });
    expect(roleHelper("DEVOPS", repo({}), at(6), NOW)).toMatchObject({ main: "unknown" });
  });

  it("says whose change it was only in a repo that teams share", () => {
    const builds = [build("1", 8, false)];
    expect(redTimes(repo({ builds }), NOW)[0]!.own).toBeNull();
    expect(redTimes(repo({ builds, shared: true }), NOW)[0]!.own).toBe(false);
    expect(redTimes(repo({ builds, shared: true, ownCommits: new Set(["sha-1"]) }), NOW)[0]!.own).toBe(true);
  });
});

describe("security", () => {
  const alerts = [{ kind: "code", openedAt: at(3), closedAt: null }, { kind: "dependabot", openedAt: at(5), closedAt: null }, { kind: "dependabot", openedAt: at(2), closedAt: null }, { kind: "code", openedAt: at(1), closedAt: at(2) }];
  it("has how many alerts are open and since when, and the last scan of main", () => {
    expect(roleHelper("SECURITY", repo({ alerts, builds: [build("1", 4, true, { scan: true }), build("2", 9, true)] }), at(6), NOW)).toEqual({ role: "SECURITY", url: URL, scan: { at: at(4), passed: true }, alerts: [{ kind: "code", open: 1, since: at(3) }, { kind: "dependencies", open: 2, since: at(2) }], pulls: null });
  });
  it("says nothing of the alerts in a repo that teams share", () => {
    expect(roleHelper("SECURITY", repo({ alerts, shared: true, pulls: [pull(1)] }), at(6), NOW)).toMatchObject({ alerts: null, pulls: [{ number: 1 }] });
  });
});

describe("shared code", () => {
  const pulls = [pull(1), pull(2, { own: true }), pull(3, { sharedCode: false }), pull(4, { isOpen: false }), pull(5, { isOpen: false, mergedAt: at(8) }), pull(6, { isOpen: false, mergedAt: at(4) })];
  const reviews = [{ pull: 1, reviewerId: "7002", approved: true, submittedAt: at(9) }];
  it("has what waits, the team's own first, and what merged in the sprint", () => {
    expect(roleHelper("PLATFORM", repo({ pulls, reviews, shared: true }), at(6), NOW)).toMatchObject({ open: [{ number: 2, own: true, waits: "no review yet" }, { number: 1, own: false }], merged: [{ number: 5 }] });
  });
  it("has none in a repo of the team's own", () => expect(roleHelper("PLATFORM", repo({ pulls }), at(6), NOW)).toBeNull());
  it("never says who", () => expect(JSON.stringify((["DEVOPS", "SECURITY", "PLATFORM"] as const).map((role) => roleHelper(role, repo({ pulls, reviews, shared: true }), at(6), NOW)))).not.toMatch(/700[12]|author|reviewer/i));
});
