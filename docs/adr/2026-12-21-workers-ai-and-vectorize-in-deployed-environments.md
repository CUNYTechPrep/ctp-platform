# Workers AI and Vectorize, bound only in deployed environments

- **Status:** Proposed. Real AI calls are tried on staging since [No deploy for a PR](2026-12-27-no-deploy-for-a-pr.md). Text from Haiku comes another way, with a key, since [Haiku answers through the classroom router, and the platform checks every reply](2026-12-22-haiku-through-the-classroom-router.md).
- **Date:** 2026-12-21

## Context

The platform plan uses text embeddings for mentor matching and other
similarity features, and AI-written summaries for partners. Cloudflare's
Workers AI and Vectorize run next to the Worker with no extra service or key.
Workers AI has no local mode: a binding makes `wrangler dev` open a remote
session that needs a Cloudflare token. Vectorize has no local simulator. The
page-error gate runs `wrangler dev` in CI without a token, and fellows run it
on their laptops without one.

## Decision

- `AI` and `VECTORIZE` are bound in `env.staging` and `env.production` only,
  with one Vectorize index per environment (768 dimensions, cosine, for
  `@cf/baai/bge-base-en-v1.5`).
- Code reaches them through `lib/ai/runtime.ts`, which fails with a clear
  message when they are missing and lets pages check first.
- Scoring maths (cosine similarity, mean-centering) is pure code in
  `lib/ai/vectors.ts`, so it is tested without the bindings.

## Consequences

### Positive

- Local runs and CI need no Cloudflare token.
- Fellows can try real AI calls on their PR's preview URL.
- No third-party AI provider, and no API key to manage.

### Negative

- AI features can't be exercised locally, only with fakes. Each feature needs
  a fallback for when the bindings are missing.
- Previews share staging's index, so two PRs that write vectors can see each
  other's data (fake people only).

### Follow-ups

- Matching team: the questionnaire, embedding on save, and the assignment step.
- Partners and GitHub team: AI weekly summaries with a text-generation model.

## Alternatives considered

- **Binding AI at the top level.** Breaks `wrangler dev` and the gate without a token.
- **An external embeddings API.** Another key, another bill, and fellows' text
  sent to another company.
- **pgvector in Neon.** Keeps vectors next to the data, but adds an extension
  and query patterns the plan didn't choose; Vectorize was the plan's pick.
