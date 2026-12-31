# Role badges are counted from GitHub

- **Status:** Accepted. Who gives the badge changed: [staff do](2026-12-29-staff-give-role-badges.md). What it takes changed too: [one good week](2026-12-30-one-good-week-for-a-role-badge.md)
- **Date:** 2026-12-28

## Context

Teams pick who's the TPM and who has DevOps, Security and Platform each sprint ([record](2026-12-28-team-roles.md)). A badge for a role should come by itself, with
nobody grading. Staff also want to see who does what on each team.

## Decision

- **The GitHub app hears about more:** finished builds of the main branch, code scanning alerts and Dependabot alerts. It still only listens and can't change anything
  ([record](2026-12-28-read-only-github-app.md)). Of an alert we keep when it opened and closed, and never what it's about.
- **Each badge has a few rules** that are either held or not. They're in [github-app.md](../github-app.md#role-badges).
- **The one who was picked gets it,** when the sprint is over and all of it held. A sprint gives a badge once, so one that staff take away stays away.
- **Only they see how it's going.** The rest of the team sees who has the role and what it takes.
- **We don't guess.** Platform needs to know which code teams share, and so does Security when teams share a repo. Until then the page says that it isn't counted.
- **Who's doing what is for a track's TAs, instructors and staff.** It has no ranking. Homework is on it only for those who may read that homework.

## Consequences

- The app asks for three more read permissions when it's registered.
- A team without the app on its repo has no role badges. Staff can still give one.
- A team manages its own repo, so it could give itself a badge. Badges aren't grades.
- We can't tell whether Dependabot is on, only whether it has open alerts.

## Alternatives considered

- **Asking GitHub's API:** it can say more, but it needs a private key.
- **TAs give the badges:** rejected, because nobody should have to grade them.
