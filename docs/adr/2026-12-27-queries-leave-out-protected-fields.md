# Queries leave out protected fields

- **Status:** Proposed
- **Date:** 2026-12-27

## Context

Fields like `User.email` have a `/// @protected` mark in the Prisma schema, and a PR that reads one needs Ryan's review
([the record](2026-12-27-protected-code-by-comparison.md)). Prisma gives back every field when a query has no `select`, so any query for a whole user counted as
reading the email, also when nobody used it. That asked for reviews that weren't needed, and emails could go along to a page by accident.

## Decision

The database clients leave out every field with a `@protected` mark of its own, with Prisma's `omit` for the whole client. A query gets one by naming it.

- The list comes from the marks. `scripts/protected-fields.mjs` writes it next to the generated client, frozen, and a test compares the two. Only the two clients use it.
- Its type goes along with the client (`Db` and `Tx` in `lib/db.ts`), so code that needs a field and doesn't name it doesn't build.
- Scripts, the seed and tests use the same default (`lib/db-node.ts`).
- Better Auth reads whole accounts and can't name a field. Its adapter gets the client with one addition that asks for the email, in `lib/auth/create-auth.ts`, on the same connection.
- The Protected code check follows the same rule. A query whose fields it can't see counts as asking. It also finds other clients and changes to ours, and it compares all of the text of raw SQL.

## Consequences

### Positive

- A review for a field means that the code asks for it.
- A whole user can go to a page without its email.

### Negative

- Raw SQL doesn't know about it, so each raw query needs a review.
- `omit: { email: undefined }` gives the email back. That's how Prisma does it, and the check counts it as asking.
- `Prisma.TransactionClient` still has every field in its type. A test keeps it out of the code.
- A table that's protected as a whole isn't left out of anything. Its fields come back as before.

## Alternatives considered

- **Only the check, with no default.** A query for a whole user would still read the email.
- **A list in the code.** Someone would forget it when they add a mark.
- **A second database client for sign-in.** Each request has one connection, and that would make it two.
- **A generator inside Prisma's own `generate`.** It needs one more package, for a script of a few lines.
