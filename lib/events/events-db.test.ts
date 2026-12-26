// The events table against the local Postgres (DATABASE_URL): recordEvent
// writes a row the Data teams can read through analytics.events, and the
// database refuses a name that breaks the convention even if the app check is
// bypassed. Rows are removed in afterAll.
import { createHash } from "node:crypto";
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
        "select event_name, module, subject_type, properties from analytics.events where subject_id = md5($1)",
        [SUBJECT],
      );
      expect(rows).toEqual([
        { event_name: "core.profile.viewed", module: "core", subject_type: "profile", properties: { viewerRole: "MENTOR" } },
      ]);
    } finally {
      await sql.query("ROLLBACK");
    }
  });

  it("doesn't let a reader match a page they opened to the person whose page it is", async () => {
    const make = (name: string) => db.user.create({ data: { name, email: `${name}-${SUBJECT}@ctp-test.example`, profile: { create: { slug: `${name}-${SUBJECT}`.slice(0, 40) } } }, include: { profile: true } });
    const [owner, viewer] = [await make("owner"), await make("viewer")];
    try {
      const about = { subjectId: owner.profile!.id };
      await recordEvent(db, "core.profile.viewed", { ...about, actorId: viewer.id, properties: { viewerRole: "FELLOW" } });
      await recordEvent(db, "core.profile.updated", { ...about, actorId: owner.id, properties: { visibility: "PLATFORM", skillCount: 0, hasBio: false, hasLinkedin: false } });
      await sql.query("BEGIN");
      await sql.query("SET LOCAL ROLE ctp_data_reader");
      const { rows } = await sql.query("select event_name, person_id, subject_id from analytics.events where person_id = any($1) order by event_name", [[owner.id, viewer.id]]);
      // The id itself holds the moment the profile was made, which analytics.profiles shows next to its owner.
      expect(rows).toEqual([
        { event_name: "core.profile.updated", person_id: owner.id, subject_id: null },
        { event_name: "core.profile.viewed", person_id: viewer.id, subject_id: createHash("md5").update(owner.profile!.id).digest("hex") },
      ]);
    } finally {
      await sql.query("ROLLBACK");
      await db.event.deleteMany({ where: { actorId: { in: [owner.id, viewer.id] } } });
      await db.user.deleteMany({ where: { id: { in: [owner.id, viewer.id] } } });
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
