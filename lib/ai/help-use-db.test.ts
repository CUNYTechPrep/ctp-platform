// Who gets what a fellow used of Claude's help, on the fellow's profile, against the
// local Postgres (DATABASE_URL). Fixtures have a per-run suffix and are removed in afterAll.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { createNodeClient } from "../db-node";
import { ROLES } from "../roles";
import type { CodeUse } from "./code-use";
import { hasHelpUse, loadHelpUse } from "./help-use";
import { saveVoiceUse } from "./voice-use";
import { EVERY_STAFF_ACCESS } from "../permissions";
import { inSemester, twoSemesters } from "../dev-data/test-cohort";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) throw new Error("DATABASE_URL is required for the help use tests (see .env)");

const RUN = randomUUID().slice(0, 8);
const NOW = new Date("2027-02-10T17:00:00Z");
const prisma = createNodeClient(DATABASE_URL);
const db = prisma;
const ids = { ana: "", ben: "", cohort: "", item: "" };
const spend = (id: string, used: number) => ({ id: `${RUN}-${id}`, name: `code-${id}`, used, limit: 10 });
const model = (id: string) => ({ id: `${RUN}-${id}`, name: `models-${id}`, parts: [{ name: "image" as const, used: 0.5, limit: 3, unit: "usd" as const, period: "month" as const }] });
const router = vi.fn(async (): Promise<CodeUse> => ({ state: "ok", keys: [spend("ana", 4), spend("ana2", 2), spend("ben", 1)], models: [model("models"), model("ben-models")] }));
const load = async (reader: Parameters<typeof loadHelpUse>[1], fellowId = ids.ana, read = router) => {
  const found = await loadHelpUse(db, reader, fellowId, NOW, read);
  // The link on the profile goes by this one, so the two have to agree in every case here.
  expect(await hasHelpUse(db, reader, fellowId, NOW)).toBe(found !== null);
  return found;
};

beforeAll(async () => {
  for (const name of ["ana", "ben"] as const) ids[name] = (await db.user.create({ data: { name, email: `help-${name}-${RUN}@ctp-test.example`, role: "FELLOW" } })).id;
  ids.cohort = (await db.cohort.create({ data: { name: RUN, ...twoSemesters(`help-${RUN}`) } })).id;
  await db.section.create({ data: { ...inSemester(ids.cohort), name: "Friday", slug: "friday", members: { create: [{ githubLogin: `ana-${RUN}`, role: "FELLOW", userId: ids.ana }] } } });
  ids.item = (await db.homeworkItem.create({ data: { ...inSemester(ids.cohort), slug: `help-${RUN}`, week: 1, position: 1, kind: "CODE", sheetHeading: "Help", versions: { create: { number: 1, title: "A small problem", prompt: "", contentHash: RUN, publishedAt: NOW } } } })).id;
  await db.logRead.create({ data: { itemId: ids.item, userId: ids.ana, tokensIn: 400, tokensOut: 40, createdAt: NOW } });
  await saveVoiceUse(db, { itemId: ids.item, userId: ids.ana, looking: false, now: NOW }, { kind: "QUESTION", seconds: 9, estUsd: 0.0001 });
  await db.routerKey.createMany({ data: [{ routerId: `${RUN}-ana`, kind: "CODE", userId: ids.ana }, { routerId: `${RUN}-ana2`, kind: "CODE", userId: ids.ana }, { routerId: `${RUN}-models`, kind: "MODELS", userId: ids.ana }, { routerId: `${RUN}-ben`, kind: "CODE", userId: ids.ben }] });
});
afterAll(async () => {
  await db.homeworkItem.deleteMany({ where: { id: ids.item } });
  await db.cohort.deleteMany({ where: { id: ids.cohort } });
  await db.user.deleteMany({ where: { id: { in: [ids.ana, ids.ben] } } });
  await prisma.$disconnect();
});

describe("what a fellow used", () => {
  it("is there for the fellow, with their own numbers", async () => {
    const use = await load({ id: ids.ana, roles: ["FELLOW"], ...EVERY_STAFF_ACCESS });
    expect(use).toMatchObject({ own: true, tokens: [{ title: "A small problem", used: { tokensIn: 400, tokensOut: 40 } }], voice: [{ title: "A small problem", used: { questions: 1, seconds: 9 } }], code: [{ id: `${RUN}-ana`, used: 4 }, { id: `${RUN}-ana2`, used: 2 }] });
    expect(use!.models).toEqual([model("models")]);
    expect(use!.limits.map(({ name, quota }) => [name, quota.used])).toContainEqual(["Agent logs", 1]);
    // Nothing about anyone else's keys, also not that they're there.
    expect(JSON.stringify(use)).not.toContain(`${RUN}-ben`);
  });

  it("is there for staff, also with another role", async () => {
    expect(await load({ id: "someone", roles: ["STAFF"], ...EVERY_STAFF_ACCESS })).toMatchObject({ own: false, code: [{ used: 4 }, { used: 2 }] });
    expect(await load({ id: "someone", roles: ["ALUMNI", "STAFF"], ...EVERY_STAFF_ACCESS })).toMatchObject({ own: false });
  });

  it.each(ROLES.filter((role) => role !== "STAFF"))("isn't there for someone else who is %s", async (role) => {
    router.mockClear();
    expect(await load({ id: ids.ben, roles: [role], ...EVERY_STAFF_ACCESS })).toBeNull();
    expect(router).not.toHaveBeenCalled();
  });

  it("isn't there for a signed-out visitor", async () => {
    expect(await load(null)).toBeNull();
  });

  it("has nothing for someone in no section", async () => {
    expect(await load({ id: ids.ben, roles: ["FELLOW"], ...EVERY_STAFF_ACCESS }, ids.ben)).toBeNull();
  });

  it("has only the kinds of key they have, and doesn't ask the router for someone with none", async () => {
    const mine = { userId: ids.ana };
    await db.routerKey.updateMany({ where: { ...mine, kind: "CODE" }, data: { userId: ids.ben } });
    expect(await load({ id: ids.ana, roles: ["FELLOW"], ...EVERY_STAFF_ACCESS })).toMatchObject({ code: null, models: [model("models")] });
    await db.routerKey.updateMany({ where: { routerId: `${RUN}-models` }, data: { userId: ids.ben } });
    router.mockClear();
    expect(await load({ id: ids.ana, roles: ["FELLOW"], ...EVERY_STAFF_ACCESS })).toMatchObject({ code: null, models: null });
    expect(router).not.toHaveBeenCalled();
    await db.routerKey.updateMany({ where: { routerId: { in: ["ana", "ana2", "models"].map((id) => `${RUN}-${id}`) } }, data: mine });
  });

  it("lists every part of keys that share their limits, also when each works for something else", async () => {
    const part = (name: "image" | "speak") => ({ name, used: 0.5, limit: 3, unit: "usd" as const, period: "month" as const });
    const [first, second] = [{ ...spend("ana", 4), parts: [part("image")] }, { ...spend("ana2", 4), shares: `${RUN}-ana`, parts: [part("speak")] }];
    const read = (keys: CodeUse & { state: "ok" }) => load({ id: ids.ana, roles: ["FELLOW"], ...EVERY_STAFF_ACCESS }, ids.ana, vi.fn(async () => keys));
    expect((await read({ state: "ok", keys: [first, second], models: [] }))!.code).toMatchObject([{ name: "code-ana, code-ana2", used: 4, parts: [{ name: "image" }, { name: "speak" }] }]);
    // Without the numbers of one of them, the list would look whole and not be.
    expect((await read({ state: "ok", keys: [first, { ...second, parts: undefined }], models: [] }))!.code).toMatchObject([{ name: "code-ana, code-ana2", parts: undefined }]);
    // One reads no prompts, and the other one's limit still counts for them.
    expect((await read({ state: "ok", keys: [{ ...first, can: ["code", "image"] }, { ...second, can: ["code", "generate"], prompt: { limit: 60_000, own: null } }], models: [] }))!.code).toMatchObject([{ can: ["code", "image", "generate"], prompt: { limit: 60_000 } }]);
    // A key that's stopped spends nothing more.
    expect((await read({ state: "ok", keys: [first, { ...second, state: "off" }], models: [] }))!.code).toMatchObject([{ parts: [{ name: "image" }] }]);
  });

  it("says so when the router has no answer, or doesn't know the key", async () => {
    const answers: CodeUse[] = [{ state: "off" }, { state: "unavailable" }, { state: "ok", keys: [spend("ben", 1)], models: [] }];
    for (const answer of answers) expect(await load({ id: ids.ana, roles: ["FELLOW"], ...EVERY_STAFF_ACCESS }, ids.ana, vi.fn(async () => answer))).toMatchObject({ code: "unavailable", models: "unavailable" });
  });
});
