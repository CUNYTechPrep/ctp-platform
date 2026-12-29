# Feature flags are changed, and counted, on the platform dashboard

- **Status:** Proposed. New flags come in with a PR since [Feature flags are listed in the repo](2026-12-29-feature-flags-listed-in-the-repo.md).
- **Date:** 2026-12-28

## Context

Flags are rows in the database ([the record](2026-12-21-experiments-in-code-flags-in-the-database.md)). Changing one took Prisma Studio or SQL on the right
database, and nothing showed whether a flag was used, or by how many.

## Decision

- **`/platform/flags` shows every flag** to everyone who can open the dashboard, as counts only.
- **Fellows control every flag,** and it's up to them to know what one does. This is their platform. TAs and instructors only look.
- **Flags in protected code are locked.** Their names are in a file that needs Ryan's review, and a test fails when one is missing. Changing those takes `flags.manage`, which
  Admins have and can add to one person. The server checks both each time.
- **Off is one press.** On asks for whom, and once more before it's for everyone.
- **Each check is counted in Cloudflare,** in the dataset that has the pages, and not as a row in our database.
- **When a rollout changed comes from the audit log.** The page shows when and what, and never who.

## Consequences

- Each site has its own flags, so a rollout on staging says nothing about production.
- A fellow can turn on code that isn't ready, or turn off another team's feature. The audit log says who did.
- A check adds one count. Cloudflare includes 10 million a month.
- How many people a flag reaches is worked out for everyone each time the page opens. With thousands of people that needs another way.

## Alternatives considered

- **Only the flags of your own team:** nothing says which team a flag belongs to.
- **Leaving it to the Admin team's pages:** a rollout belongs next to what fails and what's slow.
- **A row for each check:** many writes, for a number.
- **A flag service:** one more account and one more bill, for a table we have.
