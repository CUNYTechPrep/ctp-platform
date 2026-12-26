# Postgres on Neon with Prisma as the ORM

- **Status:** Accepted. Previews share staging's database since [Staging and production Wrangler environments, with a preview version per PR](2026-12-21-staging-production-and-preview-versions.md).
- **Date:** 2026-12-19

## Context

The platform stores people, roles, profiles, cohorts, organizations,
invitations and an audit log. These are related records that features will
share: a profile belongs to a user, a user belongs to cohorts and organizations,
and an invitation creates memberships when accepted. The app runs on Cloudflare
Workers, so the database driver has to work over HTTP or WebSocket, not raw TCP
pools shared between requests. Fellows will meet Postgres and SQL at work, and
the team needs preview environments that do not share data with production.

## Decision

We store data in Postgres on [Neon](https://neon.com) and access it through
[Prisma](https://www.prisma.io) 7 (`prisma` and `@prisma/client` 7.10.x) with
driver adapters:

- `@prisma/adapter-neon` for Neon hosts (`*.neon.tech`), over WebSocket.
- `@prisma/adapter-pg` for any other host, such as local Postgres 16.

`pickAdapterKind()` in `lib/db.ts` chooses the adapter from the connection URL.
The schema is `prisma/schema.prisma`, and migrations are SQL files in
`prisma/migrations/`.

Why Postgres: the data is relational and shared across features, and Postgres
is the database fellows will use at work.

Why Neon: it is serverless Postgres, reached over a driver that works inside
Workers. Its database branching suits preview environments.

Why Prisma: the schema file is a readable single source for the data model. It
generates types, and the same file drives migrations and Prisma Studio. Prisma
7's driver adapters run on Workers, so the same ORM works in the Worker and in
Node scripts.

Evidence in the repo:

- `package.json`: `@prisma/client`, `@prisma/adapter-neon`, `@prisma/adapter-pg`,
  `prisma` at 7.10.1, and `@neondatabase/serverless`.
- `lib/db.ts`: `pickAdapterKind`, `createAdapter`, `createPrismaClient`, `withDb`.
- `prisma/schema.prisma` generates two clients from one schema: `generated/prisma`
  (`runtime = "workerd"`, used by the app) and `generated/prisma-node`
  (`runtime = "nodejs"`, used by the seed and Node scripts).
- `docs/data-model.md` documents the tables and the per-request client rule.

## Consequences

### Positive

- One schema file shows the whole data model. Migrations, types and Studio all
  come from it (`pnpm db:migrate`, `pnpm db:generate`, `pnpm db:studio`).
- Neon and local Postgres run the same SQL, with the adapter chosen from the URL.
- Better Auth's Prisma adapter works with the schema's auth tables.
- Fellows learn SQL-backed relational design and the ORM they can read.

### Negative

- Prisma's `workerd` client loads a WASM query compiler built for Workers. It
  loads in Node but its queries fail there. That is why the repo has two
  generated clients (`docs/data-model.md`, "Why two generated clients").
- Prisma creates a client per request and disconnects it. The rule is in
  `withDb()` and must be followed everywhere (`docs/data-model.md`, "Per-request
  client rule").
- Some constraints cannot be written in `schema.prisma`. The invitation CHECK
  constraint (at least one of `email` and `githubLogin`) is raw SQL in the init
  migration, so migrations are not only generated.
- `prisma migrate dev` needs a shadow database, so local Postgres users need
  `CREATEDB`. Production uses `prisma migrate deploy`, which does not.
- Prisma is a larger dependency than Drizzle, and it adds a generation step on
  install (`postinstall`).

### Follow-ups

- Keep the auth tables' field names in step with Better Auth's version
  (`docs/data-model.md` checks them against 1.7.31). Magic-link tokens are stored
  in plain text in `verifications`; hashing them is a follow-up in `docs/auth.md`.
- Decide whether preview environments use Neon branches. The repo does not
  create branches today.
- Run `pnpm db:deploy` against Neon before any deploy that needs new tables.

## Alternatives considered

- **Drizzle ORM.** A lighter library that stays close to SQL and has no
  generated client, which avoids the two-client split and the separate generate
  step. Its strengths are real: it is lighter, closer to SQL, and a team that
  knows SQL well would find it direct. Rejected because the schema file as the
  single readable source, with generated types, migrations and Studio from one
  place, suited fellows who are still learning the data model. The cost of the
  choice is the two generated clients and the WASM query compiler described
  under Negative above.
- **Cloudflare D1.** SQLite-based, native to Workers, with bindings and no
  separate account. Rejected for the core because the data is relational and
  shared across features, and the team wants Postgres skills that carry over to
  work. D1 remains an option for a feature that needs a small, Workers-local
  store.
