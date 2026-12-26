# Staff checks ask for a permission, not for a role

- **Status:** Accepted
- **Date:** 2026-12-26

## Context

Every staff page and route asked if someone has the Staff role, in about 30 places. CTP wants staff who can do some things
and not others: look after one track, manage cohorts, or change roles without touching the other track. With checks for a
role, each new kind of staff would mean changing every one of those places.

## Decision

Code asks for a permission by name, like `badges.give`. A role is a set of permissions, in `lib/permissions.ts`. This change
gives Staff all of them, so nobody can do more or less than before.

## Consequences

### Positive

- A new kind of staff is a new set in one file.
- A test finds admin pages and routes that check nothing.

### Negative

- Someone who adds an admin page has to pick or add a permission.

### Follow-ups

- Roles for each track and for cohorts, permissions added to one person, and pages to manage them.

## Alternatives considered

- **More roles, checked by name.** Every check would list the roles it allows, and a new role would mean finding them all.
- **Only permissions, and no roles.** Staff would have to tick every box for every person, and nobody could see who can do what.
