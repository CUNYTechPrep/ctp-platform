# Some teams plan somewhere else

- **Status:** Proposed
- **Date:** 2026-12-29

## Context

Every team had a sprint page with roles, standup notes and a retro. A team with an EPL partner has the partner's meetings and tools, and no TPM, so the page asked for things it doesn't do. Its fellows' roles also looked like they were missed.

Teams also had no place for what they're building it for.

## Decision

- **A team has a setting for whether it plans on the platform.** While it's off, there are no sprints, roles, standup notes or timeline for it, the server refuses changes to them, and nothing reads as missed.
- **It's a setting and not worked out from partners.** A team's first partner turns it off, in the form and on the server, and whoever saves sees that and can turn it on again when the partner wants it. Then the team has the goal, roles, standup notes and retro, and nothing that needs the GitHub app, which never goes on a partner's repo. Teams that had a partner when this came in start with it off.
- **What a team wrote stays.** Turning the setting on again brings it back. A role badge that someone has stays theirs, and staff can still give one by hand.
- **A team that plans here has a North Star:** one sentence on the sprint page, under what they build. Anyone on the team can change it. It's never needed to start a sprint.

## Consequences

### Positive

- A partner's team sees only what it uses
- Anything new that's part of planning has one question to ask, `plansOnTeam()`

### Negative

- Fellows on such a team can't earn a role badge from what's counted here
- One more box in a form that's long already

## Alternatives considered

- **Going by whether a team has a partner:** a team can have a partner who only follows along, and still plan here
- **Showing the North Star on the project's public page:** it's for the team while they plan, and they'd write it differently for strangers
