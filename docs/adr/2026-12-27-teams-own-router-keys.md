# Teams, and router keys that a team owns

- **Status:** Accepted
- **Date:** 2026-12-27

## Context

Fellows build projects in teams, and a hosted project needs a router key of its own. A key belonged to one person, so it stopped when that person
left, and the project with it. Nothing on the platform said who is on a team.

## Decision

- `teams` has a name, a cohort, a track, a section and a project. `team_members` has one row for each stay, so the history isn't lost.
- The staff of the track change its teams, with the permission they have for its fellows. There's no new permission.
- A team can own a key (`router_keys.teamId`). Staff say so. We never guess it from a key's name.
- A team's key doesn't stop with its person. Being dropped and having an account removed both leave it on.
- The staff of the team's track can handle its keys, no matter whose name they're in.

## Consequences

### Positive

- A hosted project keeps working when someone leaves.
- After a cohort is over, its track's staff can still stop a team's key.

### Negative

- Someone who left may still know the key. The window and the team's page say so, and staff have to make a new one.
- A key is still in one person's name, and what it used counts for that person.

### Follow-ups

- Weekly roles, matching and the showcase build on these tables.
