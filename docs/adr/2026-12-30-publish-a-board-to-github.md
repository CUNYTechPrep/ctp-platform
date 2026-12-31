# Publish a board to GitHub

- **Status:** Proposed
- **Date:** 2026-12-30

## Context

A team plans its sprint on its [Brainstorm board](2026-12-30-brainstorm-is-a-team-board.md), and the plan counts once it's on GitHub. Until now somebody pressed a button on GitHub for each card.
[The GitHub app](2026-12-28-read-only-github-app.md) only listens, and has no key.

## Decision

- **The same app may also write issues.** One app is less to install and to look after than two. It gets **Issues: Read and write**, and everything else stays read-only.
- **Only a person's press writes.** The AI, an event or a timer never does.
- **Only public repos of teams without an EPL partner.** GitHub is asked each time.
- **People see every word first.** The list is saved, and the press sends exactly that list, or nothing when the board changed.
- **Who may, and whose issue it is, is checked before each change,** by what GitHub says then.
- **A few kinds of change.** It makes issues, changes a few parts of the team's own ones, and closes one as not planned. It never deletes, finishes or reopens one.
- **GitHub's labels hold what we know about an issue:** its type, its size, and the sprint it's left from. The platform keeps no value that could disagree. Fields that GitHub has, like the milestone, stay fields.
- **One file reads the key,** and a token for one press works for the issues of one repo.
- **It never sends the same issue twice.** When it can't tell what happened, it says so.

## Consequences

### Positive

- A board is on GitHub a minute after the team agrees
- The labels, milestones and links that badges and charts need are right without anyone knowing their names

### Negative

- There's a key to look after. Whoever has it can write issues in every repo with the app
- What's published is public at once. We show it first, and we can't take it back
- One change a second is slow for a full board
- An installation has to accept the new permission when the app had fewer before

## Alternatives considered

- **Signing in to GitHub as the fellow.** Issues would have their name on them, but the platform would hold a token for each person
- **A second app that writes.** Each team would install two, and we'd look after both
- **Only GitHub's form.** It needs no key, and stays for sites without one
- **A queue that goes on in the background.** It would still be sending when someone has left the page or the team
