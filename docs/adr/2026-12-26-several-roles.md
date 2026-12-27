# A main role on the user, and the others in an array next to it

- **Status:** Accepted
- **Date:** 2026-12-26

## Context

An alum can also be a mentor, and a mentor can join the staff. Until now an account had
one role, set by its invitation, and nothing in the platform could change it.

## Decision

- `users.role` stays, as the **main role**. `users.extraRoles` has the others. `rolesOf()` in
  `lib/roles.ts` puts them together, and the session has only the full list, `roles`.
- A person can open whatever **any** of their roles allows.
- A sign-in method has to be allowed by **every** role. So the stricter role wins: a mentor who is
  also staff has to use GitHub.
- Roles with no method in common can't go together. That's EPL Partner (email link only) with
  Fellow or Staff (GitHub only). The database refuses those pairs too.
- Staff change roles on the People page, one at a time, or with a CSV file, which only adds. An
  invitation is never made for someone who has an account.
- A change that takes away a way to sign in ends the person's sessions. So does giving a role to an account that had none.
- The CSV upload shows a preview, and saves only if everything would still go the way it said.
- Nobody can take the Staff role from themselves. Every change looks again, with the rows locked,
  whether the person making it is staff. So there's always someone left on staff.

## Consequences

### Positive

- No data had to move, and the code from before this change goes on working while a deploy is under way.
- The analytics views keep their `role` column. `analytics.people` gets `roles` next to it.
- Whoever adds a rule works from the session, where a single role isn't there to be used by mistake.

### Negative

- A query on `role` alone misses people who have it as an extra role. `hasRole()` asks for both.
- Which role is the main one follows from a fixed order in `lib/roles.ts`, not from what staff ticked first.

### Follow-ups

- Suspending an account still has no page.

## Alternatives considered

- **Only an array.** The same thing in one column, but every reader, the seed, the views and old code
  during a deploy would have to change at once, or both columns be kept equal.
- **A table with a row per role.** It could say since when, which the audit log has already. Every
  sign-in and page would need one more join.
- **Adding the role at the next sign-in, through an invitation.** Staff wouldn't see the change
  happen, and an old invitation could raise someone's access months later.
