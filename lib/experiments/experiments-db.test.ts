// Sticky assignment, one-time exposure and flags against the local Postgres
// (DATABASE_URL). Rows are removed in afterAll.
import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createNodeClient } from "../db-node";
import { assignWith, logExposure } from "./assign";
import type { FlagKey } from "./flag-list";
import { isFlagEnabled } from "./flags";
import type { ExperimentDefinition } from "./registry";

const FLAG = vi.hoisted(() => `test_flag_${Math.random().toString(36).slice(2, 10)}` as FlagKey);
vi.mock("./flag-list", () => ({ isListed: (key: string) => key === FLAG }));

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) throw new Error("DATABASE_URL is required for the experiment tests (see .env)");

const db = createNodeClient(DATABASE_URL);
const RUN = `t${Date.now()}`;
const KEY = `test_${RUN}`;

const definition: ExperimentDefinition = {
  key: KEY,
  owner: "tests",
  hypothesis: "Something changes.",
  primaryMetric: "core.profile.updated",
  unit: "PERSON",
  roles: [],
  status: "running",
  holdoutPercent: 0,
  trafficPercent: 100,
  salt: RUN,
  variants: [
    { key: "control", weight: 1, description: "A", config: { size: 1 } },
    { key: "treatment", weight: 1, description: "B", config: { size: 2 } },
  ],
};

let personId = "";

beforeAll(async () => {
  const user = await db.user.create({ data: { name: "Exposure Test", email: `${RUN}@ctp-test.example` } });
  personId = user.id;
});

afterAll(async () => {
  await db.event.deleteMany({ where: { subjectId: KEY } });
  await db.user.deleteMany({ where: { email: `${RUN}@ctp-test.example` } });
  await db.experimentAssignment.deleteMany({ where: { experimentKey: KEY } });
  await db.featureFlag.deleteMany({ where: { key: FLAG } });
  await db.$disconnect();
});

describe("experiment assignment in the database", () => {
  it("stores the first decision and keeps it when the weights change", async () => {
    const first = await assignWith(db, definition, { personId: `${RUN}-a` });
    expect(first.enrolled).toBe(true);
    const flipped: ExperimentDefinition = {
      ...definition,
      variants: definition.variants.map((v) => ({ ...v, weight: v.key === first.variant ? 0.0001 : 1000 })),
    };
    const again = await assignWith(db, flipped, { personId: `${RUN}-a` });
    expect(again.variant).toBe(first.variant);
    expect(again.config).toEqual(first.variant === "control" ? { size: 1 } : { size: 2 });
    expect(await db.experimentAssignment.count({ where: { experimentKey: KEY } })).toBe(1);
  });

  it("writes the exposure event once per unit", async () => {
    const assignment = await assignWith(db, definition, { personId });
    expect(await logExposure(db, assignment)).toBe(true);
    expect(await logExposure(db, assignment)).toBe(false);
    const mine = await db.event.findMany({ where: { name: "experiments.exposure.logged", subjectId: KEY } });
    expect(mine).toHaveLength(1);
    expect(mine[0].actorId).toBe(personId);
    expect(mine[0].properties).toEqual({ experiment: KEY, variant: assignment.variant, unit: "person" });
  });

  it("does not store or expose units that are not enrolled", async () => {
    const draft = { ...definition, status: "draft" as const };
    const assignment = await assignWith(db, draft, { personId: `${RUN}-c` });
    expect(assignment).toMatchObject({ enrolled: false, variant: "control" });
    expect(await logExposure(db, assignment)).toBe(false);
    expect(await db.experimentAssignment.count({ where: { experimentKey: KEY, unitId: `${RUN}-c` } })).toBe(0);
  });
});

describe("feature flags in the database", () => {
  it("reads a flag and treats one without a row as off", async () => {
    expect(await isFlagEnabled(db, FLAG, { personId: "p" })).toBe(false);
    await db.featureFlag.create({ data: { key: FLAG, description: "test", enabled: true, roles: ["STAFF"] } });
    expect(await isFlagEnabled(db, FLAG, { personId: "p", roles: ["STAFF"] })).toBe(true);
    expect(await isFlagEnabled(db, FLAG, { personId: "p", roles: ["FELLOW"] })).toBe(false);
  });
});
