# GitHub app

A small read-only app that tells the platform about issues, pull requests and reviews in a project's repo. Milestone badges and
**Who's doing what** on a team's page come from it. It isn't registered yet. The record:
[a small read-only GitHub app](adr/2026-12-28-read-only-github-app.md).

It isn't the app in [protected-code.md](protected-code.md). That one writes a commit status, and it's only on this repo. Never give this
one permission to write, and never share a secret between them.

## How it works

1. Something changes in a repo that has the app, and GitHub sends it to `POST /api/github/webhook`
2. The route checks GitHub's signature. Without a right one, nothing is read
3. `lib/github/events.ts` takes the few parts we use, and `lib/github/store.ts` keeps them if staff put that repo on a team
4. The next time someone opens a team page, `lib/team-badges/milestones.ts` works out which weeks are finished

| Table | Has |
| --- | --- |
| `github_repos` | GitHub's number for the repo, its name, and the installation |
| `github_milestones` | The week in the title, and how many issues GitHub says it has |
| `github_issues` | Issues and pull requests: title, labels, milestone, who's assigned, when it was closed |
| `github_reviews` | Who reviewed which pull request, and when |

People are GitHub's numbers for their accounts. The platform shows a name only for someone who's on the team. When the app leaves a repo,
everything about it is deleted at once. When staff take the repo off its team, that happens with the next event. Badges stay.

## What counts

- **A planned feature** is an issue with the label `type: feature` and a milestone that starts with `Week 5`. It's done when it's closed. Closed as not
  planned or as a duplicate, it doesn't count at all
- **The badge** comes when every planned feature of the week is done, also after class. A week with nothing planned has none
- **A week that's still ahead** waits until it's the next class
- **Moving a feature to a later week** isn't a miss, and nothing on the platform says that it moved
- **Teams that share a repo,** like the platform teams, have their own labels on the team's form. Without labels, every feature in the repo counts

## Try it on your computer

`pnpm db:seed` makes up a repo for the Night Owls. Nothing asks GitHub. To see it, sign in as Maya and open `/me/team`.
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
| Repository permissions | **Issues: Read-only** and **Pull requests: Read-only**. GitHub adds Metadata: Read-only by itself. Everything else: No access |
| Organization and account permissions | No access to any |
| Subscribe to events | **Issues**, **Milestone**, **Pull request** and **Pull request review** |
| Where can this GitHub App be installed? | **Any account**, because teams have organizations of their own |

Then:

1. Put the secret on the Worker: `pnpm wrangler secret put GITHUB_APP_WEBHOOK_SECRET --env production`. Until then the route answers 404
2. Leave **Private keys** empty. The platform doesn't use one
3. Install it on `CUNYTechPrep/ctp-platform` only, not on all repos. Teams can do the same with theirs once this is live
4. Put each team's repo on its form, and for the platform teams their labels too

One app has one webhook address. To try it on staging, register a second one with its own secret.

A team installs it before it plans its first week, because the app hears only what happens from then on. For older issues,
changing a label on each is enough. If something seems missing, the app's **Advanced** page on GitHub lists what it sent, with a button to
send it again.

## Ideas for the Partners and GitHub team

- The four role badges, once a team can say on the platform who has which role in a sprint
- A page where TAs, instructors and staff see who's doing what
- Loading the issues from before the app, which needs a private key and a decision record
- Moving the [TPM brief](tpm-brief.md) onto these tables
