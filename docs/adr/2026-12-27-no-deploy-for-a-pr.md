# No deploy for a PR

- **Status:** Proposed
- **Date:** 2026-12-27

## Context

[Staging and production Wrangler environments, with a preview version per PR](2026-12-21-staging-production-and-preview-versions.md)
gave each PR a preview version of the staging Worker. The job was there, but skipped
itself, because nobody set it up. Since then `pnpm local` starts the whole platform with
fake people on anyone's computer, and staging is there for what's merged.

A preview also needs a Cloudflare token in reach of a PR's own code, so someone has
to approve each one.

## Decision

A PR isn't deployed. It's tried on a computer, and on staging once it's merged. The
rest of the older record stays: staging follows `main`, and production is deployed by
hand.

## Consequences

### Positive

- No PR can reach a deploy token, and nobody has to approve previews.
- A PR that adds a migration is tried the same way as any other.

### Negative

- Someone without the platform on their computer sees a change only after the merge.
- Workers AI and Vectorize can't be tried before the merge.

### Follow-ups

- Ryan can delete the GitHub environment named `preview` ([deploys.md](../deploys.md#github-environments)).

## Alternatives considered

- **Keep previews, with reviewers.** One approval per PR, for something that local and staging show too.
- **Previews in a Cloudflare account of their own.** A token there couldn't touch production, but it's a second account to set up and pay for.
