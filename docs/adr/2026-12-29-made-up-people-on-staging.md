# Fellows can be made-up people on staging, with a database of their own

- **Status:** Superseded by [Whoever signs in to staging with GitHub can be a made-up person](2026-12-29-made-up-people-for-everyone.md)
- **Date:** 2026-12-29

## Context

Fellows build pages for instructors and Admins. On their own computer they can sign in as a made-up Admin, but what needs a deployed Worker can only be tried on
staging, where they're fellows. Staging's database also has the names, emails and work of whoever signed in there, so a made-up Admin would see those.

## Decision

On staging, a signed-in fellow can be one of the seed's people. The Worker's entry decides for each request whether it's a made-up person's. If it is,
`readRuntimeEnv()` and `withDb()` give it other settings: a second database with only made-up people, and no way to reach email, Slack or files. AI and router keys go to the test router, which gives sample answers,
and to no other one.

## Consequences

### Positive

- No page or query has to leave real people out, so none can forget to.
- A new integration is off for made-up people until someone adds it to the list.

### Negative

- They share the test router with everyone else on staging, so a made-up Admin can pause a key that a real person made there, or the one that hints
  use on staging. Everything there is for testing, so an Admin resumes it or makes another one.
  A key that's turned off for good can't be resumed, so someone has to make a new one and put it in staging's settings.
- They share one copy, and see what the others changed there.
- One more database to migrate on each deploy to staging.

### Follow-ups

- None.

## Alternatives considered

- **The same database, with real people left out of every query.** One forgotten query shows a real email.
- **A third Worker for this.** It needs its own secrets, storage and sign-in, for the same result.
