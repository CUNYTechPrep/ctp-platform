# Changing the shared schema

Every team builds on one Postgres schema (`prisma/schema.prisma`), so a schema
change can break another team's module, the masked `analytics` views or a
platform data team's queries. This is the process for any change under `prisma/`.

## Steps

1. **Say it first.** Bring the change to the weekly TPM sync (or the TPM
   channel) if another team reads the tables you're changing.
2. **Branch from the latest base** (`git pull` on `main` first).
3. **Edit `prisma/schema.prisma`,** and mark what's private or decides access
   ([the list](protected-code.md#marks-in-the-schema)).
4. **Create the migration locally:**

   ```bash
   pnpm db:migrate --name add_rsvps     # creates prisma/migrations/<timestamp>_add_rsvps and applies it
   pnpm db:generate                     # refresh the Prisma clients
   pnpm db:seed                         # still works?
   ```

5. **Hand-written SQL** goes at the end of the new `migration.sql`: CHECK
   constraints, views, data backfills. If the table holds people's data and
   the platform data teams need it, add a masked view in `analytics` in the same
   migration (rules in [data-teams.md](data-teams.md)).
6. **Commit the schema and the migration together**, in their own commit.
7. **Open the PR.** CI runs the checks below. The Platform rotation reviews it,
   and so does Ryan, for every schema change.
8. **After merge**, CI applies it to staging. Production gets it the next time
   someone runs **Deploy to production** ([deploys.md](deploys.md)).

## Rules

| Rule | Why | Checked by |
| --- | --- | --- |
| Never edit or delete a migration that is already on the base branch | Staging and production have already run it; an edit never reaches them | `scripts/check-migrations.mjs` (the **Migration rules** check) |
| A new migration's timestamp is newer than every migration on the base | Migrations run in name order; an older name would run out of order | same |
| A migration folder holds only `migration.sql` | Prisma reads only that file | same |
| Every schema change has a migration, and every migration matches the schema | Otherwise the next `pnpm db:migrate` creates a surprise migration for someone else | `pnpm db:check` in the main CI job |
| Views in `analytics` hide personal fields | The platform data teams' rule | `lib/analytics/views.test.ts` |

The check only runs again when your PR changes. So if someone merges a migration
while yours is open, it still looks green until you update the branch, which GitHub
asks for before the merge once Ryan's setup below is done. Then the order check fails.
Rebase, delete your migration folder, run `pnpm db:migrate --name …` again (it
gets a new timestamp), and push.

## Changes that remove or rename

Removing or renaming a column breaks any module still reading it, and
production runs the old code until the next deploy. Do it in two PRs:

1. **Expand:** add the new column (or table), write to both, backfill in the
   migration, and switch readers to the new one.
2. **Contract:** once every module reads the new one and that has reached
   production, remove the old column in a second migration.

Never drop a table or column that holds people's data without Ryan's approval
in the PR. If one got through and data is gone: [restore.md](restore.md).

## Commands

| Command | What |
| --- | --- |
| `pnpm db:migrate --name x` | Create and apply a migration locally (`prisma migrate dev`) |
| `pnpm db:deploy` | Apply pending migrations (CI on staging and production) |
| `pnpm db:check` | Fails if the database and `schema.prisma` differ |
| `node scripts/check-migrations.mjs origin/main` | The PR rules above, against a base branch |

## Code owners

`.github/CODEOWNERS` names who must approve changes to shared paths, like the
schema, the design system and the platform config. Module code has no owner, so
teams review their own work. The last part of that file is protected code, which
also needs a review when code elsewhere starts to use it:
[protected-code.md](protected-code.md).

A new table goes on that list too, as private or read-only. A test fails without it.

Ryan's setup for `main`, with the code owners and the checks a PR has to pass, is in
[protected-code.md](protected-code.md#turn-it-on-ryan). **Require branches to be
up to date before merging** matters here: without it, two PRs that each add a
migration can both be green and still merge in the wrong order.
