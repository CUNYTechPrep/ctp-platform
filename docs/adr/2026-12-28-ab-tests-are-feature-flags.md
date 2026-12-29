# Any fellow can run an A/B test of a feature flag

- **Status:** Proposed
- **Date:** 2026-12-28

## Context

Experiments are in code and need a staff stakeholder's approval ([the record](2026-12-21-experiments-in-code-flags-in-the-database.md)). Fellows control feature flags
themselves now ([the record](2026-12-28-change-feature-flags-on-the-dashboard.md)), and it's their platform. Results took SQL.

## Decision

- **An A/B test belongs to a flag.** It has two to five versions, a split, an event it's judged by, and an end. It's a row in the database, so starting one takes no deploy.
- **Any fellow starts and stops one, without approval.** For a locked flag it takes `flags.manage`, like every change to it.
- **It uses what experiments have already:** the same stable split, stored assignments and exposure events. Who is in one is in the same table.
- **`/platform/experiments` shows what came of each** to everyone who can open the dashboard, from the same counts as the Data teams read. A version with fewer than five people
  shows no result.
- **It says "can't tell yet"** when the 95% interval of a difference has 0 in it.
- **The registry stays** for visitors, holdouts and settings, with its review.

## Consequences

- Nobody checks a test before it reaches fellows. The rules are in [experiments.md](../experiments.md), and the dialog repeats the main one. The audit log says who started it.
- A flag's rollout can't change while it has a test. Turning it off always works.
- Someone who looks every day can still stop at a lucky moment. The page says to wait for the end.
- Each check of a flag with a test reads and writes a little more in the database.
- The code has to ask for the versions by name, and someone has to take the losing ones out.

## Alternatives considered

- **Every experiment in the registry:** each needs a PR and an approval, which is what fellows shouldn't need.
- **A table of its own for who got what:** the analytics views would need a second set.
- **Stopping by itself at the end:** nobody would have picked what people get then.
