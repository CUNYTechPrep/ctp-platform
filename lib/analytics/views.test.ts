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
  /email|github|(?<!cohort_|organization_)name|bio|headline|pronoun|location|address|phone|image|avatar_?key|url|token|password|secret|ip_?address|user_?agent|metadata|skill(?!_count)/i;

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

  it("holds only plain views, so no copy of personal data is stored there", async () => {
    // pg_class, not information_schema: information_schema leaves out materialized views.
    const { rows } = await client.query<{ relname: string; relkind: string }>(
      `select c.relname, c.relkind
         from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'analytics' and c.relkind <> 'v'`,
    );
    expect(rows).toEqual([]);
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
    // The seed gives every generated fellow a profile and a membership.
    expect(rows.length).toBeGreaterThan(0);
  });

  it("gives the reader no rights on any app table", async () => {
    const { rows } = await client.query<{ tablename: string; readable: boolean }>(
      `select tablename,
              has_table_privilege('ctp_data_reader', format('public.%I', tablename), 'SELECT,INSERT,UPDATE,DELETE') as readable
         from pg_tables where schemaname = 'public'`,
    );
    expect(rows.length).toBeGreaterThan(5);
    expect(rows.filter((row) => row.readable).map((row) => row.tablename)).toEqual([]);
  });

  it("refuses the reader on public.users when it tries", async () => {
    await expect(asReader(() => client.query("select 1 from public.users limit 1"))).rejects.toThrow(/permission denied/);
  });

  it("gives the reader no write rights on any view", async () => {
    const { rows } = await client.query<{ viewname: string; writable: boolean }>(
      `select viewname,
              has_table_privilege('ctp_data_reader', format('analytics.%I', viewname), 'INSERT,UPDATE,DELETE,TRUNCATE') as writable
         from pg_views where schemaname = 'analytics'`,
    );
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.filter((row) => row.writable).map((row) => row.viewname)).toEqual([]);
    await expect(asReader(() => client.query("update analytics.people set role = 'STAFF'"))).rejects.toThrow(/permission denied/);
  });
});
