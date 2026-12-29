# Experiments defined in code with stored assignments, feature flags in the database

- **Status:** Proposed. Results are read as counts since [Counts in the analytics views](2026-12-26-counts-in-analytics-views.md).
- **Date:** 2026-12-21

## Context

Ryan opened the platform to the Data teams for any experiment they design, A/B
and others. The plan's first example is a reminder-timing test for events.
Experiments touch real fellows, so each needs review before it starts, and its
results are only valid if a person's variant never changes mid-experiment.
Separately, every team needs a way to ship a feature dark and turn it on, for
some roles or a share of people, without a deploy.

## Decision

- Experiments are defined in `lib/experiments/registry.ts`, so each one goes
  through a PR that the platform owner approves and the Platform rotation reviews. A
  definition has variants with weights and optional settings, a holdout share,
  a traffic share for ramping, eligible roles, a status and an optional window.
- Assignment is decided by hashing the unit id with the experiment's salt, then
  stored in `experiment_assignments`, so it is stable even if weights change.
- Exposure is logged once per unit as `experiments.exposure.logged` in the
  shared events table, so outcomes and exposures join in one place.
- Feature flags live in the `feature_flags` table, so staff can change them
  without a deploy.

## Consequences

### Positive

- Every experiment is reviewed, versioned and visible in Git.
- Assignment is deterministic, sticky and cheap (one read, one write the first time).
- The Data teams analyse experiments with the same masked access they already have.

### Negative

- Starting or stopping an experiment takes a deploy (a few minutes through
  CI), not a click. A fast stop can use `endsAt` set in advance, or a flag
  wrapped around the experiment.
- Changing flags needs database access until the Admin team builds a screen.
- No built-in statistics: the Data teams own the analysis.

### Follow-ups

- Admin team: a staff screen for flags and a read-only list of experiments.
- Data teams: a shared analysis notebook or query for exposure-based results.

## Alternatives considered

- **Experiments in the database with a staff screen.** Faster to change, but
  no review before an experiment reaches fellows, and no screen exists yet.
- **A hosted experimentation service.** Costs money, sends fellows' activity
  to another company, and hides the method the Data teams are meant to learn.
- **Hash-only assignment with nothing stored.** Simpler, but changing weights
  would silently move people between variants.
