# Teams pick their roles on the platform

- **Status:** Proposed
- **Date:** 2026-12-28

## Context

Each sprint, someone on a team is the TPM, and others have DevOps, Security and Platform. A role badge should come by itself from GitHub, with nobody grading, so the
platform has to know who has which role. Teams kept that in the README of their GitHub Project, which the platform doesn't read.

## Decision

- **One page for the whole semester,** `/me/team/roles`. Anyone on the team picks who has each role in each sprint.
- One person for each role in a sprint. Someone can have two roles, because some teams are small.
- **A pick stays once its sprint is over.** What's empty can still be filled in.
- The roles are part of the track's set in `lib/team-badges/sets.ts`, so another track can have its own.
- Each change is in the audit log.

## Consequences

- The README of the GitHub Project doesn't need the list anymore.
- Nothing gives a role badge from this yet. That comes with the rules for what counts on GitHub.
- After a sprint nobody can fix a wrong pick on the page.

## Alternatives

- **Reading the README:** rejected, because it's free text.
- **Staff pick:** rejected, because the team decides.
