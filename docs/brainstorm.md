# The Planning board

A board where a team plans its sprint, under the goal on **Planning**. In the code, the database and the audit log it's called `brainstorm`, its first name. They collect ideas, make cards of them, and say who does what in which week. An AI suggests, and the team decides.
The record: [Brainstorm is a board that the team shares](adr/2026-12-30-brainstorm-is-a-team-board.md). What fellows read: [the help page](../content/docs/planning.mdx).

## Turning it on

Both have to be on:

- **For a team:** its staff or instructors tick **It has the Planning board** in the team's form (`teams.brainstorms`). It's off at first. A team with an EPL partner, or one that plans somewhere else, can't have it
- **For everyone:** the flag `brainstorm` at `/platform/flags`. Turning it off closes every board, and what's on them stays. It's [locked](experiments.md#locked-flags), so it starts off, and only staff who manage locked flags turn it on

While one is off, Planning has the [list to pick from](#picking-the-work-on-the-plan) (`loadWork`), and the board's route answers 404.

## How it works

1. The page shows the board of a sprint that isn't over or finished, at `/me/sprint/planning?team=&sprint=`. The old addresses lead there
2. Every change is one step: add, edit, move, link, close, undo, accept or skip. `PUT /api/me/brainstorm` takes it while it holds the team's lock, and gives back the whole board
3. Every page asks `GET` each four seconds whether the board or an issue changed, while someone looks at it
4. `POST` asks the AI, with an idea or about the board. What it suggests goes on the board's list. An idea isn't saved
5. After 20 seconds without a change, the page of whoever changed something asks the AI to look at the board, once for each version

| Path | What |
| --- | --- |
| `lib/brainstorm/board.ts` | The rules of the board: the steps, what GitHub has by now, what the page shows. No server code |
| `lib/brainstorm/backlog.ts` | One Backlog for all of a team's boards. No server code |
| `lib/brainstorm/facts.ts` | The issues of the team and of the teams of its app |
| `lib/brainstorm/service.ts` | Who may open it, one step, the limit, and one question |
| `lib/brainstorm/ask.ts` | What the model gets, and the checks on what comes back |
| `lib/brainstorm/draft.ts` | The advice on a new card, and the address of GitHub's form |
| `lib/brainstorm/alike.ts` | How alike two titles are, by their words |
| `lib/brainstorm/pick.ts` | The part of the board that a sprint's plan shows and changes. No server code |
| `lib/brainstorm/outgoing.ts` | What Publish sends: the list, the rules for its words, and what a change does to an issue. No server code |
| `lib/brainstorm/publish.ts` | Makes the list, and sends it |
| `lib/github/write.ts` | The only file that reads the app's key and writes on GitHub |
| `app/me/sprint/planning` | The page |

## Rules

- **GitHub comes first.** `sprint_boards` has new cards and what's different from GitHub. An issue is read fresh each time. Once GitHub has a change, the board lets go of it (`settle`). A new card goes when the team has an open issue with its title. A step looks at GitHub's side once nobody else can change the board, because a card can become an issue meanwhile
- **Nobody writes over a teammate.** Each card has a number (`rev`) that changes with its words, also when they change on GitHub. An edit of an older one is refused, and the form keeps what was typed
- **A team has one Backlog,** for a later sprint or until something else is done ([why](adr/2026-12-30-one-backlog-for-a-team.md)). On GitHub that's their open issues without a week, or with one after this sprint. For a team without labels of its own, one without a week also needs one of the labels in `TYPES` ([`board.ts`](../lib/brainstorm/board.ts)). A card there has no week and no person, and counts for no points. Every sprint's board shows the same one
- **A new card in the Backlog is kept once,** with one sprint's board. The board that changes next takes it over (`withBacklog`). One that's tied to a new card with a week stays with it until GitHub has that card, or the sprint is over
- **Only a sprint that's open to plan has a board** ([why](adr/2026-12-31-teams-plan-one-sprint.md)). New cards on a later sprint's board, from when a team could plan further ahead, are in the Backlog of this one
- **Warnings come from the plan's own rule** ([`clashes.ts`](../lib/team-plan/clashes.ts)), so the board and the plan never disagree
- **Only the team now.** Someone who left can't open it, and their cards go to **Nobody yet**. Staff have no page with it
- **It ends.** A board goes 30 days after its sprint's last class (`KEEP_DAYS`), the next time any team writes on theirs. It goes with its team too
- **Someone in trouble gets a help note,** and only they do. It takes the keyboard, and the page has no line that says it worked. While a card's form is open, the note is at the top of the form too, and the keyboard stays in the form. Words we know never go to the model or on the board (`soundsLikeTrouble`, `BRAINSTORM_HELP_NOTE`). For the rest we ask the model about the words that someone just wrote, and nothing else (`askTrouble`), so a teammate's words never count for them:
  - With an idea or an answer to the AI, at the same time as the question. If it sounds like trouble, or that check fails, nothing of the answer is used
  - After someone wrote on a card (`checkWritten`), only about the lines that are new. The card is saved by then and stays, and the note says so (`CARD_HELP_NOTE`). It takes none of the team's answers, so it goes on when those run out. Without the AI, or after 100 of these in a day (`CHECKS_A_DAY`), only the words we know are caught
- **On the server:** `brainstorm_asks` has the team, the time, the tokens and whether it was a check of a card, for the limits and the costs. It doesn't have who asked, and neither does it have what a check found. Nothing that's typed is logged
- **Only a press of [Publish](#publish) writes on GitHub.** Without the app's key there's no such button, and each card opens GitHub's form, filled in
- **What people type is text to read,** for the model too, and so are issue titles. It has no tools, and it can name cards and issues only by the short names we gave it. An unknown one is dropped
- **Issues by others stay out of the question.** The model gets only issues that someone on a team of that repo opened. The team sees them all
- **No names go along,** and nothing about who a card is for. It gets how many people there are and how many points are planned, so it can suggest the Backlog. The model is asked not to write about people
- **40 new cards and 12 suggestions** at once (`MAX_DRAFTS`, `MAX_SUGGESTIONS`). What the team skipped doesn't come back
- **100 answers a day for a team** (`ASKS_A_DAY`). What someone asks also counts toward their own 150 tries with all AI help. A look that the AI starts by itself counts only for the team, and stops at the last 30 (`KEPT_FOR_ASKING`)
- **100 checks a day for a team** of what someone wrote on a card (`CHECKS_A_DAY`), apart from the answers and from anyone's own tries. They're in `brainstorm_asks` with `forHelp`, and their tokens count with the team's others
- **The other teams of the [same app](teams.md#connected-teams)** add their issue titles, when their repo is public or the same one. It stops when the sharing does. Teams that only help each other add nothing

## Publish

Puts the whole board on GitHub with one press. The record: [Publish a board to GitHub](adr/2026-12-30-publish-a-board-to-github.md). It's there where the [app](github-app.md#publish-writes-issues) has a key.

1. Once someone scrolls to **Publish**, the page asks GitHub how things are, and saves a list of every change (`board_publishes`). It looks again three seconds after the board changed. A look by itself changes nothing, on GitHub or on a board. When an issue is still on its way from one team to another, or part of the Backlog is kept with another open sprint, it takes a press of **Look again**
2. The list shows every word, who gets assigned, and what stays on the board with the reason
3. **Publish** sends that list, and it can't be pressed while the list is of an older board. So everyone who presses it has the whole list on the page. It makes one change a second. It waits first and then looks at the issue, right before it changes it. A new card leaves the board as soon as its issue is made (`becomesIssue`), and what someone changed on it meanwhile stays as a change to that issue. The browser only says which list it is. When the board changed meanwhile, or after 15 minutes, nothing is sent
4. Each change ends as done, not done with the reason, or not sure

**Who, at the press and again before each change** (`stillMay`): signed in, on the team now, the team plans here and has the board, the sprint isn't finished, and no team with that repo has an EPL partner.

**Which repo:** GitHub has to say each time that it's public, and that it's the same repo by number and name. What we keep about that isn't asked. In a repo that teams share, each team needs a label of its own. The team's form refuses one that another team there has.

**Which issues:** open ones with the team's label and no other team's, and never a pull request. The labels are read right before the change. When someone changed an issue after the list was made, it's skipped, and the row has both versions.

**What it may do**

- Make an issue, with its title, words, labels, milestone and who's assigned. One in the Backlog has no milestone and nobody
- Put an issue in the Backlog: take off its milestone and the teammates who are assigned. Others stay
- On an issue that's there: change the title, the size, the milestone and who on the team does it, add words at the end under "Added in the planning for Sprint 2", or close it as not planned
- Say that the team's own issue is blocked by another one
- Make a missing `Week 5` milestone, and labels from one list in code (`newLabel`). This repo's labels are in `.github/labels.json`, so it makes none here

It never finishes, reopens, deletes or moves an issue, and never comments. A team's label on an issue stays as it is.

**The words** are plain text (`problemIn`): no HTML, links, pictures, @, numbers of issues, or characters that nobody can see. A card that has one stays on the board.

**When an answer gets lost:** a new issue has a short code in its last line, which we saved before we asked for it. We look for that code and never send the issue again by ourselves. If it isn't there, the row says that we're not sure, and the next list looks once more.

**Limits:** 30 changes for a press, 120 a day for a team, one press at a time. A team gets 60 lists a day, and the page looks by itself for the first 40 of them (`KEPT_FOR_PRESSES`), so a press always has some left. One that comes out empty counts too when the page looked by itself. When GitHub asks for a break, it stops.

**A team has one list at a time** (`keepList`), the last one that someone looked at, whatever it's of. Each look empties the others, because [we promise that](privacy.md#what-people-type-to-claude). Teammates who look at the same board share one (`sameList`), so either of them can press it. Someone who still has an older one on their page is asked to look again. A page that looks by itself changes no board, also when a teammate changes the Backlog at that moment (`boardAsItIs`).

**Badges:** a feature that wasn't done in its week, and that Publish moves on or closes, still counts as not done for that week (`github_issues.leftWeeks`). Its label `carried over: sprint 1` shows it on the board. The label alone decides nothing.

## Picking the work on the plan

A team without the Planning board gets a list on the same page (`/me/sprint/planning`), with the same issues as the board. So each team has one way to pick work, and the same Publish under it. The record: [Pick the work on the plan](adr/2026-12-31-pick-the-work-on-the-plan.md).

- **It's one board.** What's picked is kept in `sprint_boards` like a change on the Planning board, and both pages show it
- **It has three things:** which week an issue is in, who does it, and its size (`pickStepSchema`). It can't make an issue or change its words, and `onlyPicks` leaves everything else out of what it sends
- **Who:** anyone on the team now, while the team plans here, the sprint is open to plan and the team has no EPL partner (`picksOnTeam`). The repo has to be public, with the app. Otherwise the page shows the milestones and the Backlog as before, to read
- **Turning it on:** the locked flag `pick_work`, apart from `brainstorm`. The app needs its key too
- **Sending it** is [Publish](#publish), with the same list, checks and limits. A list remembers where it was made (`board_publishes.way`), so a press from the plan goes by the plan's rules, before each change too
- **An issue that's left from an earlier sprint** gets no `carried over` label from here
- `PUT /api/me/team-work` takes one step. `POST` and `PUT /api/me/team-work/publish` make a list and send it

## Live coding

A team can give an issue to the instructor of its class. The record: [Live coding is a label](adr/2027-01-02-live-coding-is-a-label.md).

- **On the board and in the list** it's in the place of a teammate (`INSTRUCTOR` in `lib/team-plan/live.ts`), with the week of the class. On GitHub it's only the label `live coding`. Publish takes the team's people off it, and assigns nobody
- **Who has it:** a team with a class, in a public repo with the app (`canLive` in `lib/brainstorm/facts.ts`). So no team with an EPL partner
- **The instructor's list** is `/teaching/live-coding` (`loadLiveLists`): every section of the track that they teach now, and what each of their teams gave them
- **It's nobody's own work on the team.** It counts for no points, isn't in the burndown, in a week's milestone or its badge, in who does what, or in the TPM's brief
- **What isn't done stays** with the instructor and says so, for both. The team takes it back or gives it another class, with Publish. Only they do that
- **A feature of the team that's already late** and goes to the instructor still counts as left in its week (`leftWeeks`)

## A new issue for the Backlog

`/me/sprint/planning/new` has a form of our own for one issue: a title, when it's done, its size and kind, and what it waits for. It's for the same teams and behind the same flag as [picking the work](#picking-the-work-on-the-plan) (`canAddIssue`), also while no sprint is open to plan. Everywhere else, **New issue** opens GitHub's form.

- **It's on no board.** `makeIssue()` makes the list of [Publish](#publish) out of the form alone, and the press sends that list, with the same words, checks and limits. In `board_publishes` its `way` is `ISSUE`, and it has no sprint
- **It goes in the Backlog,** without a milestone and for nobody. The team's own label goes on it by itself
- **Words that say someone may need a person** aren't saved and don't go anywhere, and only whoever wrote them gets the help note, with a link to GitHub's own form for an app that's about such things. No AI reads the form
- **When GitHub's answer gets lost,** the page doesn't let them send it again, and the next list of the team looks for it
- `POST /api/me/team-issues` makes the list, and `PUT` sends it. The audit log has "Added an issue", without its words

## Every issue of a shared repo

`/me/sprint/planning/all-teams` has every open issue of a repo that two or more teams have now, for the people on those teams (`loadShared`). The record: [One backlog for teams in one repo](adr/2026-12-31-one-backlog-for-teams-in-one-repo.md).

- **Which repo** comes from the team that someone is on, and never from the browser. It has to be public, with the app, and no team with an EPL partner may have it, of any year. Anywhere else this page isn't there
- **It says which team has an issue, and who.** `sharedPage()` is the only place that decides what's in it, and `holdersIn()` (`lib/brainstorm/holders.ts`) whose name is: the GitHub username of someone on one of these teams now, from the account they signed in with. Anyone else is "someone else". Issues only have GitHub's numbers for people, and a removed account has no name here
- **What's free:** `whyNotFree()` (`lib/brainstorm/shared.ts`) decides it for the page, for the list, and once more by what GitHub says right before the change. Open, nobody assigned, no `status:` label, and no label of a team that has or had the repo. Someone on a team of the repo or on CTP staff opened it, a team added it here, or it has a week
- **Taking one** is a list of one for [Publish](#publish), with `way` `TAKE`. Only the one who looked at it can press it, because it says who gets assigned. It's behind `pick_work`
- **On GitHub** it adds the team's label, and then the person. It never replaces what's there, and never makes a label. When another team's label is there after ours, it stops and says so
- **Two teams at once:** `issue_takes` has a row while someone takes an issue. After 90 seconds it counts for nothing for an issue that no team had
- **Limits:** five a day for a team, counted for the list and again at the press, and each counts as two of its changes that day
- **One that another team of the same app has** can move too, behind the flag `take_from_team` as well. `takenFrom()` decides which: open, nobody assigned, no milestone, never in a week, a day old, and no label but that one team's. Like above, none is when a team in the repo has no label of its own. When that team planned something with it here, or a pull request closes it, the page says "Ask them first" and nothing more (`heldBy`)
- **How it moves** (`lib/brainstorm/take.ts`): our label goes on, their label comes off, then the person. In between it has both labels, and the platform doesn't change it for either team. When something isn't right before their last label is off, everything goes back as it was
- **The dialog says** which open issues of that team wait for it on GitHub. They still wait for it after it moved
- **One that stopped halfway** stays in `issue_takes`. The next list of either team finishes it, or takes our label off when it can't move anymore or this is switched off
- **The other team sees it:** "Taken by another team" is on its Planning page, and on the page that staff have of the team, until its next sprint starts. It says which team, and who has the issue now, by the same rule (`lib/brainstorm/taken.ts`). We don't keep who took it, except in the audit log
- **Its limits:** three a day out of one team's Backlog, whoever takes them. They count for the five, too, and each as three changes
- `POST /api/me/team-issues/take` makes the list, and `PUT /api/me/team-issues` sends it. The audit log has the team, the team that had it, the repo and the number, and the staff of both teams can read it

**Try it:** `pnpm github:practice` is a made-up GitHub with the repos of your local database. It prints the line for `.dev.vars`.

Staff see what the AI used at `/admin/tokens`: in all totals, and by team and week.

## For the data teams: better matches

`pnpm brainstorm:score` scores how well a method finds issues that are the same and issues that wait for another one, on made-up issues in `examples/brainstorm`. The method that's
there goes by shared words. It's a baseline, and it's yours to beat.

1. Read `examples/brainstorm/issues.json`. `same` and `waits` are the right answers, also between teams
2. Write a method like `byWords` in `lib/brainstorm/score.ts`: it gets the issues, and gives back pairs. Then add it to `METHODS` in `scripts/brainstorm/score.ts`
3. Run `pnpm brainstorm:score`. It prints how many of its pairs are right (precision), how many right ones it found (recall), and the ones it missed

Ideas:

- **Embeddings.** `lib/ai/embeddings.ts` turns text into numbers, and `cosineSimilarity` compares two. That finds "sign in" and "log in", which share few words
- **Two steps.** Embeddings pick the ten nearest, and a model says which of those are really the same
- **What waits for what** is harder than what's alike. Try the words of what's done in one issue against the title of the other
- **Better examples.** Add made-up issues that fool the best method. Never copy a real team's
