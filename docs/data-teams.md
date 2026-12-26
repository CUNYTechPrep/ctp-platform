# Data for fellows and the software factory teams

Two rules keep fellows away from each other's private data:

1. **Fellows build against fake people.** Every dev, preview and staging
   database is filled by `pnpm db:seed` with invented people. No real person's
   row is ever copied into one. The only real people on staging are the ones who
   signed in there to try it.
2. **The software factory teams read masked views.** They're the teams that build AI
   applications, called Data teams in older records. When one needs numbers from
   production, it signs in to Neon with a read-only role that can only see the
   `analytics` schema: views with every personal field removed.

No fellow gets a login that can read `public.users`, `public.profiles` or any
other app table in production, even as a developer.

## The dev database of fake people

`pnpm db:seed` (`prisma/seed.ts`) writes:

| What | Count | Source |
| --- | --- | --- |
| Hand-written users, one per role (the page-error gate and Storybook sign in as these) | 7 | `prisma/seed.ts` |
| Web dev fellows in Spring 2027 | 44 | `lib/dev-data/fake-people.ts` |
| Data science fellows in Spring 2027 | 16 | same |
| Mentors in Spring 2027 | 12 | same |
| Alumni from Spring 2026, some at a seeded employer | 10 | same |
| Staff | 3 | same |
| Recruiters and EPL partners at four seeded organizations | 8 | same |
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

## Masked views for the software factory teams

The migration `20261221180000_analytics_views` creates the `analytics` schema:

| View | What it holds | Left out |
| --- | --- | --- |
| `analytics.people` | `person_id`, role (the main one), roles (all of them), status (`CLOSED` is an account staff removed), whether the email is verified, whether a GitHub account is linked, when they joined | name, email, GitHub login, picture |
| `analytics.profiles` | `person_id`, visibility, how many skills, yes/no flags for headline, bio, avatar, LinkedIn, GitHub link and website | the text of every one of those fields and of the skills (people type them), pronouns, location, slug |
| `analytics.cohorts` | every column | nothing (no people) |
| `analytics.cohort_memberships` | `person_id`, `cohort_id`, role, track | nothing personal |
| `analytics.organizations` | id, slug, name, kind | nothing (companies, not people) |
| `analytics.organization_memberships` | `person_id`, `organization_id` | job title |
| `analytics.events` | every product event: name, module, `person_id` of whoever did it, subject, properties, time. See [events.md](events.md) | a profile's id: a code stands in for it, and nothing at all when someone changed their own. Properties never hold personal data |
| `analytics.experiment_assignments` | experiment key, unit type, `unit_id` (a person id or a random visitor id), variant, assigned and first exposed times. See [experiments.md](experiments.md) | nothing personal |
| `analytics.feature_flags` | each flag's key, state, rollout share and roles | the free-text description |
| `analytics.invitations` | role, cohort, organization, whether it was by email or GitHub, created, expires, accepted, revoked | the invitee's email and GitHub login, who sent it |

`person_id` is the user's internal id. It lets you join the views to each other
and count people, and nothing in the app or the views puts it next to a name.
It's a made-up name and not a secret one, though: someone who knows a person's
role, track and join date can sometimes work out which row is theirs. Don't try to,
and don't publish anything that would let somebody else.

`pnpm db:seed` also writes about 1,400 sample events over the last eight weeks
for the fake people, and a practice experiment with a known effect
([experiments.md](experiments.md#practice-data)).

Not in the schema at all: sessions, accounts, verifications and the audit log.

### Rules for new views

- A view goes in `analytics` only through a migration.
- No personal fields: names, emails, logins, free text people write about
  themselves, links, addresses, IPs, user agents, tokens. A yes/no flag about a
  field (`has_bio`) is fine.
- `lib/analytics/views.test.ts` fails the build if any view in `analytics` has
  a column that looks personal, if anything in it is a table rather than a view,
  or if `ctp_data_reader` can read an app table.
- No id that leads to a person somewhere else. The app's ids hold the moment they were
  made, so one can be matched to a `created_at`. That's why events show a code for a
  profile, and nothing next to its owner's own `person_id`.
- Small groups can still point to one person (for example, the only data
  science fellow from one campus). When you publish a result, leave out groups
  of fewer than five people.

### The read-only role

The migration also creates `ctp_data_reader`, a group role that cannot sign in.
It has `USAGE` on `analytics` and `SELECT` on every view there, now and in later
migrations, and no rights on the app tables. The views run with their owner's
rights, so the reader needs nothing else.

Ryan's setup, once per software factory team, in the Neon SQL editor on the production
branch, as the owner role. Create the login with SQL, **not** with **Roles →
New role** in the console: console-made roles join `neon_superuser`, which
can read every table, and that membership can't be removed.

```sql
CREATE ROLE data_tuesday LOGIN PASSWORD '<a long random password>';
GRANT ctp_data_reader TO data_tuesday;
ALTER ROLE data_tuesday SET search_path = analytics;

-- Both must return false before you hand out the login:
SELECT pg_has_role('data_tuesday', 'neon_superuser', 'MEMBER');
SELECT has_table_privilege('data_tuesday', 'public.users', 'SELECT');
```

Then give the team the connection string for that role through the team's
private channel, never in the repo. If a team's role was already made in
the console, delete it there and make it again with SQL.

## Local practice

The teams can practise every query on their own dev database first:

```bash
pnpm db:deploy && pnpm db:seed
psql "$DATABASE_URL" -c "SET ROLE ctp_data_reader; SELECT track, count(*) FROM analytics.cohort_memberships GROUP BY track;"
```
