# The TPM brief

Twice a week, each platform team gets a short Slack message about its plan:
what's done, what's late, what's next, what moved, how much is left, and what its
open pull requests are waiting on. It ends with one question for standup. The TPM still runs the standup, and the team still
owns the plan.

It reads the team's planned features on GitHub, where the milestone is the week
each one is due ([github-workflow.md](github-workflow.md#planned-features)).

It ends with a link to the team's plan on the platform (`/me/sprint`), once `PLATFORM_URL` is set. That page has the whole plan by
milestone and by week, the burndown and the standup notes. Both go by the same rules, in `lib/team-plan/rules.ts`. The page reads only what GitHub's
events told the platform ([github-app.md](github-app.md)), so it doesn't have what moved to another week, how many comments are open, requested
changes, new commits since a review, or failing checks. Notes of a standup never go to Slack.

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
| Done | Planned features that are closed. "New" ones closed since the last scheduled brief |
| Late | Open, and the class they were due by has passed |
| Next | Open, and due this week or next week |
| Moved | Open, and due in a different week than at the last scheduled brief, or in the Backlog now |
| In the Backlog | How many are open with no "Week N" milestone. They're for later, and nobody gets asked when they're due |
| Burndown | Features left, next to classes left |
| Open pull requests | What each one waits on: open CodeRabbit comments and how many are major or critical, open review comments and new comments from people, requested changes, a first review, another look after new commits, failing checks |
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

**First, the environment.** In **Settings → Environments**, make `tpm-brief` and
set its deployment branches to `main` only. Do this before you add a secret. At
repo level, anyone who can push a branch could change the workflow there and read
the webhook ([deploys.md](deploys.md#github-environments)). GitHub makes the
environment by itself if the workflow runs first, but with no rule on it.

Then add these secrets **in that environment**, and nowhere else:

| Secret | What it is |
| --- | --- |
| `TPM_BRIEF_SLACK_WEBHOOK` | A Slack incoming webhook for the TPM channel |
| `CLASSROOM_ROUTER_KEY` | Optional. A router key just for the brief, with a small monthly cap |

And these in **Settings → Secrets and variables → Actions → Variables**:

| Variable | Kind | What it is |
| --- | --- | --- |
| `TPM_BRIEF` | Needed | `on`. The schedule does nothing without it, and stops when you take it away |
| `CLASSROOM_ROUTER_URL` | Optional | The router's address up to `/v1` |
| `CLASSROOM_ROUTER_MODEL` | Optional | `haiku` |
| `PLATFORM_URL` | Optional | The platform's address, like `https://platform.example.com`. Then the message links to the plan |
| `TPM_BRIEF_THREADS` | Optional | Each team's thread in the channel, see below |

Then:

1. Run the **Milestones** workflow, first with "Only list what would change".
2. Run **TPM brief** by hand with "Post to Slack" off, and read it.
3. Set `TPM_BRIEF` to `on`.

Without `TPM_BRIEF_THREADS`, each team's brief is its own message in the channel.
To put them in the teams' threads, start the threads and set it to:

```json
{ "admin": "1801234567.123456", "showcase": "…", "events": "…", "matching": "…" }
```

The number comes from **Copy link** on the thread's first message: take the
digits after `p`, and put a dot before the last six.

## What Haiku does

Code does the counting. Haiku only writes one sentence and the question, through
the classroom router. It gets counts, titles, numbers, weeks, and the headline of
each open CodeRabbit comment. It doesn't get names, logins, or anything a person
wrote in an issue or a comment.

Code checks the answer before it's posted: length, no links or mentions, no count
or issue number that isn't in the facts, no capitalized word mid sentence that
isn't either (it may be a name), and a question that is one. When the router
isn't set up, doesn't answer, or fails a check, the brief goes out in plain words.

Code can't check whether a sentence is fair, and a name that opens a sentence gets
through. The counts and lists under it never come from Haiku, so go by those.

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
- **One team is missing:** the run says "not posted" when Slack turned it down, so
  paste that team's brief from the run into Slack yourself. "May have posted"
  means Slack never answered, so look in the channel before you paste. Re-running
  the run only prints. A new run with "Post to Slack" ticked posts to every team.
- **A whole brief is missing:** run it by hand with "Post to Slack" ticked if it's
  still that day. After that, run it with posting off and that day as `today`. The
  next brief won't repeat what was new or moved in the one you missed. "New" and
  "Moved" are that day's, and the rest is how the board looks now.
- **Milestones stops on a week:** two milestones are named for it. Move the issues
  to one, delete the other, and run it again.
- **A feature is missing:** it needs `type: feature` and a module label. The run
  lists features with no module label.

## What could come next

The brief is part of Core. No fellow team owns it. Good next pieces:

- Read features from the platform's own tables instead of GitHub's API.
- Use `scripts/tpm-brief/facts.mjs` as the start of the standup recap and the
  TPM handoff notes. It's plain functions with tests, so it can move into `lib/`.
- Keep when a feature moves to another week, so the page can say it too.
