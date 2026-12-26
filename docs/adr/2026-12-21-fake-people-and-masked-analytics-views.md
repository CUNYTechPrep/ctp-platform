# A seeded database of fake people, and masked read-only views for the Data teams

- **Status:** Proposed. What people did and filled in is there as counts since [Counts in the analytics views](2026-12-26-counts-in-analytics-views.md), and each person gets their own login.
- **Date:** 2026-12-21
- **Former number:** 0011. The applied migration `20261221180000_analytics_views` still cites it as ADR 0011, and applied migrations are not edited.

## Context

Fellows build the platform's modules in the spring, and some fellows form Data
teams that analyse how the platform is used. Ryan's rule: no fellow may read
another fellow's private data, even as a developer. Fellows still need
realistic data to build and test against, and the Data teams need real usage
numbers from production.

Before this change the seed held one user per role, which is too little to
build a directory, a matching model or a dashboard against.

## Decision

- Dev, preview and staging databases hold only fake people, written by
  `pnpm db:seed` from a seeded generator (`lib/dev-data/fake-people.ts`). As a
  guard, the seed refuses to run against a database that already holds any
  user whose email is not at a reserved domain (RFC 2606/6761). It checks the
  people present, not which database it is, so it does not stop a seed into an
  empty production database or a run with `SEED_ALLOW_REAL_USERS=1`; keeping
  the seed out of production is the deploy process's job. On staging, staff and
  testers sign in with their own accounts, so there the seed goes on when every
  real person came after the first of the seed's people. The production deploy
  stops when it finds made-up people.
- Production numbers reach the Data teams only through an `analytics` schema of
  views that drop every personal field, read with a `ctp_data_reader` group role
  that has no rights on the app tables. Each Data team gets its own Neon login
  role that is a member of `ctp_data_reader`.
- A test fails the build if a view in `analytics` exposes a personal column, if
  the schema holds a table, or if the reader can read an app table.

## Consequences

### Positive

- Fellows can query, break and reseed their database freely.
- The Data teams can run real analyses, and see nobody's name.
- The leak check runs on every PR, so a careless view is caught in review.

### Negative

- Views are hand-written SQL in migrations, so a schema change can need a view
  change in the same PR.
- The column-name check is a guard, not a proof: a personal value under an
  innocent name would pass. The Platform rotation reviews every new view.
- Small groups in the masked data can still point to one person, so published
  results leave out groups under five.

### Follow-ups

- The event table (next PR) adds `analytics.events`.
- Ryan creates the Data team login roles in Neon with SQL, not the console, so they don't join `neon_superuser` (steps in `docs/data-teams.md`).

## Alternatives considered

- **A copy of production with names scrambled.** A copy goes stale, has to be
  rebuilt, and is easy to get wrong; free-text fields leak.
- **Row-level security on the app tables.** Protects rows, not columns, and the
  Data teams need every row with no personal columns.
- **Neon's anonymized branches.** Ties the setup to one Neon feature and still
  puts every table in front of the Data teams.
