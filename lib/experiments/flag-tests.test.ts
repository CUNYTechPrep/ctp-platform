import { describe, expect, it } from "vitest";

import { decideVariant } from "./assign";
import { compare } from "./compare";
import { asExperiment, startTestSchema, versionsSchema } from "./flag-tests";
import { problemsWith } from "./registry";

const half = [{ key: "off", weight: 50 }, { key: "on", weight: 50 }];
const test = { id: "abc123", versions: half, endsAt: new Date("2027-04-01T00:00:00Z") };
const before = new Date("2027-03-20T00:00:00Z");
const after = new Date("2027-04-02T00:00:00Z");

describe("versions", () => {
  it("takes two to five that add up to 100%", () => {
    expect(versionsSchema.safeParse(half).success).toBe(true);
    expect(versionsSchema.safeParse([{ key: "blue", weight: 20 }, { key: "green", weight: 80 }]).success).toBe(true);
    for (const wrong of [half.slice(0, 1), [half[0], half[0]], [{ key: "off", weight: 50 }, { key: "on", weight: 40 }], [{ key: "holdout", weight: 50 }, half[1]], [{ key: "Not this", weight: 50 }, half[1]], Array.from({ length: 6 }, (_, at) => ({ key: `v${at}`, weight: at === 0 ? 50 : 10 }))]) expect(versionsSchema.safeParse(wrong).success, JSON.stringify(wrong)).toBe(false);
  });

  it("needs an event that people make happen, an end and what someone expects", () => {
    const start = { key: "a_flag", versions: half, metric: "core.profile.updated", expects: "More saves, because it's shorter.", days: 28, percent: 100, roles: ["FELLOW"], seen: before.toISOString() };
    expect(startTestSchema.safeParse(start).success).toBe(true);
    for (const wrong of [{ metric: "experiments.exposure.logged" }, { metric: "made.up.event" }, { days: 365 }, { expects: "More" }, { percent: 0 }, { more: 1 }]) expect(startTestSchema.safeParse({ ...start, ...wrong }).success, JSON.stringify(wrong)).toBe(false);
  });
});

describe("who gets which", () => {
  it("is an experiment like the others", () => {
    expect(problemsWith({ ...asExperiment(test), hypothesis: "Something" })).toEqual([]);
  });

  it("splits people as planned, and the same after its end", async () => {
    const people = Array.from({ length: 2000 }, (_, at) => `person-${at}`);
    const during = await Promise.all(people.map((personId) => decideVariant(asExperiment(test), { personId }, before)));
    const later = await Promise.all(people.map((personId) => decideVariant(asExperiment(test, true), { personId }, after)));
    expect(later.map(({ variant }) => variant)).toEqual(during.map(({ variant }) => variant));
    const on = during.filter(({ variant }) => variant === "on").length;
    expect(on).toBeGreaterThan(900);
    expect(on).toBeLessThan(1100);
    expect((await decideVariant(asExperiment(test), { personId: "new" }, after)).enrolled).toBe(false);
  });
});

describe("two versions next to each other", () => {
  it("says more or less only when it can't well be chance", () => {
    expect(compare({ people: 200, did: 40 }, { people: 200, did: 80 })).toMatchObject({ difference: 20, says: "more" });
    expect(compare({ people: 200, did: 80 }, { people: 200, did: 40 })).toMatchObject({ difference: -20, says: "less" });
    expect(compare({ people: 10, did: 2 }, { people: 10, did: 4 })).toMatchObject({ difference: 20, says: "unclear" });
    expect(compare({ people: 5, did: 0 }, { people: 5, did: 0 })).toMatchObject({ difference: 0, says: "unclear" });
  });
});
