import { describe, expect, it } from "vitest";

import { isSeat, seatsFor, turnsOf, whyNotSitOut, whyNotStart, whyNotTake, type RolesOf } from "./role-turns";

const ROLES = ["TPM", "DEVOPS", "SECURITY", "PLATFORM"];
const NAMED = ROLES.map((id) => ({ id, name: { TPM: "TPM", DEVOPS: "DevOps", SECURITY: "Security", PLATFORM: "Platform" }[id]! }));
const five = ["Ana", "Ben", "Fatima", "Leo", "Maya"];
const named = (people: readonly string[]) => people.map((id) => ({ id, name: id }));
/** "Ben Ana Leo Fatima": who has the roles in their order, with "-" for nobody. */
const has = (words: string) => new Map(words.split(" ").flatMap((name, at) => (name === "-" ? [] : [[ROLES[at]!, name] as const])));
const sprint = (number: number, words: string, there: readonly string[] = five, over = true): RolesOf => ({ sprint: number, over, holders: has(words), there: new Set(there) });
const open = (people: readonly string[], others: RolesOf[], role: string) => { const { hadIt } = turnsOf(ROLES, people, others); return people.filter((one) => hadIt(one, role) === null); };

describe("whose turn a role is", () => {
  it("is anyone's at first, and then nobody's who had it", () => {
    expect(open(five, [], "TPM")).toEqual(five);
    const first = sprint(1, "Ben Ana Leo Fatima");
    expect(ROLES.map((role) => open(five, [first], role))).toEqual([["Ana", "Fatima", "Leo", "Maya"], ["Ben", "Fatima", "Leo", "Maya"], ["Ana", "Ben", "Fatima", "Maya"], ["Ana", "Ben", "Leo", "Maya"]]);
    // Maya sat out, and that counts like a role.
    const { satOut } = turnsOf(ROLES, five, [first]);
    expect(five.map((one) => satOut(one)?.sprint ?? null)).toEqual([null, null, null, null, 1]);
  });
  it("opens to everyone again once each of them had it", () => {
    const four = ["Ana", "Ben", "Fatima", "Leo"];
    const rounds = ["Ana Ben Fatima Leo", "Ben Ana Leo Fatima", "Fatima Leo Ana Ben", "Leo Fatima Ben Ana"].map((words, at) => sprint(at + 1, words, four));
    expect(open(four, rounds.slice(0, 3), "TPM")).toEqual(["Leo"]);
    for (const role of ROLES) expect(open(four, rounds, role)).toEqual(four);
    // And then it's once each again.
    expect(open(four, [...rounds, sprint(5, "Ana Leo Ben Fatima", four)], "TPM")).toEqual(["Ben", "Fatima", "Leo"]);
  });
  it("doesn't leave a role to someone new alone, who can only have one", () => {
    const four = ["Ana", "Ben", "Fatima", "Leo"];
    const rounds = ["Ana Ben Fatima Leo", "Ben Ana Leo Fatima", "Fatima Leo Ana Ben", "Leo Fatima Ben Ana"].map((words, at) => sprint(at + 1, words, four));
    // Zoe never had any of them. Zoe takes one, and the others go around again.
    for (const role of ROLES) expect(open([...four, "Zoe"], rounds, role)).toEqual([...four, "Zoe"]);
  });
  it("goes by who's on the team now", () => {
    // Everyone who's left had TPM, once the only one who didn't is gone.
    const pair = ["Ana", "Ben"];
    const before = [sprint(1, "Ana Ben Maya Leo"), sprint(2, "Ben Maya Leo Ana")];
    expect(open([...pair, "Leo", "Maya"], before, "TPM")).toEqual(["Leo", "Maya"]);
    expect(open(pair, before, "TPM")).toEqual(pair);
  });
  it("gives someone who wasn't there yet no turn of sitting out, and nobody one while a role was empty", () => {
    const late = sprint(1, "Ben Ana Leo Fatima", ["Ana", "Ben", "Fatima", "Leo"]);
    expect(turnsOf(ROLES, five, [late]).satOut("Maya")).toBeNull();
    expect(turnsOf(ROLES, five, [sprint(1, "Ben Ana Leo -")]).satOut("Maya")).toBeNull();
  });
  it("counts sitting out that the team picked, also before every role has someone", () => {
    const picked: RolesOf = { ...sprint(3, "Ana - - -", five, false), out: new Set(["Ben"]) };
    const { satOut } = turnsOf(ROLES, five, [picked]);
    expect(five.map((one) => satOut(one)?.sprint ?? null)).toEqual([null, 3, null, null, null]);
    expect(whyNotSitOut(turnsOf(ROLES, five, [picked]), { id: "Ben", name: "Ben" })).toBe("Ben sits out in Sprint 3. Someone who hasn't comes first.");
    expect(whyNotSitOut(turnsOf(ROLES, five, [picked]), { id: "Ana", name: "Ana" })).toBeNull();
  });
  it("has a place to sit out for each person more than there are roles", () => {
    expect([3, 4, 5, 6].map((people) => seatsFor(people, 4))).toEqual([[], [], ["SITS_OUT"], ["SITS_OUT", "SITS_OUT_2"]]);
    expect(["SITS_OUT", "SITS_OUT_2", "SITS_OUT_1", "TPM", "SITS_OUTSIDE"].map(isSeat)).toEqual([true, true, false, false, false]);
  });
  it("can always fill every role, whatever each sprint was before", () => {
    // Each sprint takes whoever comes first and can, and starts.
    for (const people of [["Ana"], ["Ana", "Ben"], ["Ana", "Ben", "Leo"], five.slice(0, 4), five, [...five, "Zoe"], [...five, "Zoe", "Yan"]]) {
      const others: RolesOf[] = [];
      for (let number = 1; number <= 7; number++) {
        const turns = turnsOf(ROLES, people, others);
        const ways = (at: number, now: Map<string, string>): Map<string, string> | null => {
          if (at === ROLES.length) return whyNotStart(turns, NAMED, named(people), now) === null ? now : null;
          for (const one of named(people)) if (whyNotTake(turns, NAMED, one, NAMED[at]!, now) === null) { const found = ways(at + 1, new Map([...now, [ROLES[at]!, one.id]])); if (found) return found; }
          return null;
        };
        const holders = ways(0, new Map());
        expect(holders, `${people.length} people, Sprint ${number}`).not.toBeNull();
        others.push({ sprint: number, over: true, holders: holders!, there: new Set(people) });
      }
    }
  });
});

describe("what it says", () => {
  const others = [sprint(1, "Ben Ana Leo Fatima"), sprint(3, "- Leo - -", five, false)];
  const take = (person: string, role: number, now: string, people = five) => whyNotTake(turnsOf(ROLES, people, others), NAMED, { id: person, name: person }, NAMED[role]!, has(now));
  it("is why someone can't take a role", () => {
    expect(take("Ben", 0, "- - - -")).toBe("Ben had TPM in Sprint 1. Someone who hasn't had it comes first.");
    expect(take("Leo", 1, "- - - -")).toBe("Leo has DevOps in Sprint 3. Someone who hasn't had it comes first.");
    expect(take("Leo", 3, "Fatima Leo - -")).toBe("Leo has DevOps in this sprint. Everyone has one role.");
    expect(take("Maya", 0, "- - - -")).toBeNull();
    // Three people have four roles between them.
    expect(take("Leo", 0, "- - - Leo", ["Ana", "Ben", "Leo"])).toBeNull();
    expect(take("Leo", 0, "- - Leo Leo", ["Ana", "Ben", "Leo"])).toBe("Leo has Security and Platform in this sprint. Nobody has more than 2.");
  });
  it("is also the way out, when everyone who's left had the last empty role", () => {
    const [first, now] = [sprint(1, "Ana Ben Leo Fatima", five.slice(0, 4)), has("Ben Leo - Fatima")];
    const four = five.slice(0, 4);
    const turns = turnsOf(ROLES, four, [first, sprint(2, "Leo Fatima Ana Ben", four)]);
    // Only Ana is left, and had Security in Sprint 2.
    expect(turns.hadIt("Ana", "SECURITY")).toEqual({ sprint: 2, over: true });
    const why = whyNotTake(turns, NAMED, { id: "Ana", name: "Ana" }, NAMED[2]!, now, named(four));
    expect(why).toMatch(/^Ana had Security in Sprint 2\. Someone who hasn't had it comes first\. Give (\w+) to Ana first, and then Security to (\w+)\.$/);
    // Someone else who's left can just take it.
    expect(whyNotTake(turns, NAMED, { id: "Ana", name: "Ana" }, NAMED[2]!, has("- Leo - Fatima"), named(four))).toBe("Ana had Security in Sprint 2. Someone who hasn't had it comes first.");
  });
  it("says the way out before the start too, because the list crosses out whoever is left", () => {
    const four = five.slice(0, 4);
    const turns = turnsOf(ROLES, four, [sprint(1, "Ana Ben Leo Fatima", four)]);
    // Only Fatima is left, and had Platform in Sprint 1.
    expect(whyNotStart(turns, NAMED, named(four), has("Leo Ana Ben -"))).toMatch(/^Platform is empty, so the sprint can't start yet\. Whoever is left already had it\. Give (\w+) to Fatima first, and then Platform to (\w+)\.$/);
  });
  it("is what's missing before the start", () => {
    const start = (now: string, people = five) => whyNotStart(turnsOf(ROLES, people, others.slice(0, 1)), NAMED, named(people), has(now));
    expect(start("Fatima Leo Maya -")).toBe("Platform is empty, so the sprint can't start yet.");
    expect(start("- Leo - -")).toBe("TPM, Security, and Platform are empty, so the sprint can't start yet.");
    // Someone who left doesn't have it anymore.
    expect(start("Zoe Leo Maya Ana")).toBe("TPM is empty, so the sprint can't start yet.");
    expect(start("Fatima Leo Maya Fatima")).toBe("Fatima has TPM and Platform. Give one to someone else first.");
    expect(start("Ben Leo Maya Ana")).toBe("Ben had TPM in Sprint 1. Give it to someone who hasn't had it.");
    expect(start("Fatima Leo Ben Ana")).toBe("Maya sat out in Sprint 1. Give them a role, so someone else sits out.");
    expect(start("Fatima Leo Maya Ana")).toBeNull();
  });
});
