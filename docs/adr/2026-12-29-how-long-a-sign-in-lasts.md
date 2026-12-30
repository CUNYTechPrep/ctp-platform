# A sign-in lasts a week after the last visit, and a month at most

- **Status:** Proposed
- **Date:** 2026-12-29

## Context

Everyone was signed out seven days after signing in, also someone who was here every day. The session in the database went on,
but the cookie in the browser didn't: pages are server components, and those can't set cookies.

## Decision

- A sign-in ends a week after someone's last visit.
- It ends 30 days after signing in, however often they come back.
- A page never moves the end. When it can be moved by a day or more, the layout has the browser ask `/api/auth/get-session`, and
  that answer sets the cookie. A tab that stays open asks again once a day, when they open another page or come back to it.
- The database decides. The cookie always gets a week, so close to the 30 days it can outlast the sign-in. The server refuses it
  then, and they sign in again.

## Consequences

### Positive

- Someone who uses the platform every week isn't signed out in the middle of their work.
- A session that someone else got hold of still ends by itself.

### Negative

- One more small request a day for each person.

## Alternatives considered

- **Moving it in `proxy.ts`.** It doesn't use the database today, and it would then do so for every page.
- **No limit at all.** Then a session on a shared computer could go on for as long as someone uses it.
