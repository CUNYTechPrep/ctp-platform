# A private dashboard, apart from the profile that others see

- **Status:** Accepted
- **Date:** 2026-12-26

## Context

`/people/[id]` showed a fellow's public details together with their homework, their AI help and
their agent logs. Each part was only for some readers, so the owner saw a page that nobody else saw,
and couldn't tell what was public. `/me` had little more than an email address.

## Decision

Private things and public things are on different pages.

- **`/me`, "Your dashboard"**, has everything private. It has no id in its address, so it can only
  be about the person who's signed in. It has a card for each of their roles.
- **`/people/[id]`** has only what other people can see, and is the same page for its owner. The
  server loads nothing private for it.
- **`/people/[id]/private`** has a fellow's homework and AI help for the people who look after them.
  Each part keeps the rule it had, and the reader has to be able to open the profile too.
- Signing in ends on the dashboard (`AFTER_SIGN_IN` in `lib/auth/redirect.ts`).

## Consequences

### Positive

- Someone who looks at their own profile sees what others see.
- A mistake on the public page can't show homework or keys, because they aren't there.

### Negative

- A TA or an instructor needs one more click from a profile to the homework.
- The profile asks who may open the private page (`privatePageFor`) with queries of its own. Tests
  check that it agrees with what the page then loads.

### Follow-ups

- A team can add a link to a role's card in `lib/dashboard/role-cards.ts`.

## Alternatives considered

- **Labels on the parts of one page.** They were there already, and it still wasn't clear.
- **A "view as others" switch.** One page would still load both kinds of data.
- **The private page under `/admin`.** TAs and instructors who aren't staff need it too.
