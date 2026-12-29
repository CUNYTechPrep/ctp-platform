# A scheduled GitHub Actions script writes the TPM brief

- **Status:** Proposed
- **Date:** 2026-12-23

## Context

A different fellow is TPM each sprint, and needs to know before standup what the
team's plan says is done, late and next, and which pull requests are stuck on a
review. Teams keep that plan as GitHub issues
with a milestone per class week. GitHub shows a milestone's progress for the
whole repo, not per team, and its burn up chart doesn't show what was due.

It has to work by Week 2. The platform won't store GitHub activity until about
Week 10. (Changed since: it does [before spring](2026-12-28-read-only-github-app.md).)

## Decision

A script in `scripts/tpm-brief/` runs on a schedule in GitHub Actions, reads
issues, pull requests and reviews with the workflow's own read-only token, and posts one message per team
through a Slack incoming webhook.

- **The due week is the milestone,** not a field on the Projects board. The
  workflow's token can read milestones. It can't read an organization's Projects.
- **Code counts, Haiku words.** Haiku writes one sentence and one question from
  counts, titles and CodeRabbit's headlines, through the classroom router. Code checks both, and the
  brief is complete without them.
- **Teams, never people.** Nothing about who did what is read into the facts, and people's comments are
  counted, not quoted.
- **Off until a repository variable is on.** Merging this posts nothing.
- **The secrets live in a `tpm-brief` environment that only `main` can use,** so a
  workflow changed on a branch can't read them.

## Consequences

### Positive

- No new service, table or dependency, and nothing to deploy.
- Anyone can run it on made-up issues with no keys.

### Negative

- It's only as good as the issues. A closed feature may not work.
- The class calendar is in code, so a moved class is a PR.
- Scheduled runs can start late, and there is no history to draw a chart from.

### Follow-ups

- Ryan: the environment, the Slack webhook, the router key and the switch (`docs/tpm-brief.md`).
- Partners and GitHub team: move it onto stored GitHub activity when that exists.

## Alternatives considered

- **GitHub Projects alone.** Free, and still the board teams plan on. It doesn't
  tell a new TPM what to ask about.
- **A Cloudflare cron trigger in the platform.** It needs a GitHub App and a
  deploy first. A good home for it later.
- **Haiku reads the issues and does the counting.** It can miscount, and it would
  see more than it needs.
