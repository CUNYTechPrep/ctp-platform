# Every model backend has one owner

- **Status:** Proposed
- **Date:** 2026-12-27

## Context

A backend could have a mark that an EPL partner pays for it, and then a list of owners
([the record](2026-12-26-model-accounts-and-partner-owners.md)). There was no word for a backend that someone on staff brings themselves, and
"who pays" isn't what decides who can see or change one.

## Decision

- Every backend has one owner: CTP, one person on staff, or one EPL partner. Pages, help and the audit log say "owner", and not who pays.
- Changed the same day: Admins can also put keys on a backend of someone on staff ([the record](2026-12-27-admins-add-keys-to-staff-backends.md)).
- Admins manage CTP's and the partners' backends. Only the person who owns it changes one of someone on staff. An Admin can only see it, and give it another owner.
- The router stays as it is. It knows only whether a backend is CTP's (`partner`), and that rule already keeps every other one away from everyone's keys. Who the owner is stays in `backend_owners`, now with `kind`.
- When an owner leaves, the backend needs an owner. It keeps its keys, because a project shouldn't stop without anyone deciding it. It gets no new ones.
- A new partner gets no keys of fellows or teams outside their cohorts. Those go back to the usual backends, and staff see whose before they save.
- The billing report groups by owner, and CTP's sum has only what CTP owns.

## Consequences

### Positive

- One question with one answer for each backend, and one place in the code that works it out.
- Someone on staff can bring a backend that nobody else changes.

### Negative

- Backends with several owners keep all of them until staff pick one, so the database can't hold the rule yet. A unique index on `backend` comes later.
- The router's word for "not CTP's" is still `partner`.
- Every change asks the router first how things are, so none can be made while it doesn't answer.

## Alternatives considered

- **Let Admins change every backend.** Then someone's own account could be filled with keys they never agreed to.
- **Stop the keys when the owner leaves.** It's safer for the money, but the backend has a limit, and an Admin can turn it off with one button.
- **Teach the router about owners.** It knows no people, and it shouldn't.
