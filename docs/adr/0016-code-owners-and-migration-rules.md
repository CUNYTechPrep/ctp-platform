# 0016. Code owners for shared paths, and checked rules for migrations

- **Status:** Proposed
- **Date:** 2026-12-21

## Context

About ten teams of fellows commit to one repository. Most code belongs to one
team's module, but the schema, the design system, the event catalog, the
experiment registry and the platform config are shared. A careless change there
breaks other teams, the Data teams' views, or staging. Prisma migrations add a
specific risk: an edited or out-of-order migration never reaches databases that
already ran the original, and the drift shows up weeks later.

## Decision

- `.github/CODEOWNERS` lists the shared paths. With "Require review from Code
  Owners" on `main`, a change there needs an owner's approval. Module code has
  no owner.
- CI enforces the migration rules: no edits to migrations already on the base
  branch, new migrations newer than every existing one, and only
  `migration.sql` in a migration folder (`scripts/check-migrations.mjs`), plus a
  check that the migrated database matches `schema.prisma` (`pnpm db:check`).
- Breaking schema changes go in two PRs (expand, then contract).

## Consequences

### Positive

- Shared code gets a second pair of eyes without slowing module work.
- Migration mistakes fail in the PR, not in staging or production.

### Negative

- Until a Platform rotation team exists in GitHub, every shared change waits for Ryan.
- A PR that lands after another team's migration has to regenerate its own.

### Follow-ups

- Ryan: branch rules for `main` and a GitHub team for the Platform rotation.

## Alternatives considered

- **No code owners, trust review.** With weekly rotating roles, nobody would
  reliably see a schema change.
- **One migration owner who writes every migration.** A bottleneck, and fellows
  would never learn the Week 6 material.
