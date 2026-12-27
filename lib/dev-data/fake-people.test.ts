import { describe, expect, it } from "vitest";
import { isReservedEmail } from "./reserved-email";
import { DEFAULT_COUNTS, createRandom, generateFakePeople } from "./fake-people";

describe("generateFakePeople", () => {
  const people = generateFakePeople();

  it("makes the default number of people for each role", () => {
    const total = Object.values(DEFAULT_COUNTS).reduce((sum, n) => sum + n, 0);
    expect(people).toHaveLength(total);
    const byRole = (role: string) => people.filter((p) => p.role === role).length;
    expect(byRole("FELLOW")).toBe(DEFAULT_COUNTS.webDevFellows + DEFAULT_COUNTS.dataScienceFellows);
    expect(byRole("MENTOR")).toBe(DEFAULT_COUNTS.mentors);
    expect(byRole("ALUMNI")).toBe(DEFAULT_COUNTS.alumni);
    expect(byRole("STAFF")).toBe(DEFAULT_COUNTS.staff);
    expect(byRole("EPL_PARTNER")).toBe(DEFAULT_COUNTS.eplPartners);
  });

  it("gives the same people for the same seed and different people for another", () => {
    expect(generateFakePeople()).toEqual(people);
    expect(generateFakePeople(1).map((p) => p.name)).not.toEqual(people.map((p) => p.name));
  });

  it("only uses reserved email domains and example- GitHub logins", () => {
    for (const person of people) {
      expect(isReservedEmail(person.email)).toBe(true);
      if (person.githubLogin !== null) expect(person.githubLogin.startsWith("example-")).toBe(true);
    }
  });

  it("keeps emails, logins and names unique", () => {
    const unique = (values: (string | null)[]) => new Set(values.filter((v) => v !== null)).size;
    const logins = people.map((p) => p.githubLogin).filter((v) => v !== null);
    expect(unique(people.map((p) => p.email))).toBe(people.length);
    expect(unique(people.map((p) => p.name))).toBe(people.length);
    expect(unique(logins)).toBe(logins.length);
  });

  it("puts every fellow in the current cohort with a track", () => {
    for (const fellow of people.filter((p) => p.role === "FELLOW")) {
      expect(fellow.cohort?.slug).toBe("c12");
      expect(fellow.cohort?.track).not.toBeNull();
    }
  });

  it("has a few fellows of each track who switched after fall", () => {
    for (const track of ["WEB_DEV", "DATA_SCIENCE"] as const) {
      const switched = people.filter(({ cohort }) => cohort?.track === track && cohort.fallTrack);
      expect(switched.length).toBeGreaterThan(0);
      expect(switched.every(({ cohort }) => cohort?.fallTrack !== track)).toBe(true);
    }
  });

  it("has a few of each track whose spring track isn't decided yet", () => {
    for (const track of ["WEB_DEV", "DATA_SCIENCE"] as const) expect(people.filter(({ cohort }) => cohort?.track === track && cohort.undecided).length).toBeGreaterThan(0);
  });

  it("puts partners at an organization and outside cohorts", () => {
    for (const person of people.filter((p) => p.role === "EPL_PARTNER")) {
      expect(person.organization).not.toBeNull();
      expect(person.cohort).toBeNull();
    }
  });
});

describe("createRandom", () => {
  it("returns numbers in [0, 1) and repeats for the same seed", () => {
    const a = createRandom(7);
    const b = createRandom(7);
    for (let i = 0; i < 100; i += 1) {
      const value = a();
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
      expect(b()).toBe(value);
    }
  });
});
