// The events table against the local Postgres (DATABASE_URL): recordEvent
// writes a row that analytics.event_counts counts, and the
// database refuses a name that breaks the convention even if the app check is
// bypassed. Rows are removed in afterAll.
import "dotenv/config";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "../../generated/prisma-node/client";
import { createAdapter } from "../db";
import { recordEvent } from "./record";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) throw new Error("DATABASE_URL is required for the events tests (see .env)");

const db = new PrismaClient({ adapter: createAdapter(DATABASE_URL) });
const sql = new pg.Client({ connectionString: DATABASE_URL });
const SUBJECT = `events-test-${Date.now()}`;

beforeAll(async () => {
  await sql.connect();
});

afterAll(async () => {
  await db.event.deleteMany({ where: { subjectId: SUBJECT } });
  await db.$disconnect();
  await sql.end();
});

describe("events table", () => {
  it("stores a recorded event, and shows the software factory teams how many there were that day", async () => {
    // Far back, so nothing else is counted on these days.
    const day = "1999-03-04";
    const viewer = await db.user.create({ data: { name: "viewer", email: `viewer-${SUBJECT}@ctp-test.example`, role: "MENTOR" } });
    try {
      for (const actorId of [viewer.id, viewer.id, undefined]) await recordEvent(db, "core.profile.viewed", { subjectId: SUBJECT, actorId, properties: { viewerRole: actorId ? "MENTOR" : null } });
      await db.event.updateMany({ where: { subjectId: SUBJECT }, data: { occurredAt: new Date(`${day}T15:00:00Z`) } });
      await sql.query("BEGIN");
      await sql.query("SET LOCAL ROLE ctp_data_reader");
      const { rows } = await sql.query("select event_name, module, role, events::int, people::int from analytics.event_counts where day = $1 order by role nulls last", [day]);
      expect(rows).toEqual([
        { event_name: "core.profile.viewed", module: "core", role: "MENTOR", events: 2, people: 1 },
        { event_name: "core.profile.viewed", module: "core", role: null, events: 1, people: 0 },
      ]);
    } finally {
      await sql.query("ROLLBACK");
      await db.event.deleteMany({ where: { subjectId: SUBJECT } });
      await db.user.delete({ where: { id: viewer.id } });
    }
  });

  it.each([
    ["a name with two parts", "core.viewed", "core"],
    ["a module that does not match the name", "core.profile.viewed", "admin"],
  ])("refuses %s at the database", async (_label, name, module) => {
    await expect(
      sql.query("insert into events (id, name, module, \"subjectId\") values ($1, $2, $3, $4)", [
        `${SUBJECT}-${module}-${name}`,
        name,
        module,
        SUBJECT,
      ]),
    ).rejects.toThrow(/events_name_format/);
  });

  it("refuses properties that are not a JSON object at the database", async () => {
    await expect(
      sql.query("insert into events (id, name, module, properties, \"subjectId\") values ($1, 'core.profile.viewed', 'core', '[1]', $2)", [
        `${SUBJECT}-array`,
        SUBJECT,
      ]),
    ).rejects.toThrow(/events_properties_object/);
  });
});
