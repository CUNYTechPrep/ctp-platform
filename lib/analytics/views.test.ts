// The masked analytics views against the local Postgres (DATABASE_URL), as the
// ctp_data_reader role the Data teams get. Needs the migrations applied
// (pnpm db:deploy) and a user that may SET ROLE (the local and CI user is a
// superuser).
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import "dotenv/config";
import { looksPersonal } from "./personal-fields";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) throw new Error("DATABASE_URL is required for the analytics view tests (see .env)");

/**
 * Every view's columns are checked with looksPersonal() (personal-fields.ts),
 * so a later migration cannot leak a field by accident. A yes/no flag about a
 * field (has_bio, by_email) is fine: it is boolean, so it cannot carry the value.
 */
const client = new pg.Client({ connectionString: DATABASE_URL });

const ONE_FELLOW = `
  insert into public.users (id, name, email, role, "updatedAt") values ('views-test', 'Views Test', 'views-test@ctp-test.example', 'FELLOW', now());
  insert into public.profiles (id, "userId", "updatedAt") values ('views-test', 'views-test', now());
  insert into public.cohorts (id, name, slug, "updatedAt") values ('views-test', 'Views Test', 'views-test', now());
  insert into public.semesters (id, "cohortId", term, slug, "updatedAt") values ('views-fall', 'views-test', 'FALL', 'views-fall', now()), ('views-spring', 'views-test', 'SPRING', 'views-spring', now());
  insert into public.cohort_memberships (id, "userId", "cohortId", role, "updatedAt") values ('views-test', 'views-test', 'views-test', 'FELLOW', now());
  insert into public.semester_tracks ("membershipId", "semesterId", track, "updatedAt") values ('views-test', 'views-fall', 'DATA_SCIENCE', now()), ('views-test', 'views-spring', 'WEB_DEV', now());
`;

beforeAll(async () => {
  await client.connect();
});

afterAll(async () => {
  await client.end();
});

/** Runs fn inside a transaction as ctp_data_reader, then rolls back. There's one fellow to read, who is only there in this transaction, like whatever else `rows` adds. */
async function asReader<T>(fn: () => Promise<T>, rows = ""): Promise<T> {
  await client.query("BEGIN");
  try {
    await client.query(ONE_FELLOW + rows);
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
      .filter((row) => row.data_type !== "boolean" && looksPersonal(row.column_name))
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

  it("lets the reader join people and cohort memberships by person_id", async () => {
    const rows = await asReader(async () => (await client.query("select p.role, m.track from analytics.cohort_memberships m join analytics.people p using (person_id) where m.cohort_id = 'views-test'")).rows);
    // The latest semester's, and once, so nobody is counted in two tracks.
    expect(rows).toEqual([{ role: "FELLOW", track: "WEB_DEV" }]);
    const tracks = await asReader(async () => (await client.query("select s.term, t.track from analytics.semester_tracks t join analytics.semesters s using (semester_id) where t.cohort_id = 'views-test' order by s.term")).rows);
    expect(tracks).toEqual([{ term: "FALL", track: "DATA_SCIENCE" }, { term: "SPRING", track: "WEB_DEV" }]);
  });

  it("puts a person_id only next to who someone is, never next to what they did or filled in", async () => {
    const { rows } = await client.query<{ table_name: string; columns: string }>(
      `select table_name, string_agg(column_name, ' ' order by ordinal_position) as columns
         from information_schema.columns
        where table_schema = 'analytics' and table_name in (select table_name from information_schema.columns where table_schema = 'analytics' and column_name in ('person_id', 'unit_id'))
        group by table_name order by table_name`,
    );
    expect(Object.fromEntries(rows.map(({ table_name, columns }) => [table_name, columns]))).toEqual({
      cohort_memberships: "person_id cohort_id role track joined_on",
      experiment_assignments: "experiment_key unit_type unit_id variant assigned_on first_exposed_on",
      organization_memberships: "person_id organization_id joined_on",
      people: "person_id role roles email_verified has_github joined_on",
      semester_tracks: "person_id cohort_id semester_id track",
    });
  });

  it("has days and no times, and no ids of events, profiles or invitations", async () => {
    const { rows } = await client.query<{ name: string }>(
      `select table_name || '.' || column_name as name
         from information_schema.columns
        where table_schema = 'analytics' and (data_type like 'timestamp%' or (column_name like '%\\_id' and column_name not in ('person_id', 'unit_id', 'cohort_id', 'semester_id', 'organization_id')))`,
    );
    // A flag isn't about a person.
    expect(rows.map(({ name }) => name)).toEqual(["feature_flags.updated_at"]);
  });

  /** So many more fellows in the same cohort. Each met an experiment ten days ago, and the first two signed in the day after. */
  const fellows = (count: number) => `
    insert into public.users (id, name, email, role, "updatedAt") select 'views-test-' || n, 'Views Test', 'views-test-' || n || '@ctp-test.example', 'FELLOW', now() from generate_series(1, ${count}) n;
    insert into public.profiles (id, "userId", bio, visibility, "updatedAt") select 'views-test-' || n, 'views-test-' || n, case when n <= 3 then 'Hello' end, (case when n = 1 then 'PRIVATE' else 'PLATFORM' end)::"ProfileVisibility", now() from generate_series(1, ${count}) n;
    insert into public.cohort_memberships (id, "userId", "cohortId", role, "updatedAt") select 'views-test-' || n, 'views-test-' || n, 'views-test', 'FELLOW', now() from generate_series(1, ${count}) n;
    insert into public.semester_tracks ("membershipId", "semesterId", track, "updatedAt") select 'views-test-' || n, 'views-spring', 'WEB_DEV', now() from generate_series(1, ${count}) n;
    insert into public.experiment_assignments (id, "experimentKey", "unitType", "unitId", variant, "firstExposedAt") select 'views-test-' || n, 'views_test', 'PERSON', 'views-test-' || n, 'prompt', (now() at time zone 'utc') - interval '10 days' from generate_series(1, ${count}) n;
    insert into public.events (id, name, module, "actorId", "occurredAt") select 'views-test-' || n, 'core.user.signed_in', 'core', 'views-test-' || n, (now() at time zone 'utc') - interval '9 days' from generate_series(1, 2) n;
  `;
  const counts = async () => ({
    profiles: (await client.query("select role, people::int, has_bio::int, is_private::int from analytics.profile_counts where cohort_id = 'views-test'")).rows,
    results: (await client.query("select variant, days, people::int, people_with_event::int, mean_events::float from analytics.experiment_results where experiment_key = 'views_test' and event_name = 'core.user.signed_in'")).rows,
  });

  it("counts profiles and what came of an experiment", async () => {
    expect(await asReader(counts, fellows(5))).toEqual({
      profiles: [{ role: "FELLOW", people: 6, has_bio: 3, is_private: 1 }],
      // Fourteen days aren't over yet.
      results: [{ variant: "prompt", days: 7, people: 5, people_with_event: 2, mean_events: 0.4 }],
    });
  });

  it("leaves out groups of fewer than five", async () => {
    expect(await asReader(counts, fellows(3))).toEqual({ profiles: [], results: [] });
  });

  it("leaves out the accounts that staff removed", async () => {
    const count = () => client.query("select 1 from analytics.people where person_id = 'views-test'").then(({ rowCount }) => rowCount);
    expect(await asReader(count)).toBe(1);
    expect(await asReader(count, `update public.users set status = 'CLOSED' where id = 'views-test';`)).toBe(0);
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
