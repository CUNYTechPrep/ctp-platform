// The counts of product events, against the local Postgres. In the year 2091, so nothing else is in the period.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";

import { PrismaClient } from "../../generated/prisma-node/client";
import type { Db } from "../auth/store";
import { createAdapter } from "../db";
import { readEventCounts } from "./read-events";

const prisma = new PrismaClient({ adapter: createAdapter(process.env.DATABASE_URL!) });
const RUN = `dashboard-${randomUUID().slice(0, 8)}`;
const NOW = new Date("2091-03-16T12:00:00Z");

beforeAll(async () => {
  const at = ["2091-03-09T23:59:59Z", "2091-03-10T00:00:00Z", "2091-03-10T23:59:59Z", "2091-03-16T11:00:00Z", "2091-03-16T13:00:00Z"];
  await prisma.event.createMany({ data: at.map((time, index) => ({ id: `${RUN}-${index}`, name: "core.profile.updated", module: "core", occurredAt: new Date(time) })) });
});
afterAll(async () => {
  await prisma.event.deleteMany({ where: { id: { startsWith: RUN } } });
  await prisma.$disconnect();
});

it("counts whole days in UTC, from the first day until now", async () => {
  expect(await readEventCounts(prisma as unknown as Db, 7, NOW)).toEqual([
    { day: "2091-03-10", name: "core.profile.updated", count: 2 },
    { day: "2091-03-16", name: "core.profile.updated", count: 1 },
  ]);
});
