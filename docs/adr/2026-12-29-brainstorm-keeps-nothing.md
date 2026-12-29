# Brainstorm keeps nothing

- **Status:** Proposed
- **Date:** 2026-12-29

## Context

Writing a good issue takes practice, and an AI can help a team work out a feature. TPMs change every sprint, so what one of them worked out has to reach the next. We looked at two other ways:

- An AI that comments on issues. It needs an app that writes in people's repos.
- One saved chat for each team. It keeps fellows' words in our database, and shows everyone what a teammate typed while thinking.

## Decision

- **Every session is fresh and lives in the page.** We save none of it, and nobody else sees it.
- **Issues and the North Star are the memory.** The AI starts from their titles and that one sentence. Something worth keeping becomes an issue.
- **The GitHub app stays read-only.** A draft opens GitHub's own form, filled in, and a person sends it.
- **The AI has no tools and one fixed answer form.** What people type, and the titles of issues, can be made to trick it.
- **Staff turn it on for each team,** and a flag turns it off for all. A partner's team never has it, because it plans the partner's way.
- **We count tokens by team and not by person.**
- **It goes through the classroom router** with whatever model that has. Nothing here depends on one provider.

## Consequences

### Positive

- Fellows can think out loud, and there's nothing to keep safe or delete
- Teams write things down where the work is
- The data teams get an AI feature with a score to beat

### Negative

- Closing the page loses the session. The page asks first when a draft would be lost
- The AI knows only titles, so a vague title helps nobody
- "Blocked by" has to be set by hand on GitHub, because its form can't be filled in with that
- When one team uses a lot, we can't tell who
