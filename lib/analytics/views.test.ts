// The masked analytics views against the local Postgres (DATABASE_URL), as the
// ctp_data_reader role the Data teams get. Needs the migrations applied
// (pnpm db:deploy) and a user that may SET ROLE (the local and CI user is a
// superuser).
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import "dotenv/config";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) throw new Error("DATABASE_URL is required for the analytics view tests (see .env)");

/**
 * Column names that would expose a person. A view in the analytics schema may
 * not have one, so a later migration cannot leak a field by accident. "name"
 * columns are allowed only for cohorts and organizations, which are not people.
 * A yes/no flag about a field (has_bio, by_email) is fine: it is boolean, so it
 * cannot carry the field's value.
 */
const PERSONAL_COLUMN =
  /email(?!_verified)|github_?login|^name$|full_?name|bio|headline|pronoun|location|address|phone|image|avatar_?key|url|token|password|secret|ip_?address|user_?agent|metadata/i;

const client = new pg.Client({ connectionString: DATABASE_URL });

beforeAll(async () => {
  await client.connect();
});

afterAll(async () => {
  await client.end();
});

/** Runs fn inside a transaction as ctp_data_reader, then rolls back. */
async function asReader<T>(fn: () => Promise<T>): Promise<T> {
  await client.query("BEGIN");
  try {
    await client.query("SET LOCAL ROLE ctp_data_reader");
    return await fn();
  } finally {
    await client.query("ROLLBACK");
  }
}

describe("analytics schema", () => {
  it("has no personal columns in any view", async () => {
    const { rows } = await client.query<{ table_name: string; column_name: string; data_type: string }>(
      "select table_name, column_name, data_type from information_schema.columns where table_schema = 'analytics'",
    );
    expect(rows.length).toBeGreaterThan(0);
    const leaks = rows
      .filter((row) => row.data_type !== "boolean" && PERSONAL_COLUMN.test(row.column_name))
      .map((row) => `${row.table_name}.${row.column_name}`);
    expect(leaks).toEqual([]);
  });

  it("holds only views, so no copy of personal data is stored there", async () => {
    const { rows } = await client.query<{ table_name: string; table_type: string }>(
      "select table_name, table_type from information_schema.tables where table_schema = 'analytics'",
    );
    expect(rows.filter((row) => row.table_type !== "VIEW")).toEqual([]);
  });

  it("lets the reader count people by role through the views", async () => {
    const rows = await asReader(async () => {
      const result = await client.query<{ role: string; n: string }>(
        "select role, count(*) as n from analytics.people group by role",
      );
      return result.rows;
    });
    expect(rows.length).toBeGreaterThan(0);
  });

  it("lets the reader join profiles and cohort memberships by person_id", async () => {
    const rows = await asReader(async () => {
      const result = await client.query(
        `select m.track, count(*) as n
           from analytics.cohort_memberships m
           join analytics.profiles p using (person_id)
          group by m.track`,
      );
      return result.rows;
    });
    expect(Array.isArray(rows)).toBe(true);
  });

  it.each(["users", "profiles", "sessions", "accounts", "verifications", "invitations", "audit_logs"])(
    "refuses the reader on public.%s",
    async (table) => {
      await expect(asReader(() => client.query(`select 1 from public.${table} limit 1`))).rejects.toThrow(
        /permission denied/,
      );
    },
  );

  it("refuses writes through the views", async () => {
    await expect(
      asReader(() => client.query("update analytics.people set role = 'STAFF'")),
    ).rejects.toThrow(/permission denied/);
  });
});
