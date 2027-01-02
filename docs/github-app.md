# GitHub app

A small app that tells the platform about issues, pull requests, reviews, builds and security alerts in a project's repo.
Milestone badges, role badges and **Who's doing what** come from it. It can also write issues, and only when someone presses [Publish](#publish-writes-issues). It isn't registered yet. The records:
[a small read-only GitHub app](adr/2026-12-28-read-only-github-app.md), and [Publish a board to GitHub](adr/2026-12-30-publish-a-board-to-github.md).

It isn't the app in [protected-code.md](protected-code.md). That one writes a commit status, and it's only on this repo. This one may write
issues and nothing else. Never share a secret between them.

**It's only for our own repos:** `CUNYTechPrep/ctp-platform`, and the repo of a team that builds its own project. It never goes on the repo of an EPL partner's
project. If it gets there anyway, the platform keeps nothing of it (`onATeam` in `lib/github/store.ts`), also when a team without a partner has the same repo.
Partner teams still earn homework badges, and staff decide about their role badges.

## How it works

1. Something changes in a repo that has the app, and GitHub sends it to `POST /api/github/webhook`
2. The route checks GitHub's signature. Without a right one, nothing is read
3. `lib/github/events.ts` takes the few parts we use, and `lib/github/store.ts` keeps them if staff put that repo on a team without an EPL partner
4. The next time someone opens a team page, `lib/team-badges/milestones.ts` works out which weeks are finished

| Table | Has |
| --- | --- |
| `github_repos` | GitHub's number for the repo, its name, whether it's private, GitHub's time for that, and the installation. The newest event decides, private wins a tie, and an event without a time can only make it private |
| `github_milestones` | The week in the title, and how many issues GitHub says it has |
| `github_issues` | Issues and pull requests: title, labels, milestone, who opened it (as GitHub's number of the account, or "platform" when someone on a team added it here), who's assigned, when it was closed. For a pull request also when it was opened, whether it's a draft, which one it reverts, and which issues of the same repo it says it closes |
| `github_blocks` | That one issue waits for another ("Blocked by"), also across two repos that both have the app. Only their numbers |
| `github_reviews` | Who reviewed which pull request, when, and whether they approved it |
| `github_comments` | Who commented on another person's pull request, and when. Never what they said, and nothing for issues or bots |
| `github_builds` | Finished runs of workflows on the main branch: the workflow's name, passed or not, and when |
| `github_alerts` | That code scanning or Dependabot has an alert, and when it opened and closed. Never what or where it is |

People are GitHub's numbers for their accounts. The platform shows a name only for someone who's on the team. When the app leaves a repo,
everything about it is deleted at once, with the numbers of its features that closed sprints kept. That also happens when staff take the repo off its team or give the team a partner. Badges stay.

**A team with an EPL partner** has none of this. The app doesn't go on a partner's repo, and if it's on one anyway, the platform keeps nothing from it. That's so as
soon as one team with that repo has a partner. When a team gets its partner later, what was kept goes as soon as staff save it, closed sprints' numbers too.

## Publish writes issues

A team puts its [Planning board](brainstorm.md#publish) on GitHub with it, and the [work that it picks](brainstorm.md#picking-the-work-on-the-plan) for a sprint. So do [a new issue](brainstorm.md#a-new-issue-for-the-backlog) and one that a team [takes](brainstorm.md#every-issue-of-a-shared-repo). That page has the rules. For the app:

- **The key** is a secret of the Worker. `lib/github/write.ts` is the only file that reads it, and a test fails for another one. It never goes into a log, an error, the audit log or the database, and neither does what GitHub answers
- **Each press gets a token of its own,** for one repo by its number, with **Issues** and nothing else. The platform checks that it is, and gives it back at the end
- **Only public repos,** and GitHub is asked before each change
- **Production has the only key** of this app. Staging has its own app with its own key, on a test repo. On your computer there's never a key: `pnpm github:practice` stands in for GitHub
- **What GitHub answers is kept like an event,** so the board and the plan are right before the event comes

## What counts

- **A planned feature** is an issue with the label `type: feature` and a milestone that starts with `Week 5`. It's done when it's closed. Closed as not
  planned or as a duplicate, it doesn't count at all
- **A bug, a chore or docs** of the team (`type: bug`, `type: chore`, `type: docs`), and an issue that only has a week, are in the sprint and in the Backlog like a feature. The plan counts them in what each week has. No badge counts them
- **The badge** comes when every planned feature of the week is done, also after class. A week with nothing planned has none
- **A week that's still ahead** waits until it's the next class
- **Moving a feature to a later week** isn't a miss, and nothing on the platform says that it moved
- **Teams that share a repo,** like the platform teams, have their own labels on the team's form. Without labels, every feature in the repo counts

## How big a feature is

The labels `size: small`, `size: medium` and `size: large` are 1, 2 and 4 points (`lib/team-plan/sizes.ts`). The burndown counts points. One without a size counts as medium, and with two the larger one counts.

- They're on the team's sprint and on the staff's reading version of it, and nowhere else. No badge, level, recap or brief uses them
- **A finished sprint** keeps the size of each feature by its number (`team_sprints.featureSizes`). It goes when the team's repo does, like the counts next to it

## What waits for what

On GitHub, an issue has **Relationships → Mark as blocked by**. The timelines draw an arrow for it (`lib/team-plan/load-timeline.ts`): the one on `/me/team/others` for
[teams of one app](teams.md#connected-teams), and the one on `/me/teams/work` for a track's TAs, instructors and staff.

- **It's kept** when both repos have the app and a team. GitHub's docs don't say which repo gets the event for two repos, so the platform reads it from either side
- **An arrow is there** as long as both features are open. An issue that isn't a planned feature is in the sentences below the chart, and not in it
- **Two features in each other's way:** `clashOf()` in `lib/team-plan/clashes.ts` is the one rule. The feature that's waited for is open, and due on the same day, later, already late or without a week (in the Backlog). The chart, the sprint of
  both teams (`loadTeamWaits()`) and the line of each app on `/me/teams/work` go by it. It only warns, and nothing is stored
- **On the chart** a feature that waits starts on the day the other one is due. Without room for that, only its end is there
- **`nudgeOf()`** asks for one earlier feature while a sprint is planned and everything is due at its last class
- **Another team's private repo** stays private: a fellow reads that something there is in the way, and not what

## A pull request in a weekly entry

Next to their own entry, a fellow sees the pull requests they opened, reviewed or commented on that week, each one once, with whether it's a draft, open, merged or closed
(`lib/homework/entry-activity.ts`). **Use** puts its link in a part. Reviews in the repo of a team that's
[connected](teams.md#pull-requests-of-connected-teams) with theirs are in it too, for as long as the teams are connected. Comments there aren't. Only they see the list. Nobody counts or ranks what's in it, and a comment earns no badge.

When a fellow links a pull request, whoever may accept that part reads one line about it: whether it's their own, whether it's merged, and whether it says that it
closes an issue (`lib/github/pull-checks.ts`). For someone else's it says whether they reviewed it or commented on it, and for a private repo that the reader may not be able to open it. It's something to look at. It blocks nothing, and the buttons are the same either way.

- **Their review** comes from `github_reviews`. One that was dismissed, or is from before the app came, isn't there. So for someone else's the line says that we don't have
  a review of theirs, and never that they didn't review it
- **"We can't check this pull request"** is for a repo without the app, and for one from before the app came. It doesn't mean that something is wrong
- **Closes an issue** is read from words like "Closes #12" in the text of the pull request. We keep yes or no and the numbers of its own repo's issues, so the team's plan can show it at its feature, and not the text. One that's only linked by hand on
  GitHub isn't in the text, so the line says that the text doesn't name one

## Role badges

`lib/team-badges/role-checks.ts` has the rules, and `/me/sprint/roles/devops` and its neighbors show them. For the fellow who
the team picked, the platform counts whether the sprint had one good week ([record](adr/2026-12-30-one-good-week-for-a-role-badge.md)). A bad week never undoes a good one. Once the sprint is over, staff and instructors give the badge ([record](adr/2026-12-29-staff-give-role-badges.md)).

| Badge | A good week |
| --- | --- |
| TPM | That week's milestone is finished. Something has to be planned for it |
| DevOps | Main is green when the class of the team's own section starts. What happens between two classes doesn't count |
| Security | No open alerts when the week's class starts. A CodeQL run on main in the sprint is needed too, in either week |
| Platform | They reviewed every one of their team's pull requests that touch shared code and merged that week, before it merged. Nothing they approved that week was reverted before the sprint ended |

- **The pick has to be from before the sprint's last class.** An empty role can still be filled after it, and that isn't counted (`team_roles.pickedAt`)
- **Two chances for DevOps.** A class from before the pick doesn't count. When that leaves one, or a week of the sprint has none, the next sprint's first class counts too. Until it starts, the outcome says that one more class counts
- **A week** goes from the class before it to its own class, so one without a class makes the next one longer
- **A sprint** goes from the last class of the one before to its own last class. Without a class in its last week, the next one ends it
- **Every workflow counts by its newest run** on main. Runs of pull requests, and ones that were skipped or stopped, don't
- **Teams that share a repo:** a red build counts for the team whose label is on the pull request it came from. Security isn't counted for them yet
- **Shared code** is any file with an owner in [`CODEOWNERS`](../.github/CODEOWNERS): the shared part and the protected one. GitHub's events don't say which files
  changed, so the **Protected code** check puts the label `shared code` on the pull request, and the app hears about the label. Nobody sets it by hand
- **Platform is for teams that share a repo.** Any review counts, also one that asks for changes. Their own pull requests don't. In a week where none of the
  team's merged, one review of shared code is enough, also of another team's
- **Reverted** means that a pull request from GitHub's **Revert** button merged. The platform reads the number on its first line and keeps nothing else of the text
- **Once for each sprint.** `team_roles.earnedAt` is when someone gave the badge for it, and `declinedAt` when they said that this sprint doesn't, or took the badge away. Nothing is written down by itself
- **We can't see whether Dependabot is on.** That needs a permission to read a repo's settings. Its open alerts do count
- A workflow counts as code scanning when its name or file has `codeql` in it

## What helps with a role

`lib/team-badges/role-helpers.ts` reads the same builds, alerts and pull requests for the pages under `/me/sprint/roles`. Everyone on the team can open them, so they
never say who did something. How the badge is going stays with the one who has the role.

- **DevOps:** main now, each time a workflow went red until its next green run, and the latest builds
- **Security:** the last scan of main, and how many alerts are open since when. Never what one is about. Teams that share a repo don't get these numbers, because the
  repo isn't only theirs. They get the open pull requests with the label `shared code`
- **Platform:** open pull requests with that label and what each waits on, and the ones that merged in the sprint
- **TPM:** links to the team's plan and its standup notes, also without the app

## Try it on your computer

`pnpm db:seed` makes up repos for the Night Owls, the Day Larks and the two platform teams. Nothing asks GitHub. To see it, sign in as Maya and open `/me/sprint`.
`lib/github/webhook-db.test.ts` sends signed events to the route, and it's a good place to start when you add one.

## Register it

For Ryan, once. In the CUNYTechPrep organization: **Settings → Developer settings → GitHub Apps → New GitHub App**.

| Field | Value |
| --- | --- |
| GitHub App name | `CTP Platform`, or another name that's free. At most 34 characters |
| Homepage URL | The platform's address |
| Callback URL, Request user authorization, Device Flow, Setup URL | Empty, and off |
| Webhook: Active | On |
| Webhook URL | The platform's address with `/api/github/webhook` |
| Webhook secret | A new long random text. The same one goes into `GITHUB_APP_WEBHOOK_SECRET` |
| SSL verification | On |
| Repository permissions | **Issues**: **Read and write**. **Pull requests**, **Actions**, **Code scanning alerts** and **Dependabot alerts**: each **Read-only**. GitHub adds Metadata: Read-only by itself. Everything else: No access |
| Organization and account permissions | No access to any |
| Subscribe to events | **Issues**, **Issue dependencies**, **Milestone**, **Pull request**, **Pull request review**, **Issue comment**, **Label**, **Workflow run**, **Code scanning alert** and **Dependabot alert** |
| Why **Issue comment** | GitHub sends comments on pull requests as that event. It needs no other permission than **Issues** |
| Why **Issue dependencies** | It says that one issue waits for another. It needs no other permission than **Issues** |
| Where can this GitHub App be installed? | **Any account**, because teams have organizations of their own |

Then:

1. Put the secret on the Worker: `pnpm wrangler secret put GITHUB_APP_WEBHOOK_SECRET --env production`. Until then the route answers 404
2. Under **Private keys**, press **Generate a private key**. Put it and the app's ID on the production Worker as `GITHUB_APP_PRIVATE_KEY` and `GITHUB_APP_ID`, and delete the file. GitHub's file works as it is. Until then there's no **Publish**, and everything else works
3. Install it with **Only select repositories**, and pick `CUNYTechPrep/ctp-platform`. Never pick **All repositories**. A team with a project of its own does the same with its one repo once this is live. Never install it on a partner's repo
4. Put each team's repo on its form, and for the platform teams their labels too
5. With `pick_work` on for you, add one issue with **New issue** in a throwaway repo that only one team has, a team without labels. It has to be the platform's own form, where you see the issue before it goes out. GitHub's form opens while that's off, and then you're who opened it. Then look at what GitHub sent: on the app's **Advanced** page, open the newest `issues` event under **Recent Deliveries**. In its payload, `issue.performed_via_github_app.id` is the app's ID. The Backlog can't show you this, because GitHub's answer to the platform already said who opened the issue

One app has one webhook address. To try it on staging, register a second one with its own secret and key.

Before a team uses **Publish**, try it on staging with two public test repos. One thing to look at there is "Blocked by" between the two: GitHub's docs don't say whether a token for one repo may do that. If it can't,
the row says so, and people mark it on GitHub.

A team installs it before it plans its first week, because the app hears only what happens from then on. For older issues,
changing a label on each is enough. If something seems missing, the app's **Advanced** page on GitHub lists what it sent, with a button to
send it again.

## What could come next

Partner pages and this app are part of Core. No fellow team owns them.

- Security for teams that share a repo, once we know which folders are whose
- Whether Dependabot is on
- Loading the issues from before the app, which needs a decision record
- Moving the [TPM brief](tpm-brief.md) onto these tables
