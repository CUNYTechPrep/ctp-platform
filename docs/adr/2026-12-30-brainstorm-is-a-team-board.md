# Brainstorm is a board that the team shares

- **Status:** Proposed
- **Date:** 2026-12-30

## Context

[Brainstorm stays in the browser](2026-12-29-brainstorm-stays-in-the-browser.md) gave every fellow a chat of their own. A team plans a sprint together, though: the TPM shares a screen, people call out ideas, and at the end somebody has to do each one. A private chat helps with one issue, and not with who does what by when.

## Decision

- **One board for each team and sprint, saved on the server.** Everyone on the team sees the same one, live. Staff get no page with it.
- **It has lanes for people and columns for weeks.** A large card takes the whole sprint. What's left from an earlier sprint comes first.
- **GitHub stays the source of truth.** Issues are read from what GitHub told us each time. The board keeps only what's different, and lets go of it once GitHub has it.
- **The board changes by small steps** that the server checks, one at a time for a team. A step on a card that someone else rewrote is refused, and shows both versions.
- **The AI only suggests.** Its answer has one fixed form with four kinds: a card, a change, a link, a question. Nothing is on the board before a person accepts it. Without the AI the board does all the rest.
- **An idea isn't saved,** only what the team makes of it.
- **The board goes 30 days after its sprint.**
- **Nothing is written to GitHub yet.** Each card opens GitHub's form, filled in. Publishing the whole board is a decision of its own.

What stays from the earlier record: staff turn it on for each team, a flag turns it off for all, a partner's team never has it, tokens are counted by team, and it goes through the classroom router.

## Consequences

### Positive

- The team plans in one place, and sees what can't be done in time while it still can change it
- A closed tab or another computer loses nothing
- The AI knows the whole plan, so it can find what's missing or waits for something

### Negative

- We keep words that fellows wrote, so they have to be protected and deleted in time
- Everyone's page asks every four seconds whether something changed
- Until there's a way to publish, somebody has to press a button on GitHub for each card

## Alternatives considered

- **A shared chat.** It shows what was said, and not the plan that came out of it
- **GitHub Projects.** It has the board, and not the AI, the North Star or the warnings, and each team would have to set it up
- **A live connection for each page.** It's faster than asking, and one more service to run for a page that's open an hour every two weeks
