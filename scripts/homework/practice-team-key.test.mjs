// The platform makes keys on the practice router, over HTTP and with a database, and shows each one once.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";

import { PrismaClient } from "../../generated/prisma-node/client";
import { readCodeUse } from "../../lib/ai/classroom-router-usage";
import { createRouterKey, routerWith } from "../../lib/ai/create-router-key";
import { createOwnKey } from "../../lib/ai/own-keys";
import { createAdapter } from "../../lib/db";
import { practiceSettings } from "../local/practice.mjs";
import { PRACTICE_KEY } from "./practice-keys.mjs";
import { startPracticeRouter } from "./stand-in-router.mjs";

const db = new PrismaClient({ adapter: createAdapter(process.env.DATABASE_URL) });
const RUN = `practice-${randomUUID().slice(0, 8)}`;
let router, settings, cohortId, teamId;

beforeAll(async () => {
  router = await startPracticeRouter({ port: 0 });
  settings = practiceSettings(router.port);
  await db.user.create({ data: { id: RUN, name: "Ana", email: `${RUN}@example.test`, role: "FELLOW", status: "ACTIVE" } });
  cohortId = (await db.cohort.create({ data: { slug: RUN, name: RUN, memberships: { create: { userId: RUN, role: "FELLOW" } } } })).id;
  const semesterId = (await db.semester.create({ data: { cohortId, slug: RUN, term: "SPRING", startsOn: new Date() } })).id;
  teamId = (await db.team.create({ data: { cohortId, semesterId, track: "WEB_DEV", name: "Owls", members: { create: { userId: RUN } } } })).id;
});
afterAll(async () => {
  await router?.close();
  await db.auditLog.deleteMany({ where: { actorId: RUN } });
  if (cohortId) await db.cohort.delete({ where: { id: cohortId } });
  await db.user.deleteMany({ where: { id: RUN } });
  await db.$disconnect();
});

const routers = () => ({ maker: routerWith(settings, "CLASSROOM_ROUTER_CREATE_TOKEN"), stopper: routerWith(settings, "CLASSROOM_ROUTER_PAUSE_TOKEN"), readUse: () => readCodeUse(settings) });
const works = async (key) => (await fetch(`${settings.CLASSROOM_ROUTER_URL}/models`, { headers: { authorization: `Bearer ${key}` } })).status;
const listed = async () => (await fetch(settings.CLASSROOM_ROUTER_USAGE_URL, { headers: { authorization: "Bearer practice" } })).text();

it("shows a team's key once, like a person's own", async () => {
  const shown = [];
  for (const [team, end] of [[undefined, expect.any(String)], [{ id: teamId, environment: "STAGING" }, null], [{ id: teamId, environment: "PRODUCTION" }, null]]) {
    const made = await createOwnKey(db, routers(), { userId: RUN, name: "Site", models: ["generate"], ...(team ? { team } : {}) });
    expect(made).toEqual({ ok: true, key: expect.stringContaining(PRACTICE_KEY), name: "Site", expires: end });
    expect(await works(made.key)).toBe(200);
    shown.push(made.key);
  }
  expect(await db.routerKey.count({ where: { teamId } })).toBe(2);
  const list = await listed();
  for (const key of shown) expect(list).not.toContain(key);
});

it("shows a key that staff make without a last day", async () => {
  const made = await createRouterKey(db, routers().maker, { actorId: RUN, userId: RUN, models: ["generate"], lastDay: null });
  expect(made).toMatchObject({ ok: true, linked: true, expires: null, key: expect.stringContaining(PRACTICE_KEY) });
});
