// What a query gives back leaves out the fields marked `@protected` in the schema, unless it names them. Against the
// local Postgres (DATABASE_URL), in a transaction that's taken back.

import "dotenv/config";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, expectTypeOf, it } from "vitest";

import { createPrismaClient, type Db, type Tx } from "./db";
import { createNodeClient } from "./db-node";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required for this test (see .env)");
const db = createNodeClient(url);
afterAll(() => db.$disconnect());

class TakenBack extends Error {}
/** Someone with a badge, in a cohort they were dropped from. */
async function withSomeone(look: (tx: Tx, id: string, email: string) => Promise<void>): Promise<void> {
  const email = `left-out-${randomUUID()}@ctp-test.example`;
  const work = db.$transaction(async (tx) => {
    const cohort = await tx.cohort.create({ data: { name: "Left out", slug: `left-out-${randomUUID()}` } });
    const { id } = await tx.user.create({ data: { name: "Ada", email, badges: { create: { kind: "LEVEL", level: 2 } }, cohortMemberships: { create: { cohortId: cohort.id, role: "FELLOW", droppedAt: new Date() } } } });
    await look(tx, id, email);
    throw new TakenBack();
  });
  await expect(work).rejects.toThrow(TakenBack);
}

describe("the default", () => {
  it("goes with every client", () => {
    const found = execFileSync("git", ["grep", "--untracked", "-lE", "new PrismaClient|Prisma\\.TransactionClient", "--", "*.ts", "*.tsx", ":!scripts/protected-code"], { encoding: "utf8" }).trim().split("\n");
    expect(found.filter((path) => path !== "lib/protected-fields-db.test.ts").sort()).toEqual(["lib/db-node.ts", "lib/db.ts"]);
  });

  it("is in the types too, so code that needs one doesn't build without naming it", () => {
    type Person = NonNullable<Awaited<ReturnType<typeof whole>>>;
    const whole = (tx: Db | Tx) => tx.user.findFirst();
    const worker = (client: ReturnType<typeof createPrismaClient>) => client.user.findFirst({ omit: { email: false } });
    expectTypeOf<Person>().not.toHaveProperty("email");
    expectTypeOf<NonNullable<Awaited<ReturnType<typeof worker>>>>().toHaveProperty("email");
  });
});

describe("a query", () => {
  it("doesn't give them back, also through another table", () =>
    withSomeone(async (tx, id) => {
      expect(await tx.user.findUnique({ where: { id } })).not.toHaveProperty("email");
      const [person] = await tx.user.findMany({ where: { id }, include: { cohortMemberships: { include: { user: true } }, badges: true } });
      const [place] = person!.cohortMemberships;
      expect(person!.badges).toHaveLength(1);
      expect(person!.badges[0]).not.toHaveProperty("level");
      expect(place).not.toHaveProperty("droppedAt");
      expect(place!.user).toMatchObject({ id, name: "Ada" });
      expect(place!.user).not.toHaveProperty("email");
      expect((await tx.badge.findFirstOrThrow({ where: { userId: id }, select: { user: true } })).user).not.toHaveProperty("email");
      expect(await tx.user.findFirst({ where: { id }, omit: { name: true } })).not.toHaveProperty("email");
    }));

  it("doesn't when it changes something either", () =>
    withSomeone(async (tx, id, email) => {
      const more = (name: string) => ({ name, email: `${name}-${email}` });
      const back = [
        await tx.user.update({ where: { id }, data: { name: "Bo" } }),
        await tx.user.create({ data: more("a") }),
        await tx.user.upsert({ where: { email }, create: more("b"), update: {} }),
        ...(await tx.user.createManyAndReturn({ data: [more("c")] })),
        ...(await tx.user.updateManyAndReturn({ where: { id }, data: { name: "Cy" } })),
        await tx.user.delete({ where: { email: more("a").email } }),
      ];
      expect(back).toHaveLength(6);
      for (const row of back) expect(row).not.toHaveProperty("email");
    }));

  it("does when it names them, and can still look for them", () =>
    withSomeone(async (tx, id, email) => {
      expect(await tx.user.findUnique({ where: { email }, select: { email: true } })).toEqual({ email });
      expect(await tx.user.findUnique({ where: { id }, omit: { email: false } })).toMatchObject({ name: "Ada", email });
      expect(await tx.badge.findFirst({ where: { userId: id }, select: { level: true, user: { select: { email: true } } } })).toEqual({ level: 2, user: { email } });
    }));
});
