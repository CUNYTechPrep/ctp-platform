# Finishing a cohort pauses its fellows' keys, except a team's

- **Status:** Accepted
- **Date:** 2026-12-27

## Context

Router keys cost money, and fellows get them for the time they're in the program. When a cohort ends, their keys should stop. But some keys are in
the settings of a team's hosted project, and that should go on. [A team can own a key](2026-12-27-teams-own-router-keys.md), so we know which ones.

## Decision

- Finishing a cohort pauses the router keys of the fellows who become alumni, and of its alumni who still have one that works.
- A key that a team owns stays on.
- Before anything happens, staff see which keys are paused and which stay on. The server refuses when a key would be paused that wasn't on that list.
- The router confirms each key first, as in [a drop](2026-12-27-dropped-is-read-from-membership.md). `router_keys.pausedByCohortId` says which ones to
  resume when the cohort is opened again, for people who can have a key then. Alumni's stay paused.

## Consequences

### Positive

- Keys of a finished cohort can't go on spending, and it can be undone.
- A project that's hosted keeps working.

### Negative

- Someone has to give a project's key to its team before the cohort ends. The list in the window is there to catch the ones they forgot.
- Whoever finishes cohorts may not be able to do that, and then has to ask the staff of the track.
- A team's key still stops on its own last day.
