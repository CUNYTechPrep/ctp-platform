# Brainstorm stays in the browser

- **Status:** Superseded by [Brainstorm is a board that the team shares](2026-12-30-brainstorm-is-a-team-board.md)
- **Date:** 2026-12-29

## Context

Writing a good issue takes practice, and an AI can help a team work out a feature. TPMs change every sprint, so what one of them worked out has to reach the next. We looked at two other ways:

- An AI that comments on issues. It needs an app that writes in people's repos.
- One saved chat for each team. It keeps fellows' words in our database, and shows everyone what a teammate typed while thinking.
- A chat that's gone with the page. Then a closed tab loses an hour of work.

## Decision

- **A chat is one person's, and only their browser keeps it.** That's what was said, the drafts and what isn't sent, by account and team. We save none of it, and the platform shows it to nobody else. It does go to whoever runs the model, and the owner of that account may be able to read it there.
- **It ends.** "Start over" and signing out delete it, and after 30 days it's too old. Past 200,000 characters the oldest messages go first.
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

- It's on one device. Another computer or browser starts empty
- Someone who doesn't sign out on a shared computer leaves it there for up to 30 days. The page says where it is
- The AI knows only titles, so a vague title helps nobody
- "Blocked by" has to be set by hand on GitHub, because its form can't be filled in with that
- When one team uses a lot, we can't tell who
