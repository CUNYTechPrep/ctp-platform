// The events table against the local Postgres (DATABASE_URL): recordEvent
// writes a row the Data teams can read through analytics.events, and the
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
  it("stores a recorded event and shows it to the Data team reader", async () => {
    await recordEvent(db, "core.profile.viewed", { subjectId: SUBJECT, properties: { viewerRole: "MENTOR" } });

    await sql.query("BEGIN");
    try {
      await sql.query("SET LOCAL ROLE ctp_data_reader");
      const { rows } = await sql.query(
        "select event_name, module, subject_type, properties from analytics.events where subject_id = $1",
        [SUBJECT],
      );
      expect(rows).toEqual([
        { event_name: "core.profile.viewed", module: "core", subject_type: "profile", properties: { viewerRole: "MENTOR" } },
      ]);
    } finally {
      await sql.query("ROLLBACK");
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
