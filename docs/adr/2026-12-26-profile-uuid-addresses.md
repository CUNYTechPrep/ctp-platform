# Profile addresses are random UUIDs

- **Status:** Accepted
- **Date:** 2026-12-26

## Context

A profile's address came from the name: `/people/maya-okafor`, then `/people/maya-okafor-2`.
People could change it. That told others more than it should:

- The number said that somebody else has the same name, also when that profile is private.
- "That address is already taken" said the same to anyone who tried a name.
- The link itself has the person's name in it, wherever it's shared.

## Decision

- Every profile has `publicId`, a random UUID made by the database, and lives at `/people/<publicId>`.
  It's for everyone and not only fellows, because they share one page.
- Nobody picks it or changes it. The address field is gone from the profile editor.
- It's a column of its own. `userId` and `id` stay inside the platform.
- `profiles.slug` is dropped, and old links answer 404. The platform hasn't opened yet, so there's
  no redirect.

## Consequences

### Positive

- An address says nothing about the person, and nobody can look for one by guessing.
- A new name doesn't leave the old one in the link.
- There's no name to pick, count or race for, so that code is gone.

### Negative

- Links are long, and don't say whose they are. Fellows who put theirs on a resume may miss the short one.
- The address isn't a lock. Who may open a profile is still decided by its visibility.

## Alternatives considered

- **Random characters after a taken name.** It still shows the name, and that the plain one is taken.
- **The user's id.** It's used inside the platform, and would then be in every link.
