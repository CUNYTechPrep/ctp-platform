# Architecture decision records

This folder holds the architecture and stack decisions for the CTP Spring
Platform. Each record says what was decided, why, what it costs, and what was
considered and rejected. A record describes one decision.

## When to write one

Write a record for any decision that is hard to reverse or that other code will
depend on, for example:

- a new service or Cloudflare binding (KV, R2, D1, Durable Objects, Queues)
- a new framework, library or ORM, or a change to one of the stack choices
- a data-model pattern (how tables relate, ids, soft deletes, audit rows)
- an auth or access rule (who may sign in how, how roles are granted)
- a convention that every feature must follow

Small choices (a helper name, a component's props, a single library call) do not
need a record. `CLAUDE.md` says the same: an architecture or stack decision adds
a record here.

## Numbering and names

- Files are `NNNN-kebab-title.md`, numbered from `0000` in the order they are
  written. Numbers are never reused.
- The title says the decision, not the topic: `0003-neon-postgres-with-prisma.md`,
  not `0003-database.md`.
- Start from [`template.md`](template.md).

## Statuses

| Status | Meaning |
| --- | --- |
| Proposed | Written and under review. Not yet in force. |
| Accepted | In force. The repo follows it. |
| Superseded by NNNN | Replaced by a later record. Keep the file and link to the replacement. |
| Deprecated | No longer applies, and nothing replaces it. Say why in the file. |

Accepted records are not edited to change the decision. To change a decision:

1. Write a new record that supersedes the old one.
2. Update the old record's status line to point at the new record.
3. In the index below, change the old record's status to match, and add a row
   for the new record.

Typos and broken links can be fixed in place.

## Index

| No. | Title | Status | Date |
| --- | --- | --- | --- |
| 0000 | [Record architecture decisions](0000-record-architecture-decisions.md) | Accepted | 2026-12-19 |
| 0001 | [Next.js App Router API via vinext on Cloudflare Workers](0001-vinext-on-cloudflare-workers.md) | Accepted | 2026-12-19 |
| 0002 | [shadcn/ui on Tailwind CSS v4 with components copied into the repo](0002-shadcn-ui-design-system.md) | Accepted | 2026-12-19 |
| 0003 | [Postgres on Neon with Prisma as the ORM](0003-neon-postgres-with-prisma.md) | Accepted | 2026-12-19 |
| 0004 | [GitHub and magic-link sign-in with Better Auth](0004-github-and-magic-link-sign-in.md) | Accepted | 2026-12-19 |
| 0005 | [A fresh CTP design system on top of shadcn/ui](0005-fresh-design-system.md) | Accepted | 2026-12-19 |
| 0006 | [Avatars in R2, served through the Worker under the profile visibility rule](0006-avatars-served-through-the-worker.md) | Accepted | 2026-12-19 |
| 0007 | [Profile visibility, profile creation and 404 for hidden profiles](0007-profile-visibility-and-creation.md) | Accepted | 2026-12-19 |
| 0008 | [Page-error gate in the production build, with Playwright against the built Worker](0008-page-error-gate-in-the-build.md) | Accepted | 2026-12-19 |
| 0009 | [Storybook 11 with its Vitest integration for component and page tests](0009-storybook-with-vitest-browser-mode.md) | Accepted | 2026-12-19 |
| 0011 | [A seeded database of fake people, and masked read-only views for the Data teams](0011-fake-people-and-masked-analytics-views.md) | Proposed | 2026-12-21 |
| 0012 | [One shared events table in Postgres, with a naming convention and a catalog](0012-one-shared-events-table.md) | Proposed | 2026-12-21 |
| 0013 | [Experiments defined in code with stored assignments, feature flags in the database](0013-experiments-in-code-flags-in-the-database.md) | Proposed | 2026-12-21 |
| 0014 | [Staging and production Wrangler environments, with a preview version per PR](0014-staging-production-and-preview-versions.md) | Proposed | 2026-12-21 |
| 0015 | [Workers AI and Vectorize, bound only in deployed environments](0015-workers-ai-and-vectorize-in-deployed-environments.md) | Proposed | 2026-12-21 |
| 0016 | [Code owners for shared paths, and checked rules for migrations](0016-code-owners-and-migration-rules.md) | Proposed | 2026-12-21 |
| 0017 | [Homework code runs in the fellow's own browser, in a locked frame](0017-run-homework-code-in-the-browser.md) | Proposed | 2026-12-22 |
| 0018 | [Homework lives in the database, imported from a private repo, with made-up examples here](0018-homework-imported-from-a-private-repo.md) | Proposed | 2026-12-22 |
| 0019 | [React Flow draws the app maps and the diagrams fellows make](0019-react-flow-for-maps-and-diagrams.md) | Proposed | 2026-12-22 |
| 0020 | [Haiku answers through the classroom router, and the platform checks every reply](0020-haiku-through-the-classroom-router.md) | Proposed | 2026-12-22 |
| 0022 | [One command runs the platform locally, with its own Postgres and a sample sign-in](0022-one-command-for-local-work.md) | Proposed | 2026-12-23 |
