# EPL partners work with cohorts, in a table of their own

- **Status:** Proposed
- **Date:** 2026-12-27
- **Changed since:** finishing a cohort pauses its fellows' keys, by [Finishing a cohort pauses its fellows' keys, except a team's](2026-12-27-finishing-a-cohort-pauses-keys.md)

## Context

An EPL partner who pays for a model account sees the names of the fellows who use it. Partners work with some cohorts and not
with others, and nothing said which. A partner could have a place in a cohort (`cohort_memberships`) from an
invitation, next to its fellows and mentors, but it meant nothing.

Cohorts were made by the seed or in the database, and nobody could say when one ended or who its alumni were.

## Decision

- `partner_cohorts` has which partner works with which cohort. Only code behind `cohorts.manage` writes it. Invitations and CSV files don't.
- A partner sees by name only the fellows of their cohorts that aren't over. Everyone else counts in the totals.
- A fellow outside those cohorts can't get a key on that partner's account.
- `cohorts.manage` is a permission of its own, for Admins and Cohort managers. A fellow's track stays with the staff of the track.
- When a cohort is finished, its fellows' accounts become alumni. Their membership stays the one of a fellow, with its track, because it says
  what they were in that cohort. Badges and homework history go by it.
- Finishing or leaving a cohort never turns a router key off.

## Consequences

### Positive

- Who sees a fellow's name is decided in one place, by people who may decide it.
- Someone who can invite partners can't show them more names.

### Negative

- After this change a partner without a cohort sees no names until staff pick one. The migration copies the places partners already had.
- The old places of partners stay in `cohort_memberships`, where they mean nothing.
- Staff have to look at the keys on a partner's account themselves when a cohort ends.

## Alternatives considered

- **Use `cohort_memberships` for partners.** An invitation writes that table, and one more reason to read it would be easy to miss.
- **Turn off or move the keys when a cohort ends.** A fellow in the middle of a project would lose their key without anyone deciding it.
- **Change memberships to alumni too.** Then nobody could tell a fellow of that cohort from an alum who helped in it.
