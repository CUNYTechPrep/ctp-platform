# Feature flags are changed, and counted, on the platform dashboard

- **Status:** Proposed
- **Date:** 2026-12-28

## Context

Flags are rows in the database ([the record](2026-12-21-experiments-in-code-flags-in-the-database.md)). Changing one took Prisma Studio or SQL on the right
database, and nothing showed whether a flag was used, or by how many.

## Decision

- **`/platform/flags` shows every flag** to everyone who can open the dashboard, as counts only.
- **Changing one takes a permission of its own,** `flags.manage`. Admins have it and can add it to one person. The server checks it each time.
- **Off is one press.** On asks for whom, and once more before it's for everyone.
- **Each check is counted in Cloudflare,** in the dataset that has the pages, and not as a row in our database.
- **When a rollout changed comes from the audit log.** The page shows when and what, and never who.

## Consequences

- Each site has its own flags, so a rollout on staging says nothing about production.
- Someone with `flags.manage` can turn on code that isn't ready. The audit log says who did.
- A check adds one count. Cloudflare includes 10 million a month.
- How many people a flag reaches is worked out for everyone each time the page opens. With thousands of people that needs another way.

## Alternatives considered

- **Leaving it to the Admin team's pages:** a rollout belongs next to what fails and what's slow.
- **A row for each check:** many writes, for a number.
- **A flag service:** one more account and one more bill, for a table we have.
