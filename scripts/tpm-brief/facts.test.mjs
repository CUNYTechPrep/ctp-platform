import { describe, expect, it } from "vitest";
import { teamFacts, toFeatures, toMoves, weekOf } from "./facts.mjs";
import { SAMPLE_EVENTS, SAMPLE_ISSUES } from "./sample.mjs";
import { TEAMS } from "./teams.mjs";

const team = (id) => TEAMS.find((entry) => entry.id === id);
const numbers = (features) => features.map((feature) => feature.number);
const issue = (number, extra = {}) => ({
  number,
  title: `Feature ${number}`,
  html_url: `https://example.com/${number}`,
  state: "open",
  state_reason: null,
  closed_at: null,
  milestone: null,
  labels: [{ name: "type: feature" }, { name: "module: events" }],
  ...extra,
});
const facts = (id, today, issues, events = []) => teamFacts(team(id), { today, features: toFeatures(issues), moves: toMoves(events) });

describe("weekOf", () => {
  it("reads the class week from a milestone's title", () => {
    expect(weekOf("Week 5")).toBe(5);
    expect(weekOf("week 12: containers")).toBe(12);
    for (const title of ["Week 14", "Week 0", "Week 100", "Demo night", undefined]) expect(weekOf(title)).toBe(null);
  });
});

describe("toFeatures", () => {
  it("keeps planned features only", () => {
    const kept = toFeatures([
      issue(1),
      issue(2, { labels: [{ name: "type: bug" }, { name: "module: events" }] }),
      issue(3, { pull_request: {} }),
      issue(4, { state: "closed", state_reason: "not_planned" }),
      issue(5, { state: "closed", state_reason: "duplicate" }),
      issue(6, { state: "closed", state_reason: "completed" }),
      issue(7, { labels: ["Type: Feature"] }),
      issue(8, { labels: ["Type: Feature", "live coding"] }),
    ]);
    expect(numbers(kept)).toEqual([1, 6, 7]);
  });

  it("drops everything about a person", () => {
    const [feature] = toFeatures([issue(1, { user: { login: "maya" }, assignees: [{ login: "maya" }], closed_by: { login: "maya" } })]);
    expect(JSON.stringify(feature).includes("maya")).toBe(false);
  });
});

describe("teamFacts", () => {
  it("sorts the sample into done, late, next and unscheduled", () => {
    const events = facts("events", "2027-03-09", SAMPLE_ISSUES, SAMPLE_EVENTS);
    expect(events.next).toEqual({ week: 6, day: "2027-03-12" });
    expect([events.total, events.left, events.classesLeft]).toEqual([3, 2, 8]);
    expect(numbers(events.newlyDone)).toEqual([110]);
    expect(numbers(events.dueNow)).toEqual([112]);
    expect(events.moved.map(({ number, from, week }) => [number, from, week])).toEqual([[111, 6, 8]]);
    expect(numbers(facts("showcase", "2027-03-09", SAMPLE_ISSUES).late)).toEqual([104]);
    expect(numbers(facts("admin", "2027-03-09", SAMPLE_ISSUES).noWeek)).toEqual([109]);
  });

  it("calls a feature late only once that section's class has passed", () => {
    const due = [issue(1, { milestone: { title: "Week 5" } })];
    expect(facts("events", "2027-03-05", due).late).toEqual([]);
    expect(numbers(facts("events", "2027-03-05", due).dueNow)).toEqual([1]);
    expect(numbers(facts("events", "2027-03-09", due).late)).toEqual([1]);
  });

  it("counts a feature with two of the team's labels once", () => {
    const both = [issue(1, { labels: [{ name: "type: feature" }, { name: "module: events" }, { name: "module: notifications" }] })];
    expect(facts("events", "2027-03-09", both).total).toBe(1);
    expect(facts("matching", "2027-03-09", both).total).toBe(0);
  });

  it("says nothing moved for a first week, an old change, or a week put back", () => {
    const now = [issue(1, { milestone: { title: "Week 8" } })];
    const change = (event, week, at) => ({ event, issue: { number: 1 }, milestone: { title: `Week ${week}` }, created_at: at });
    const moved = (...events) => facts("events", "2027-03-09", now, events).moved;
    expect(moved(change("milestoned", 8, "2027-03-08T10:00:00Z"))).toEqual([]);
    expect(moved(change("demilestoned", 6, "2027-03-01T10:00:00Z"), change("milestoned", 8, "2027-03-01T10:00:00Z"))).toEqual([]);
    expect(
      moved(
        change("demilestoned", 8, "2027-03-08T10:00:00Z"),
        change("milestoned", 9, "2027-03-08T10:00:00Z"),
        change("demilestoned", 9, "2027-03-08T11:00:00Z"),
        change("milestoned", 8, "2027-03-08T11:00:00Z"),
      ),
    ).toEqual([]);
  });

  it("goes by the order of changes made in the same second", () => {
    const at = "2027-03-08T10:00:00Z";
    const change = (id, event, week) => ({ id, event, issue: { number: 1 }, milestone: { title: `Week ${week}` }, created_at: at });
    const back = [change(4, "milestoned", 6), change(3, "demilestoned", 8), change(2, "milestoned", 8), change(1, "demilestoned", 6)];
    expect(facts("events", "2027-03-09", [issue(1, { milestone: { title: "Week 6" } })], back).moved).toEqual([]);
  });

  it("counts something done during a late run once, in the next brief", () => {
    const closed = [issue(1, { state: "closed", closed_at: "2027-03-09T14:18:00Z" })];
    expect(numbers(facts("events", "2027-03-09", closed).newlyDone)).toEqual([]);
    expect(numbers(facts("events", "2027-03-12", closed).newlyDone)).toEqual([1]);
    expect(numbers(facts("events", "2027-03-16", closed).newlyDone)).toEqual([]);
  });

  it("shows a feature that lost its week, and stops after the last class", () => {
    const lost = facts("events", "2027-03-09", [issue(1)], [{ event: "demilestoned", issue: { number: 1 }, milestone: { title: "Week 6" }, created_at: "2027-03-08T10:00:00Z" }]);
    expect(lost.moved.map(({ from, week }) => [from, week])).toEqual([[6, null]]);
    expect(facts("events", "2027-05-15", [])).toBe(null);
  });
});
