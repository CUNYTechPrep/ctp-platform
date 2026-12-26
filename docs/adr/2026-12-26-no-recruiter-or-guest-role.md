# No recruiter or guest role

- **Status:** Accepted. Supersedes keeping the two roles in [Accounts by invitation only](2026-12-25-accounts-by-invitation-only.md).
- **Date:** 2026-12-26

## Context

Recruiters and guests have no accounts, but both roles were still in the database's `Role` enum. `GUEST` was
also the role of every new account until it got a real one. So the seed made people with them, lists showed
them, and every check of who may open a page had to remember guests.

## Decision

- `Role` has the five roles people can have: `FELLOW`, `MENTOR`, `ALUMNI`, `STAFF` and `EPL_PARTNER`.
- `users.role` is null until an account gets a role, and has no default. An account without a role counts
  as signed out everywhere (`lib/auth/session.ts`), which is stricter than a guest was.
- The migration deletes nobody. It stops, and changes nothing, if a real account, an invitation, a cohort
  membership or a feature flag still has one of the two roles. Staff settle those first. Made-up accounts
  (at `example.com` and the other reserved domains) lose the role, and the seed deletes those.

## Consequences

### Positive

- The database has nobody in a role that doesn't exist.
- No page has to check for guests.

### Negative

- Postgres can't take a value out of an enum, so the migration makes the type again, and drops and
  recreates the analytics views that use it.
- Old audit records can still say `GUEST` or `RECRUITER`. The audit log leaves out a role it doesn't know.

## Alternatives considered

- **Hide the two roles in the app and keep them in the database:** they'd come back in every new list and check.
- **Change real accounts in the migration:** which role somebody gets, or whether they keep the account, is for staff to say.
