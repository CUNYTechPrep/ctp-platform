# One shared events table in Postgres, with a naming convention and a catalog

- **Status:** Accepted
- **Date:** 2026-12-21

## Context

Every spring module produces things worth counting: RSVPs and check-ins,
project page views, mentor matches, experiment exposures. The Data teams need
to analyse them across modules, the staff dashboard needs them, and the
experiments framework needs exposure records it can join to outcomes. If each
team logged in its own way, no team could read another's data and nobody could
answer a question that crosses modules.

## Decision

All modules write product events to one Postgres table, `events`, through
`recordEvent()` in `lib/events`. Names follow `<module>.<object>.<action>`,
enforced in the app and by a CHECK constraint. Every name is listed in
`lib/events/catalog.ts` with a strict zod schema for its properties, and
properties may not hold personal data. The Data teams read the table through
the counts in the `analytics` views ([since](2026-12-26-counts-in-analytics-views.md)).

Why Postgres and not Workers Analytics Engine: these events are low volume,
need joins to people, cohorts and teams, and should be readable through the
masked-view role the Data teams already have. Analytics Engine is better for
very high volume with no joins and needs a Cloudflare API token to query.

## Consequences

### Positive

- One place, one format, one access path for every team.
- A catalog entry documents each event and its properties where reviewers see it.
- Events written in a transaction commit with the change they describe.

### Negative

- Every event is a database write. Request handlers use `recordEventSafely`,
  which adds a round trip but never fails the request.
- The table grows without bound. A retention job (for example, delete rows over
  two years old) is left for the Core team.
- The personal-data check looks at property names, not values.

### Follow-ups

- The experiments framework (next PR) writes exposure events here.
- Teams add their own events to the catalog as they build modules.

## Alternatives considered

- **Workers Analytics Engine dataset.** Cheaper at high volume, but no joins,
  sampling at scale, and query access through an API token rather than the
  masked Postgres role.
- **One table per module.** Simpler ownership, but every cross-module question
  becomes a union, and the conventions drift.
- **A third-party product analytics service.** Sends fellows' activity to
  another company and costs money.
