import { describe, expect, it } from "vitest";
import { inPercent, pickWeighted, unitInterval } from "./bucket";
import { decideVariant } from "./assign";
import { flagAppliesTo, settingCounts } from "./flags";
import { EXPERIMENTS, HOLDOUT, problemsWith, type ExperimentDefinition } from "./registry";
import { EVENT_CATALOG } from "../events/catalog";

const base: ExperimentDefinition = {
  key: "test_experiment",
  owner: "tests",
  hypothesis: "Something changes.",
  primaryMetric: "core.profile.updated",
  unit: "PERSON",
  roles: [],
  status: "running",
  holdoutPercent: 0,
  trafficPercent: 100,
  salt: "salt-1",
  variants: [
    { key: "control", weight: 1, description: "A" },
    { key: "treatment", weight: 1, description: "B" },
  ],
};

const ids = Array.from({ length: 4000 }, (_, i) => `person-${i}`);

async function shares(definition: ExperimentDefinition, role: "FELLOW" | "MENTOR" = "FELLOW") {
  const counts: Record<string, number> = {};
  for (const personId of ids) {
    const decision = await decideVariant(definition, { personId, roles: [role] });
    const key = decision.enrolled ? decision.variant : `out:${decision.reason}`;
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return Object.fromEntries(Object.entries(counts).map(([k, n]) => [k, n / ids.length]));
}

describe("bucketing", () => {
  it("is stable and spread over [0, 1)", async () => {
    expect(await unitInterval("x")).toBe(await unitInterval("x"));
    const values = await Promise.all(ids.slice(0, 1000).map((id) => unitInterval(id)));
    const low = values.filter((v) => v < 0.5).length / values.length;
    expect(low).toBeGreaterThan(0.44);
    expect(low).toBeLessThan(0.56);
  });

  it("handles 0 and 100 percent exactly", async () => {
    expect(await inPercent("x", 0)).toBe(false);
    expect(await inPercent("x", 100)).toBe(true);
  });

  it("picks by relative weight", () => {
    const options = [
      { key: "a", weight: 1 },
      { key: "b", weight: 3 },
    ];
    expect(pickWeighted(0.2, options)).toBe("a");
    expect(pickWeighted(0.3, options)).toBe("b");
    expect(pickWeighted(0.9999, options)).toBe("b");
  });
});

describe("decideVariant", () => {
  it("splits an A/B test about evenly", async () => {
    const result = await shares(base);
    expect(result.control).toBeGreaterThan(0.46);
    expect(result.treatment).toBeGreaterThan(0.46);
  });

  it("follows A/B/n weights", async () => {
    const result = await shares({
      ...base,
      variants: [
        { key: "control", weight: 2, description: "" },
        { key: "b", weight: 1, description: "" },
        { key: "c", weight: 1, description: "" },
      ],
    });
    expect(result.control).toBeGreaterThan(0.46);
    expect(result.control).toBeLessThan(0.54);
    expect(result.b).toBeGreaterThan(0.21);
    expect(result.c).toBeGreaterThan(0.21);
  });

  it("holds out about the holdout share and marks it", async () => {
    const result = await shares({ ...base, holdoutPercent: 10 });
    expect(result[HOLDOUT]).toBeGreaterThan(0.08);
    expect(result[HOLDOUT]).toBeLessThan(0.12);
  });

  it("ramps by traffic share, leaving the rest out on the control", async () => {
    const result = await shares({ ...base, trafficPercent: 20 });
    expect(result["out:outside_traffic"]).toBeGreaterThan(0.76);
    expect(result["out:outside_traffic"]).toBeLessThan(0.84);
  });

  it("gives the same unit the same variant every time", async () => {
    const first = await decideVariant(base, { personId: "person-7", roles: ["FELLOW"] });
    for (let i = 0; i < 5; i += 1) expect(await decideVariant(base, { personId: "person-7", roles: ["FELLOW"] })).toEqual(first);
  });

  it("reshuffles when the salt changes", async () => {
    const a = await shares(base);
    const before = await Promise.all(ids.slice(0, 200).map((personId) => decideVariant(base, { personId, roles: ["FELLOW"] })));
    const after = await Promise.all(
      ids.slice(0, 200).map((personId) => decideVariant({ ...base, salt: "salt-2" }, { personId, roles: ["FELLOW"] })),
    );
    const moved = before.filter((d, i) => d.variant !== after[i].variant).length;
    expect(a.control).toBeGreaterThan(0);
    expect(moved).toBeGreaterThan(60);
  });

  it("gives the control and enrols nobody when not running, outside its dates, or for other roles", async () => {
    expect(await decideVariant({ ...base, status: "draft" }, { personId: "p", roles: ["FELLOW"] })).toEqual({
      enrolled: false,
      variant: "control",
      reason: "not_running",
    });
    expect(
      (await decideVariant({ ...base, endsAt: "2026-01-01" }, { personId: "p", roles: ["FELLOW"] }, new Date("2026-02-01"))).enrolled,
    ).toBe(false);
    expect(
      (await decideVariant({ ...base, startsAt: "2027-01-01" }, { personId: "p", roles: ["FELLOW"] }, new Date("2026-12-31"))).enrolled,
    ).toBe(false);
    expect(await decideVariant({ ...base, roles: ["FELLOW"] }, { personId: "p", roles: ["MENTOR"] })).toMatchObject({
      enrolled: false,
      reason: "not_eligible",
    });
    expect(await decideVariant(base, {})).toMatchObject({ enrolled: false, reason: "no_unit" });
  });

  it("assigns logged-out visitors by visitor id", async () => {
    const visitor = { ...base, unit: "VISITOR" as const };
    expect((await decideVariant(visitor, { visitorId: "v-1" })).enrolled).toBe(true);
    expect((await decideVariant(visitor, { personId: "p-1" })).enrolled).toBe(false);
  });
});

describe("the experiment registry", () => {
  it.each(EXPERIMENTS.map((e) => [e.key, e] as const))("%s is valid", (_key, experiment) => {
    expect(problemsWith(experiment)).toEqual([]);
    expect(Object.keys(EVENT_CATALOG)).toContain(experiment.primaryMetric);
  });

  it("has unique keys", () => {
    const keys = EXPERIMENTS.map((e) => e.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("catches broken definitions", () => {
    expect(
      problemsWith({
        ...base,
        key: "Bad Key",
        holdoutPercent: 120,
        variants: [
          { key: "holdout", weight: 0, description: "" },
          { key: "holdout", weight: 1, description: "" },
        ],
      }),
    ).toEqual(
      expect.arrayContaining([
        "key must be snake_case",
        "variant keys must be unique",
        '"holdout" is reserved',
        "variant holdout needs a positive weight",
        "holdoutPercent must be between 0 and 100",
      ]),
    );
  });
});

describe("settingCounts", () => {
  it("goes by who set a locked flag, in the list or not, and by the list for any other one", () => {
    const counts = (key: string, setWhileLocked: boolean, locked: string[]) => settingCounts({ key, setWhileLocked }, locked);
    for (const key of ["practice_new_welcome", "not_in_the_list"]) {
      expect(counts(key, true, [key])).toBe(true);
      expect(counts(key, false, [key])).toBe(false);
    }
    for (const setWhileLocked of [true, false]) {
      expect(counts("practice_new_welcome", setWhileLocked, [])).toBe(true);
      expect(counts("not_in_the_list", setWhileLocked, [])).toBe(false);
    }
  });
});

describe("flagAppliesTo", () => {
  const flag = { key: "practice_new_welcome", enabled: true, rolloutPercent: 100, roles: [] as ("FELLOW" | "STAFF")[], setWhileLocked: false };

  it("is off when missing or disabled", async () => {
    expect(await flagAppliesTo(null, { personId: "p" })).toBe(false);
    expect(await flagAppliesTo({ ...flag, enabled: false }, { personId: "p" })).toBe(false);
  });

  it("filters by role", async () => {
    const staffOnly = { ...flag, roles: ["STAFF" as const] };
    expect(await flagAppliesTo(staffOnly, { personId: "p", roles: ["STAFF"] })).toBe(true);
    expect(await flagAppliesTo(staffOnly, { personId: "p", roles: ["FELLOW"] })).toBe(false);
  });

  it("rolls out to a stable share that only grows", async () => {
    const at10 = await Promise.all(ids.slice(0, 1000).map((personId) => flagAppliesTo({ ...flag, rolloutPercent: 10 }, { personId })));
    const at50 = await Promise.all(ids.slice(0, 1000).map((personId) => flagAppliesTo({ ...flag, rolloutPercent: 50 }, { personId })));
    expect(at10.filter(Boolean).length).toBeGreaterThan(70);
    expect(at10.filter(Boolean).length).toBeLessThan(130);
    expect(at10.every((on, i) => !on || at50[i])).toBe(true);
  });

  it("gives logged-out visitors only fully rolled-out flags", async () => {
    expect(await flagAppliesTo(flag, {})).toBe(true);
    expect(await flagAppliesTo({ ...flag, rolloutPercent: 99 }, {})).toBe(false);
  });
});
