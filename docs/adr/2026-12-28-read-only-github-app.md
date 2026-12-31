# A small read-only GitHub app, and what we keep from it

- **Status:** Accepted. That it only listens is changed by [Publish a board to GitHub](2026-12-30-publish-a-board-to-github.md)
- **Date:** 2026-12-28

## Context

Milestone badges come from GitHub, so that nobody has to grade them. The platform has to know the issues, pull requests and
reviews of each project's repo. Most of those repos belong to a team, and some are private. The
[TPM brief's record](2026-12-23-tpm-brief-from-github-actions.md) said that the platform won't store GitHub activity until about Week 10.
Now it does before spring. The brief stays as it is.

## Decision

- **One app for everyone.** CTP puts it on its own repo, and a team puts it on its organization's.
- **It only listens.** GitHub sends events, signed with a secret. The app has read access to issues and pull requests. The platform doesn't read your code. It
  never asks GitHub for anything, so there's no private key to look after.
- **Only repos that staff put on a team count.** Anyone can install the app, and everything else it sends is left out.
- **We keep little.** Titles, labels, milestones, open or closed, and GitHub's numbers for the people. No text of an issue, comment or
  review, no names, no logins and no code.
- **A planned feature is what it is for the TPM brief:** an issue with `type: feature` and a `Week 5` milestone.
- **It stays apart from the app for protected code,** which sets a commit status and so can write ([protected-code.md](../protected-code.md)).

## Consequences

- The app hears nothing from before it was installed. GitHub's count for a milestone tells us that something is missing. Then there's no badge yet,
  and the team reads how to fix it.
- GitHub doesn't send a failed event again by itself. The next change to the same issue puts it right.
- A project without the app has no milestone badges. Its fellows keep homework badges and FE levels.
- A team manages its own issues, so it could give itself a badge. Badges aren't grades.

## Alternatives considered

- **Reading everything through GitHub's API:** nothing would be missing, but it needs a private key that can read every repo with the app.
  It can come later, for the first load.
- **A webhook in each repo without an app:** each team would hold the secret.
- **One app for this and for protected code:** each team would have to give it permission to write.
