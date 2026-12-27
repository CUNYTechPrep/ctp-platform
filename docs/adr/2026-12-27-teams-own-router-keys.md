# Teams, and router keys that a team owns

- **Status:** Accepted
- **Date:** 2026-12-27

## Context

Fellows build projects in teams, and a hosted project needs a router key of its own. A key belonged to one person, so it stopped when that person
left, and the project with it. Nothing on the platform said who is on a team.

## Decision

- `teams` has a name, a cohort, a track, a section and a project. `team_members` has one row for each stay, so the history isn't lost.
- The staff of the track change its teams, with the permission they have for its fellows. There's no new permission.
- A key has exactly one owner, a person or a team, and the database checks it. Staff say who it is. We never guess it from a key's name.
- A team's key is for the staging or the production site of its project. It's only for the models: a key for Claude Code is one person's.
- A team's key doesn't stop with anyone on the team. Being dropped and having an account removed both leave it on.
- The staff of the team's track handle its keys.
- Everyone on the team sees what its keys used and what's left, and never the key.

## Consequences

### Positive

- A hosted project keeps working when someone leaves.
- After a cohort is over, its track's staff can still stop a team's key.
- What a project uses counts for the team, and not for whoever happened to have the key.

### Negative

- Someone who left may still know the key. The help says so, and staff have to make a new one.
- The router keeps use by key. When someone's key moves to a team, what it used before counts for the team too. The window says so, and the audit log keeps who had it.
- Deleting a cohort deletes its teams, and their keys keep working without an owner. Staff see them as not linked to anyone.

### Follow-ups

- Weekly roles, matching and the showcase build on these tables.
