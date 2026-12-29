# Whoever signs in to staging with GitHub can be a made-up person

- **Status:** Accepted
- **Date:** 2026-12-29

## Context

[Fellows can be made-up people on staging, with a database of their own](2026-12-29-made-up-people-on-staging.md) let only fellows do it. Staff try things on
staging too, and they need to see what a fellow, a TA or a partner sees. Staging already lets in only who's invited there ([auth.md](../auth.md#policy)).

## Decision

On staging, anyone who signed in with GitHub can be one of the seed's people, staff included. `mayBeSample` in `lib/staging/samples.ts` is the one rule. The rest
stays as it was: the Worker's entry decides for each request whether it's a made-up person's. If it is, `readRuntimeEnv()` and `withDb()` give it other
settings, with a second database that has only made-up people, and no way to reach email, Slack or files. AI and keys go to [the test router](../auth.md#on-staging). It lasts 8 hours, it's checked again for each person they
pick, and it's never on production. Staging's own audit log says who picked whom.

EPL partners sign in with an email link, so they stay out. So does a fellow who was dropped.

## Consequences

### Positive

- Staff can see a page as a fellow does, without a second GitHub account.
- No new list: the invitations on staging decide who gets in.
- No page or query has to leave real people out, so none can forget to.
- A new integration is off for made-up people until someone adds it to the list.

### Negative

- A mentor, a TA or an instructor who only ever used an email link has to sign in with GitHub once.
- Everyone shares one copy, and sees what the others changed there.
- One more database to migrate on each deploy to staging.

### Follow-ups

- None.

## Alternatives considered

- **A list of GitHub accounts in the settings.** Staging's Invitations page is that list already, and an Admin can change it without a deploy.
- **Everyone who's signed in, EPL partners too.** They'd see every page that staff have, and they don't build the platform.
- **The same database, with real people left out of every query.** One forgotten query shows a real email.
- **A third Worker for this.** It needs its own secrets, storage and sign-in, for the same result.
