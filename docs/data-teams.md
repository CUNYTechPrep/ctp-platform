# Data for fellows and the platform data teams

Two rules keep fellows away from each other's private data:

1. **Fellows build against fake people.** Every dev and staging
   database is filled by `pnpm db:seed` with invented people. No real person's
   row is ever copied into one. The only real people on staging are the ones who
   signed in there to try it.
2. **The platform data teams read masked views.** They're the teams that do the more
   data science work, called Data teams in older records and code comments. When one needs numbers from
   production, it signs in to Neon with a read-only role that can only see the
   `analytics` schema: views with every personal field removed.

No fellow gets a login that can read `public.users`, `public.profiles` or any
other app table in production, even as a developer.

## The dev database of fake people

`pnpm db:seed` (`prisma/seed.ts`) writes:

| What | Count | Source |
| --- | --- | --- |
| Hand-written users, one per role (the page-error gate and Storybook sign in as these) | 5 | `prisma/seed.ts` |
| Web dev fellows in C12, in spring | 44 | `lib/dev-data/fake-people.ts` |
| Data science fellows in C12, in spring. A few of all these switched tracks after fall | 16 | same |
| Mentors in C12 | 12 | same |
| Alumni from C11, some at a seeded employer | 10 | same |
| Staff | 3 | same |
| EPL partners at the seeded partner organizations | 4 | same |
| A removed account (`status = CLOSED`) with one piece of homework | 1 | `prisma/seed.ts` |

Everyone is invented: names drawn from fixed lists, `@example.com` addresses,
GitHub logins that start with `example-`. The generator is seeded, so every
laptop, CI run and staging database gets the same people. Change the counts in
`DEFAULT_COUNTS`.

The seed is idempotent: running it again resets these rows and leaves anything
else alone. So a made-up account that someone removed is open again after it, on staging with the next deploy.

### The seed refuses real people

Before it writes anything, the seed counts the users whose email is not at a
reserved domain (`example.com`, `example.org`, `example.net`, or a name ending
in `.example`, `.test`, `.invalid` or `.localhost`). If there are any, it stops:

```
seed failed: This database has 3 user(s) whose email is not at a reserved domain ...
```

**Staging** is the exception, because staff and testers sign in there. CI runs the
seed with `SEED_STAGING=1` on each deploy, and then it goes on when every real
person came after the first of the seed's people (`lib/dev-data/seed-guard.ts`). It
leaves their accounts, their work and their place in a section alone. A database
that real people were in first is still refused, so that setting can't open
production. Don't set it anywhere else.

The class dates of the two made-up sections still move forward on each deploy, so
there's always a week open to try. A due date there can move after you turned
something in, so late work can turn up as on time.

This checks the people already in the database, not which database it is: an
empty production database would pass. So never point the seed at production,
and use the override below only on your own laptop. If production is ever seeded by
mistake, its next deploy stops, because it looks for made-up people first
(`pnpm db:check-production`).

If you signed in to your own local database with your real email or GitHub account,
run `SEED_ALLOW_REAL_USERS=1 pnpm db:seed`. Only do that on a database on your own
machine.

## Masked views for the platform data teams

The `analytics` schema has two kinds of views: who is on the platform and in which group, a row for each person, and
what people did and filled in, as counts ([why](adr/2026-12-26-counts-in-analytics-views.md)). Times are days, except when a flag last changed.

| View | What it holds | Left out |
| --- | --- | --- |
| `analytics.people` | `person_id`, role (the main one), roles (all of them), whether the email is verified, whether a GitHub account is linked, the day they joined. Accounts that staff removed aren't in it | name, email, GitHub login, picture, whether an account is suspended |
| `analytics.cohorts` | id, slug, name, first and last day of the year | nothing (no people) |
| `analytics.semesters` | `semester_id`, `cohort_id`, term (`FALL` or `SPRING`), slug, first and last day | nothing (no people) |
| `analytics.cohort_memberships` | `person_id`, `cohort_id`, role, the day they joined, and the track of the latest semester they have one in, so nobody counts twice | nothing personal |
| `analytics.semester_tracks` | `person_id`, `cohort_id`, `semester_id`, track: a row for each semester someone has a track in | nothing personal |
| `analytics.organizations` | id, slug, name, kind | nothing (companies, not people) |
| `analytics.organization_memberships` | `person_id`, `organization_id`, the day they joined | job title |
| `analytics.event_counts` | for each day, event name and main role: how many events, and by how many people. The role is empty for visitors who aren't signed in. See [events.md](events.md) | who did it, to what, the properties, the time of day |
| `analytics.profile_counts` | for each cohort, role and track (of the latest semester) with at least five people: how many have a headline, bio, picture, skills, LinkedIn, GitHub link and website (`has_…`), and how many profiles are public, platform or private (`is_…`) | anybody's own profile |
| `analytics.experiment_assignments` | experiment key, unit type, `unit_id` (a person id or a random visitor id), variant, the days they were assigned and first exposed. See [experiments.md](experiments.md) | nothing personal |
| `analytics.experiment_results` | for each experiment, variant, event name and number of days (7, 14 or 28): how many people, how many of them did it in the days after they first met the experiment, and the mean and standard deviation | who did it. A variant with fewer than five people whose days are over |
| `analytics.flag_tests` | each A/B test of a flag: its key in the experiment views, flag, versions and shares, the event it's judged by, the days it started, ends and stopped, and the version that was picked | what someone expected, in their own words |
| `analytics.feature_flags` | each flag's key, state, rollout share, roles and when it last changed | the free-text description |
| `analytics.invitations` | role, cohort, organization, whether it was by email or GitHub, the days it was created, expires, was accepted and was revoked | the invitee's email and GitHub login, who sent it |

`person_id` is the user's internal id. It lets you join the views to each other
and count people, and nothing in the app or the views puts it next to a name.
It's a made-up name and not a secret one, though: someone who knows a person's
role, track and join date can sometimes work out which row is theirs. That's why
nothing they did or filled in is next to it. Don't try to, and don't publish anything
that would let somebody else.

`pnpm db:seed` also writes about 1,400 sample events over the last eight weeks
for the fake people, and a practice experiment with a known effect
([experiments.md](experiments.md#practice-data)).

Not in the schema at all: sessions, accounts, verifications, the audit log, badges, router keys, sections, homework and the use of Haiku.

### Rules for new views

- A view goes in `analytics` only through a migration.
- No personal fields: names, emails, logins, free text people write about
  themselves, links, addresses, IPs, user agents, tokens. A yes/no flag about a
  field (`has_bio`) is fine.
- `lib/analytics/views.test.ts` fails the build if any view in `analytics` has
  a column that looks personal, if anything in it is a table rather than a view,
  if `ctp_data_reader` can read an app table, if `person_id` or `unit_id` is in a new
  view or next to a new column, or if a view has a time or another id.
- `person_id` goes only next to who someone is on the platform, never next to what they did, saw or filled in. A
  team that needs that adds a view with counts, like `event_counts`, with a row only for groups of at least five
  when it's about a small group. A number for each project or each event is fine, because those aren't people.
- Days, not times, and no ids of events, profiles or invitations. The app's ids hold the moment they were made.
- Small groups can still point to one person (for example, the only data
  science fellow from one campus). When you publish a result, leave out groups
  of fewer than five people.

### The read-only role

The migration `20261221180000_analytics_views` also creates `ctp_data_reader`, a group role that cannot sign in.
It has `USAGE` on `analytics` and `SELECT` on every view there, now and in later
migrations, and no rights on the app tables. The views run with their owner's
rights, so the reader needs nothing else.

Ryan's setup, once for each person who needs production numbers, in the Neon SQL editor on the production
branch, as the owner role. One login each, so it can end when they leave the team. Create the login with SQL, **not** with **Roles →
New role** in the console: console-made roles join `neon_superuser`, which
can read every table, and that membership can't be removed.

```sql
CREATE ROLE data_maya LOGIN PASSWORD '<a long random password>';
GRANT ctp_data_reader TO data_maya;
ALTER ROLE data_maya SET search_path = analytics;

-- Both must return false before you hand out the login:
SELECT pg_has_role('data_maya', 'neon_superuser', 'MEMBER');
SELECT has_table_privilege('data_maya', 'public.users', 'SELECT');
```

Then send the connection string for that role to that person alone, never in the repo or a team channel. When they
no longer need it, run `DROP ROLE data_maya;`. If a role was already made in the console, delete it there and make it
again with SQL.

## Local practice

The teams can practise every query on their own dev database first:

```bash
pnpm db:deploy && pnpm db:seed
psql "$DATABASE_URL" -c "SET ROLE ctp_data_reader; SELECT track, count(*) FROM analytics.cohort_memberships GROUP BY track;"
```
