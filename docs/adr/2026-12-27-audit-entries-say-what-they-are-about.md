# Each entry of the audit log says what it's about, and that decides who reads it

- **Status:** Proposed
- **Date:** 2026-12-27

## Context

Everyone who could open the audit log saw all of it. Now staff look after one track or the cohorts, and EPL partners own the
account they pay for. Each should see the changes to what's theirs, and filter by it.

## Decision

- `audit_logs` gets `scopes`: tracks, cohorts and model accounts, like `track:WEB_DEV`. They're worked out and saved when the entry is
  written, by `lib/admin/write-audit.ts`, which is the only code that writes one.
- `reachOf()` turns someone's permissions into scopes. Every query of the page has them, and the filter **About** offers only those.
- Admins read everything, with a permission of its own, `audit.all`. An entry without a scope is only for them.
- A partner doesn't get the page. `lib/ai/account-changes.ts` picks four kinds of entries about their account and puts them in words of its own, with the day and
  without who on staff did it. Fellows' names still come from `backend_keys`, which goes by the partner's cohorts.

## Consequences

### Positive

- What someone reads stays the same when a fellow changes track or leaves.
- A new action that nobody thought about is for Admins, and never for a partner.

### Negative

- Entries from before this have no scopes. Track staff and Cohort managers don't see them.
- Writing an entry takes one to four more small queries.
- Homework and sections count as web dev's until they have a track.

## Alternatives considered

- **Work out who can read an entry when it's read.** A fellow who changed track would take their history along, and someone who left a cohort would be in nobody's.
- **Give old entries scopes in the migration.** We only know how things are now, and not how they were then.
- **Show partners the same page.** The entries have names of staff and of other accounts. This replaces the reason against using the log in
  [the record on model accounts](2026-12-26-model-accounts-and-partner-owners.md): there's a list of what's allowed, and everything else stays out.
