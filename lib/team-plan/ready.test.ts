import { describe, expect, it } from "vitest";

import { calledOf, readyToStart } from "./ready";
import type { SprintFeature, SprintWork } from "./sprint";

const people = ["Ana Lima", "Ben Cole", "Leo Park"].map((name, at) => ({ member: name.slice(0, 3).toLowerCase(), name, you: at === 0, linked: true }));
const held = (name: string, who: string | null) => ({ id: name.toUpperCase(), name, not: [], holder: who === null ? null : { member: who.slice(0, 3).toLowerCase(), name: who } });
const feature = (number: number, who: string[], more: Partial<SprintFeature> = {}): SprintFeature => ({ number, title: `Feature ${number}`, url: `https://github.com/a/b/issues/${number}`, done: false, late: false, nobody: who.length === 0, size: "small", pulls: [], who: who.map((name) => ({ member: people.find((one) => one.name === name)?.member ?? null, name })), ...more }) as SprintFeature;
const workOf = (features: SprintFeature[]) => ({ weeks: [{ week: 5, due: null, url: null, features, others: [] }] }) as unknown as SprintWork;
const team = { plan: { text: { goal: "Search works.", away: "", waitsOn: "" }, at: "2027-03-01T21:00:00.000Z", by: null }, work: workOf([feature(1, ["Ana Lima"]), feature(2, ["Ben Cole"]), feature(3, ["Leo Park"])]), roles: [held("TPM", "Ana Lima"), held("DevOps", "Ben Cole")], out: [{ id: "SITS_OUT", holder: { member: "leo", name: "Leo Park" }, byItself: true, not: [] }], people };
const says = (more: object) => readyToStart({ ...team, ...more } as unknown as Parameters<typeof readyToStart>[0]).map(({ name, done, says: words }) => [name, done, words]);

describe("what a team has before the start", () => {
  it("is one line each", () => {
    expect(says({})).toEqual([["Goal", true, "Search works."], ["Work", true, "3 issues, 3 points, and everyone has something."], ["Roles", true, "Ana is TPM and Ben has DevOps. Leo sits out."]]);
  });
  it("says what's still open", () => {
    expect(says({ plan: null, work: workOf([]), roles: [held("TPM", "Ana Lima"), held("DevOps", null)], out: [{ id: "SITS_OUT", holder: null, byItself: false, not: [] }] })).toEqual([["Goal", false, "You haven't written one yet."], ["Work", false, "No issue is in this sprint yet."], ["Roles", false, "DevOps is still empty, and Ben and Leo have nothing yet."]]);
    expect(says({ work: workOf([feature(1, ["Ana Lima", "Ben Cole"]), feature(2, [])]) })[1]).toEqual(["Work", true, "2 issues, 2 points. Leo has nothing yet."]);
    expect(says({ work: workOf([feature(1, ["Ana Lima"]), feature(2, ["Ben Cole"]), feature(3, ["Leo Park"]), feature(4, [])]) })[1]).toEqual(["Work", true, "4 issues, 4 points. Nobody has one of them yet."]);
  });
  it("isn't done with the roles while one of them has to change", () => {
    expect(says({ needs: "Ana has two. Give one to someone else first." })[2]).toEqual(["Roles", false, "Ana is TPM and Ben has DevOps. Leo sits out."]);
  });
  it("goes by the person and not by the name, and says nothing about someone whose GitHub account we don't know", () => {
    const twins = [...people, { member: "ana2", name: "Ana Lima", you: false, linked: true }];
    expect(says({ people: twins })[1]).toEqual(["Work", true, "3 issues, 3 points. Ana Lima has nothing yet."]);
    const work = workOf([feature(1, ["Ana Lima"]), feature(2, ["Ben Cole"]), feature(3, ["Someone else"])]);
    expect(says({ work, people: people.map((one) => ({ ...one, linked: one.member !== "leo" })) })[1]).toEqual(["Work", true, "3 issues, 3 points."]);
  });
  it("leaves out the work without the app", () => {
    expect(says({ work: null }).map(([name]) => name)).toEqual(["Goal", "Roles"]);
  });
});

it("calls people by their first name, unless two have the same", () => {
  const called = calledOf([...people, { member: "an2", name: "Ana Reyes" }]);
  expect([called("ben", "Ben Cole"), called("ana", "Ana Lima"), called(null, "Gus Hale")]).toEqual(["Ben", expect.stringMatching(/^Ana L/), "Gus Hale"]);
});
