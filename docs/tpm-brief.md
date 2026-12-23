# The TPM brief

Twice a week, each platform team gets a short Slack message about its plan:
what's done, what's late, what's next, what moved, how much is left, and what its
open pull requests are waiting on. It ends with one question for standup. The TPM still runs the standup, and the team still
owns the plan.

It reads the team's planned features on GitHub, where the milestone is the week
each one is due ([github-workflow.md](github-workflow.md#planned-features)).

## Try it

Nothing to set up, with made-up issues:

```bash
node scripts/tpm-brief.mjs --sample --today 2027-03-09
```

On GitHub: **Actions → TPM brief → Run workflow**, with "Post to Slack" left
off. The briefs show up in the run, and nothing is posted.

## What goes in it

| Line | What it counts |
| --- | --- |
| Done | Planned features that are closed. "New" ones closed since the last brief |
| Late | Open, and the class they were due by has passed |
| Next | Open, and due this week or next week |
| Moved | Open, and due in a different week than at the last brief |
| Needs a due week | Open, with no "Week N" milestone |
| Burndown | Features left, next to classes left |
| Open pull requests | What each one waits on: open CodeRabbit comments and how many are major or critical, open review comments and new comments from people, a first review, another look after new commits, failing checks |
| Ask at standup | One question about whatever matters most |

A planned feature is an issue labeled `type: feature` with one of the team's
module labels. Issues closed as not planned or as a duplicate don't count. Teams
and their labels are in `scripts/tpm-brief/teams.mjs`.

A pull request is the team's when it carries one of their module labels, or when it
closes an issue that does, or a task under a feature that does. GitHub only links
`Closes #n` on pull requests into `main`, so put the label on stacked ones.
"Open" means nobody has pressed Resolve yet.

It goes out on Tuesday and Friday mornings, from each section's Week 2 class to
its last one, with spring break off. For each team, one of those is class day and
the other is the midweek check. Class dates are in
`scripts/tpm-brief/calendar.mjs`. If a class moves, change it there and run the
**Milestones** workflow again.

## Turn it on (Ryan)

In the repo's **Settings → Secrets and variables → Actions**. Paste the secrets
there and nowhere else.

| Name | Kind | What it is |
| --- | --- | --- |
| `TPM_BRIEF_SLACK_WEBHOOK` | Secret | A Slack incoming webhook for the TPM channel |
| `TPM_BRIEF` | Variable | `on`. The schedule does nothing without it, and stops when you take it away |
| `CLASSROOM_ROUTER_KEY` | Secret, optional | A router key just for the brief, with a cap of $1 a month |
| `CLASSROOM_ROUTER_URL` | Variable, optional | The router's address up to `/v1` |
| `CLASSROOM_ROUTER_MODEL` | Variable, optional | `haiku` |
| `TPM_BRIEF_THREADS` | Variable, optional | Each team's thread in the channel, see below |

Then:

1. Run the **Milestones** workflow, first with "Only list what would change".
2. Run **TPM brief** by hand with "Post to Slack" off, and read it.
3. Set `TPM_BRIEF` to `on`.

Without `TPM_BRIEF_THREADS`, each team's brief is its own message in the channel.
To put them in the teams' threads, start the threads and set it to:

```json
{ "admin": "1801234567.123456", "showcase": "…", "partners": "…", "events": "…", "matching": "…" }
```

The number comes from **Copy link** on the thread's first message: take the
digits after `p`, and put a dot before the last six.

## What Haiku does

Code does the counting. Haiku only writes one sentence and the question, through
the classroom router. It gets counts, titles, numbers, weeks, and the headline of
each open CodeRabbit comment. It doesn't get names, logins, or anything a person
wrote in an issue or a comment.

Code checks the answer before it's posted: length, no links or mentions, no
number that isn't in the facts, and a question that is one. When the router isn't
set up, doesn't answer, or fails a check, the brief goes out in plain words.

## What it can't see

- Whether a closed feature works. TAs check that in the running app.
- Work nobody wrote down, or issues nobody updated.
- How big a feature is. Each one counts as one.
- Issues in other orgs. Enterprise Labs teams are organized by their partners,
  and solo and group projects have their own orgs, so none of them get a brief.

It counts people's comments and never says who wrote them, or who opened, closed
or worked on something, and it has no part in
the ladder or in anyone's evaluation.

## When something goes wrong

- **No brief:** look at the run under **Actions → TPM brief**. GitHub can start a
  scheduled run late, and turns schedules off after 60 days with no activity in
  a public repo.
- **One team is missing:** the run says which one Slack turned down. Slack isn't
  tried twice, and re-running the run only prints, so nobody gets a brief
  twice. Paste that team's brief from the run into Slack yourself.
- **A feature is missing:** it needs `type: feature` and a module label. The run
  lists features with no module label.

## Taking it over

The Partners and GitHub team can own this once it stores GitHub activity (Weeks
10 and 11 in the draft plan). Good first pieces:

- Read features from the platform's own tables instead of GitHub's API.
- Show the brief on the team's page, next to the board.
- Use `scripts/tpm-brief/facts.mjs` as the start of the standup recap and the
  TPM handoff notes. It's plain functions with tests, so it can move into `lib/`.
- Draw the burndown over time. That needs a saved count per brief.
