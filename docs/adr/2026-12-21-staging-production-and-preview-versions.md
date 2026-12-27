# Staging and production Wrangler environments, with a preview version per PR

- **Status:** Proposed. PRs have no preview since [No deploy for a PR](2026-12-27-no-deploy-for-a-pr.md). Staging also has whoever signed in to try it: see [Trying a change](../deploys.md#trying-a-change).
- **Date:** 2026-12-21

## Context

Until now the repo had one Worker configuration and CI that only checked code.
In the spring, about ten teams merge into one codebase. Each PR needs a place
to look at it running, merged work needs a shared environment that is not
production, and production holds real fellows, so fellows must not be able to
reach it or its data.

## Decision

- `wrangler.jsonc` keeps the top level for local and CI runs and adds
  `env.staging` and `env.production`, each with its own Worker, KV namespace
  and R2 bucket. Builds pick one with `CLOUDFLARE_ENV`.
- Each PR from a branch in the repo gets a preview **version** of the staging
  Worker with the alias `pr-<number>`, uploaded by CI after the checks pass.
  It shares staging's secrets and database, which hold only fake people.
- Every push to `main` migrates and seeds staging, then deploys it.
- Production is deployed by hand from `main`, after CI passed on that commit
  and after a reviewer approves the `production` GitHub environment. The seed
  never runs there.
- Cloudflare and database secrets live in GitHub environments with required
  reviewers on `preview` and `production`.

## Consequences

### Positive

- Every PR gets a link that reviewers and staff stakeholders can open.
- Staging always matches `main`, so the weekly TPM sync can look at it.
- Production changes only when someone chooses to deploy.

### Negative

- Previews share staging's sign-in settings, so signed-in pages are checked on
  staging, not on the preview.
- PRs with migrations get no preview, since staging only migrates from `main`.
- Each preview needs a reviewer's approval, to protect the Cloudflare token.

### Follow-ups

- Workers AI and Vectorize bindings go into `env.staging` and `env.production`
  only (next PR), because remote-only bindings break `wrangler dev` without a
  token.
- #16's `EMAIL` binding needs adding to both environments when it merges.
- A Neon branch per PR would give migration PRs a preview; left for later.

## Alternatives considered

- **A separate Worker per PR.** Costs a Worker per PR and leaves orphans to
  clean up; preview versions are built for this.
- **Deploying production on every merge.** Fast, but a fellow's merge would
  reach real people with no one choosing to ship it.
- **Repo-level secrets.** Any PR from a branch in the repo could read them.
