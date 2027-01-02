# Teams

Fellows of one track who build a project together in one semester of a cohort. Staff change them on `/admin/cohorts/<cohort>/teams`, and
fellows see their own on their dashboard. Why it works like this: [the record](adr/2026-12-27-teams-own-router-keys.md).

| Part | Where |
| --- | --- |
| Reading and changing teams | `lib/teams/service.ts` |
| Which teams are connected | `lib/teams/shared-projects.ts`, and what the browser may send in `lib/teams/shared.ts` |
| What connected teams see of each other's pull requests | `lib/teams/linked-work.ts` |
| What the browser may send | `lib/teams/teams.ts` |
| Tables | `teams`, `shared_projects`, `team_members`, `team_partners`, `team_badges`, `router_keys.teamId`, `router_keys.environment` |

- **Who changes them:** the staff of the team's track, and its instructors while its semester is running, on `/teaching/teams`. Whoever can open the cohort reads them, without the keys
- **Who can be on one:** a fellow or an alum of the cohort who's in the team's track that semester and wasn't dropped. More than one team is fine, and more than five people only gets a note
- **The semester:** it's picked when the team is added, and doesn't change. When the semester is past, the same staff still see the team and its keys
- **A team without a project** (`teams.noProject`) is for fellows who do interview prep instead, usually one for each section. Its fellows have to do the [Interview Prep Tasks](homework.md#interview-prep-tasks). It earns homework badges and is on the board. It has no
  project page, milestones, roles or partners: `saveTeam()` clears them, and the database refuses a project on it. Without a name it gets the first free one of Unassigned, Unassigned 2.
  It has no standup notes either, and what was written before it lost its project stays (`onProjectTeam()`).
  **Moved up** has no team next to anyone, already in what the server sends. The record: [a team without a project](adr/2026-12-29-team-without-a-project.md)
- **A team from a [draft](homework.md#project-pitches-and-rankings)** remembers the pitch or the choice it was made for (`teams.pitchId`, `teams.choiceId`). Its fellows read that on their dashboard and on the team's page while they may read it (`fromForFellow()`), and the form starts with its title,
  repo, labels and partners until someone saved it once (`teams.formSaved`, `startOf()`). Nothing is copied before someone presses Save, because a project has a public page. The record: [a team points at what it was drafted for](adr/2026-12-31-a-team-points-at-what-it-was-drafted-for.md)
- **Staff can pick what a team is for** on its form too (`madeFor`): a pitch or a line that's on a list of the team's track now (`choicesForTeams()`, `canBeFor()`). One that left the list since stays until someone picks another. The audit log says which kind it is, and not which one. It has the team's name and project as they're saved, and those can be the title
- **What's missing:** in the running semester, the Teams pages list the teams with people that have no project or no repo, for whoever may change them. A team with a partner isn't listed for its repo
- **What's next:** a new team has one line on the dashboard (`nextStep()`): roles until it picked the first ones, and for the first two weeks a line for a team that plans somewhere else or has no project
- **Taking someone off** asks first, with their name and the team's
- **Links:** the project's own (`projectUrl`) and its repo (`repoUrl`), which has to be `https://github.com/owner/name`. Showing a private repo's address doesn't open it to anyone
- **Teammates** see each other the same way on their dashboards: a name, and a picture and a link only when the profile is open to them (`lib/profiles/people-to-show.ts`)
- **History:** leaving sets `leftAt`, and coming back is a new row
- **Dropped:** they stay in the list with a label for staff, and leave their teammates' dashboards. Undoing the drop brings them back

## Connected teams

Staff connect teams of one semester under **Connected teams** on the cohort's Teams page, and pick one of two kinds. The code and the tables call it a shared project
(`shared_projects.kind`). The records: [teams can share a project](adr/2026-12-29-teams-share-a-project.md), [connected teams review each other](adr/2026-12-29-linked-teams-review-each-other.md)
and [two kinds of connected teams](adr/2026-12-30-two-kinds-of-connected-teams.md).

| | Same app (`APP`) | Help each other (`HELP`) |
| --- | --- | --- |
| For | Teams that build one app, in one repo or in several | Teams with projects of their own that review each other's |
| How many | A team is in one at most, and the database checks it | Any number, also next to an app. We advise two or three at most |
| The other teams' projects, repos and [open pull requests](#pull-requests-of-connected-teams) | Yes | Yes |
| A timeline of the features, and what waits for what | Yes | No |
| Issue titles for a team with the [Planning board](brainstorm.md) and its AI | Yes | No |
| On `/me/team/others` | The teams under the app's name, and the timeline | **Teams you help** |

- **Read it with `sharedWith()`,** which gives the app and the teams that help each other apart. Something new says which of the two it's for, and has a test for each
- **A team that's connected both ways** has its pull requests on the page once, under the app
- **Who connects them:** the staff of the track. For teams of two tracks it takes someone who is staff of both. Instructors see it on the team's card. The teams can be of any section, and don't need to share a repo
- **A private repo's** features and titles stay with its team, unless the teams share the repo. Connecting them shares nothing else of a team, and nothing there says who does something. [Any team's sprint](#any-teams-sprint) is there without a connection
- **For TAs, instructors and staff,** `/me/teams/work` puts a section's teams under their app, with the other teams after them, and names the teams that each one helps. It says what's blocked between the teams of an app. The timeline of the section opens there
- **EPL partners:** all the teams have the same partners, or none has one. That's checked when teams are connected and when a team's partners change. If it stops being true some other way, nothing is shared, and the staff's page says so
- **Stopping** works at once and deletes nothing. The name stays in the list without teams
- The audit log has `team.shared_created` and `team.shared_changed`

### Pull requests of connected teams

`loadLinkedTeams()` loads all connected teams of a page at once, from what the [GitHub app](github-app.md) told us.

- **What's there:** each open pull request's title, a link, whether it's a draft and whether it has a review. Never who opened or reviewed it
- **The order:** the ones without a review, then the ones with one, then drafts, with the oldest first. Ten at most, and a link to all on GitHub
- **A private repo** stays with its team, unless the teams share it. The page says that it's private, and leaves the link out too. We only know that a repo is private when it has the app. Without it the link shows, and GitHub opens it only for people who may see it
- **Without the app** there's only the link to the repo. That's also so for teams with an EPL partner, because we keep nothing about a partner's repo
- **In a repo that teams share,** a pull request is the team's whose label it has. Without labels on the team, all of them are there
- **A review there counts like one in the own team** in the weekly entry: it's in the fellow's own list next to it, with **Use** (`linkedRepos()`, [github-app.md](github-app.md#a-pull-request-in-a-weekly-entry)).
  It's not in role badges, team badges, the board or the number of reviews on a team's page
- **After the sharing stops,** the pull requests and those reviews leave both lists at once, also for earlier weeks. A link that's in an entry already stays, with the line that they reviewed it

## Team badges

Web dev teams earn badges together: a team has [pages of its own](#the-pages-of-a-team) from `/me/team`, and `/me/teams` has a recap of each sprint with every team's, also for the projector.
What fellows read: [Your team](../content/docs/your-team.mdx). The record: [team badges](adr/2026-12-28-team-badges.md) and [a recap instead of a ranking](adr/2026-12-30-sprint-recap-instead-of-a-ranking.md).

| Part | Where |
| --- | --- |
| Which badges a track has, and its sprints | `lib/team-badges/sets.ts` |
| Who may open which page | `lib/team-badges/access.ts` |
| Who is done with a week, and nothing more | `lib/team-badges/homework.ts` |
| What a team planned, and who does what | `lib/team-badges/milestones.ts` |
| Giving badges, the board, who moved up | `lib/team-badges/service.ts`, `lib/team-badges/board.ts` |
| Who has which role each sprint | `lib/team-badges/roles.ts`, `/me/sprint/planning/roles` |
| What helps with a role | `lib/team-badges/role-helpers.ts`, `/me/sprint/roles/<role>` |
| Who met it, and giving the badge | `lib/team-badges/role-badges.ts`, `role-decision.ts`, `/fellows?role=any` |
| What a role badge takes | `lib/team-badges/role-checks.ts`, `/me/sprint/roles/tpm` ([github-app.md](github-app.md#role-badges)) |
| Who does what and the notes about each team, for a track's teachers and staff | `lib/team-badges/work.ts`, `lib/team-notes/week.ts`, `/me/teams/work` |
| A team's sprint: planning, how it's going, finishing | `lib/team-plan/sprint.ts`, `lib/team-plan/sprints.ts`, `/me/sprint`, `/me/sprint/planning`, `/me/teams/work/<team>` |
| The notes of the standup in class | `lib/standup/service.ts`, `/me/sprint/standup` |
| Tables | `team_badges`, `team_roles`, `standup_notes`, `team_sprints` |

- **A track without a set has no team badges and none of these pages.** Another track can have badges, pictures and sprints of its own: add its
  set, and a function that says when a team earns each one
- **A badge is written down the first time someone looks** after the team earned it, and then it stays. Nothing runs on a schedule
- **Homework:** everyone who was on the team until that week was due has everything turned in or is excused. Late counts. It takes at least two people with homework that week
- **Milestone:** everything the team planned for the week is done, for a repo that has the [GitHub app](github-app.md). A week with nothing planned has none
- **Who's doing what is for the people on the team, and for the TAs, instructors and staff of the team's track.** It has the titles of issues, and those can come
  from a private repo. The board has only the badge, and other teams see [a part of the sprint](#any-teams-sprint)
- **Teammates see done or not yet, for this week only.** `doneWeeks()` returns nothing else, so a page can't show more by mistake
- **The board is a recap and ranks nobody.** Teams go from A to Z, with the badges of one sprint and the homework streak as it was at its end. Nothing says that a team has none, and the projector leaves
  its name out. The projector has a total for the class (`together()`): teams with every badge they could get in the sprint so far, out of the ones that could get any (`couldHave()`). A kind that no team finished isn't on it.
  An [app](#connected-teams) has a line of its own on both pages (`appsTogether()`): how many of its teams finished every milestone they could, and never which. It takes five teams that could.
  With three or four the line waits until all of them did, because each team's badges are next to it, and "2 of 3" would say which one didn't
- **Roles:** anyone on the team picks who has each role, and who sits out, on the Roles page of a sprint's plan. One person for each role, one role for each person, and nobody the same one twice, sitting out included. Someone has two when there are fewer people than roles, and the same one again when the team can't fill every role without that (`turnsOf()` in `lib/team-badges/role-turns.ts`, [why](adr/2026-12-31-every-role-before-a-sprint.md)). The server says no to anything else. Once a sprint's last
  class starts, an empty role can still be filled, and a pick can't be changed. Once the sprint is finished, nothing changes. Whoever was picked before that can earn its badge ([github-app.md](github-app.md#role-badges))
- **Standup notes** (`lib/standup/`): one for each person and class, in three short boxes. The TPM of the sprint writes them. Someone else on the team can once they say
  that the TPM isn't there, and the page has the name of who wrote. A fellow can write their own version, and then both stay. The team reads them, and so do the TAs,
  instructors and staff of the track (`/me/teams/work`). A fellow has theirs on the advancement page, and so has whoever decides about their level. No score is made from
  them, and a missing one is only "Not filled in". It doesn't use attendance, so nothing there says why someone was away
- **The issues of a sprint** (`issuesOf()` in `lib/team-plan/issues.ts`) are one list, with what needs someone on top. An open pull request that closes none of them is under it, with who opened it when that's someone on the team. The team sees that, and so do the TAs, instructors and staff of the track
- **The pages of Planning** (`/me/sprint/planning`, `/roles`, `/start`, all in `planning-steps.tsx`) have one box of the plan each, and saving one keeps the other two. The first has the goal, the work and the whole Backlog: on [the board](brainstorm.md) for a team with the switch, in [a list](brainstorm.md#picking-the-work-on-the-plan) for the others, and to read where nobody can plan. Nothing in the Backlog is folded, and what can't be picked is under it. A partner's team only has the goal there. What a team has before the start is `readyToStart()` in `lib/team-plan/ready.ts`
- **Sprints** (`lib/team-plan/sprints.ts`): the page has one sprint, in one of three stages (`stageOf()`): plan, in progress and finished. The TPM writes the plan and the retro, starts it and finishes it, or someone on the team who says that the TPM isn't there. The plan is
  open from an hour before the class where the sprint starts, which is the last one before its weeks, until its own last class (`plans` in `sprintsNow()`). A team plans one sprint at a time, and everything else waits in the Backlog ([why](adr/2026-12-31-teams-plan-one-sprint.md)). It starts once every role has someone: when the team says so, at its first class, or after it with the last pick (`startedByItself()`). An hour before its last class the page opens the retro all the same. The last sprint has no retro here (`hasRetro()`): it's in the homework of its last week, so the page says so, nothing says that it's empty, and the server takes none. The retro and finishing open an hour before the sprint's last class, and stay open. The features stay on GitHub, and finishing changes nothing there: what's still open from a week that's over is in the Backlog, with the sprint it's left from (`sprintWork()`). Finishing keeps how
  many were done and the numbers of the ones that were left, never their titles, and locks what's written, with its roles and the standup notes on its page (`sprintOfNotes`: Weeks 1 and 2 go with Sprint 1, and a class after the last sprint with that one). The staff of the track can open it again
  (`POST /api/admin/teams/reopen-sprint`). **Nothing else may go by whether a sprint is started or finished:** homework, levels, role badges and team badges go by the classes.
  The readers are the same as for the standup notes. The records: [closing a sprint](adr/2026-12-29-teams-close-their-sprints.md) and [three stages](adr/2026-12-29-a-sprint-has-three-stages.md)
- **The burndown** (`burndownOf()`) is worked out each time from when features came in and were done. It names nobody and counts toward nothing
- **Whether a team plans here** is a setting of the team (`teams.plansHere`), which its staff change in **Edit**. While it's off, the team has no sprints, roles, standup notes, timeline or North Star:
  pages aren't there, the server refuses changes, and roles nobody gave a badge for aren't looked at. Anything new that's part of planning asks `plansOnTeam()` in `lib/team-badges/access.ts`, and never whether there's a partner.
  With its first partner a team gets it off, unless whoever saves says otherwise: the form shows that, and `saveTeam()` does it too. Staff can turn it on when the partner wants it, and turning it off deletes nothing ([record](adr/2026-12-29-some-teams-plan-somewhere-else.md))
- **The North Star** (`teams.northStar`) is one line, only on the sprint page under what the team builds. Anyone on the team can change it, and it never stands in the way of a sprint
- **A partner's team has no repo with the app,** so when one plans here, it has the goal, roles, standup notes and retro. Its page leaves out the milestones, the Backlog and the chart, and doesn't say that something is missing. Its roles aren't counted for a badge, and staff can still give one
- **Moved up** needs all three: the level went up after the sprint's last class (`badges.levelAt`), its switch is on, and members can open the profile. Nobody who was dropped from the cohort is on it. The page never says that someone is missing


### The pages of a team

A team has two entries in the menu ([why](adr/2027-01-02-sprint-has-its-own-entry.md)). **Sprint** is there while a team of theirs plans here, and its first pages only have those teams (`openSprint()`). For someone on another team, and for an instructor, it opens [every team](#any-teams-sprint). **Your team** is there for everyone on a team (`openTeam()`, both in `app/me/team/open-team.ts`). Each page opens one team, with `?team=` for someone on several.

| Page | What's on it |
| --- | --- |
| `/me/sprint` | One sprint: what they build, the roles and its issues |
| `/me/sprint/planning` | The goal, the work and the Backlog, for a repo with the [GitHub app](github-app.md). In the class where a sprint ends, it opens the next one, when the address doesn't have one |
| `/me/sprint/planning/roles`, `/start` | The rest of planning |
| `/me/sprint/planning/new` | The form for [a new issue](brainstorm.md#a-new-issue-for-the-backlog) |
| `/me/sprint/planning/all-teams` | Shared issues, only for a team that shares its repo: [every issue of a repo that teams share](brainstorm.md#every-issue-of-a-shared-repo) |
| `/me/sprint/standup` | The notes of each class |
| `/me/sprint/teams` | [Any team's sprint](#any-teams-sprint), to look at |
| `/me/sprint/finish` | What's done in the sprint and what isn't, the retro if it has one, and the button that finishes it. The way there is on `/me/sprint`, from an hour before the last class |
| `/me/sprint/roles/<role>` | What helps with a role |
| `/me/team` | What they build, who's on it, who does what, and the team's badges. A team without sprints here has its milestone on it too |
| `/me/team/others` | The [teams it's connected with](#connected-teams), and the timeline of their app |

**Which sprint is above the pages** ([why](adr/2027-01-02-one-row-for-sprint.md)), and every page is in the one row under it. `lib/team-plan/pages.ts` has their names and order, and `sprintTabs()` the links, which all keep the sprint. `opens` of a sprint says which one is on and which one the team can plan now: a page where the picked sprint has nothing to do leads to that one. Shared issues aren't by sprint, so it says so in place of the sprints, and keeps the one that was picked. Someone without a team that plans here only has any team's sprint, and no row.

All of them were under `/me/team` before. `app/me/team/[...old]` and `app/me/team/page.tsx` lead from the old addresses to the new ones, with the team, the sprint and the week.

### Any team's sprint

`/me/sprint/teams` has the sprint of one team at a time, and nothing on it changes anything ([why](adr/2027-01-02-every-team-sees-every-sprint.md)). `loadAnySprint()` in `lib/team-plan/sprints.ts` loads it.

- **Who has it** (`sprintPlaces()`): whoever is on a team now, for the teams of that semester and track, and a TA or an instructor for the track they teach. They have the same under **Teams**. So do staff, and they only have this page when they teach or are on a team
- **Whoever may read the whole plan there anyway** (`mayOpenWork()`) gets what `/me/teams/work/<team>` has, without its buttons and the notes, and with a link there. While a team plans they get its list of issues too
- **Everyone else gets a `SprintBoard`:** the goal, the roles, and the issues with who has them, when they're due and whether they're done. `toBoard()` names each part, so something new about a sprint isn't on it by itself. A test holds the list
- **Not there:** a team with an EPL partner, and the issues of a repo that isn't known to be public. Their own team looks the way others see it

An instructor has what teams gave them to [code live](brainstorm.md#live-coding) on `/teaching/live-coding`.

## The staff's weekly notes

`/me/teams/work` has every team of a section, with who does what and a folded part to write a few words about each one after class. `/me/teams/work/<team>` has all of them. The two parts keep their own checks. It works on every track, and for teams that plan somewhere else.

- **What's in one:** a worry number from 1 to 5 and why, both needed, and what to follow up next week if there's something. The words for each number are in `lib/team-notes/notes.ts`. No number is picked beforehand
- **Who writes and reads:** the TAs and instructors of the track, and staff who look after its fellows, while the semester is on. Never someone who is or was on that team. `lib/team-notes/service.ts` is the one place that reads the table
- **Several people** can write about the same week. Everyone changes only their own, and two different numbers both show. Nothing is averaged
- **To follow up** comes back on top of the team's next notes until anyone presses **Done**
- **Next to it:** the milestone, roles and standup notes the platform has, and who was away once the class is confirmed. A TA of another section doesn't see who was away. What a team doesn't have is left out
- **On the page about a fellow's level,** "Their team lately" has the notes since they last moved up. The number is about the team, so nothing counts or filters by it. [The fellows' help](../content/docs/advancement.mdx#who-sees-what) says that these notes exist and who reads them
- **How long:** 90 days after the cohort's last day. The next saved note deletes them, because the platform has no job that runs by itself
- **Not saved yet?** The browser keeps it for a week. Signing out asks, and then clears it. An older one never shows, and the next form that opens deletes it

Who sees what is in [privacy.md](privacy.md#who-sees-a-fellows-work).

## The public page of a project

`/projects/<team id>`. Anyone with the address can open it, signed in or not. The record: [a public page for each project](adr/2026-12-28-public-project-page.md).

- **What's on it:** the team's name, the project, its link and its repo's address, and the people on the team now who have a public profile. `publicProject()` picks those fields
- **It's the same for whoever looks**, staff too, so nobody takes a name for public that isn't
- **It never says or hints that someone isn't shown.** Without anyone to show, the list is gone
- **No list of projects.** The team's dashboard and the staff's page of teams have the link. A team without anything about its project has no page (404)
- It stays when the semester is over. Taking the project, its link and its repo out of the team takes the page down

## EPL partners who see a team

The staff of the team's track pick them in **Edit**, from the partners of its cohort (`partner_cohorts`). A partner can have more than one team, and sees
them on their dashboard.

- **What they see:** the team's name, its semester, its project with its links, and the names of who's on it now, with the picture and a link to the profile only when `visibleProfilesWhere()` lets them open it. `teamsOfPartner()` picks those fields, and nothing else leaves the server
- **What they don't:** homework, AI use, emails, private profiles, keys, or who was on it before. Someone with a private profile is only a name
- **What stays the same:** who owns a backend, who owns a key, and the total on `/partner`
- **When it holds:** every request checks the role, the open account, the place in the cohort, and that the cohort isn't over
- **When it ends:** with the place in the cohort, which ends with the role or the account. The database deletes the link then, so it doesn't come back with the place
- **A repo that teams share:** nothing from GitHub is kept about it once one of its teams has a partner ([github-app.md](github-app.md)). The form says so before staff save
- Fellows see the partner's name with their team, and what the partner sees
- The audit log has `team.partner_added` and `team.partner_removed`

## A team's key

A key has one owner: a person (`router_keys.userId`) or a team (`router_keys.teamId`), and the database refuses both or neither. A team's key is
for one of its project's sites, `STAGING` or `PRODUCTION` (`router_keys.environment`). `lib/ai/key-owner.ts` has the names of both kinds of owner.

- **Giving one:** staff pick the team in **Who owns key** or **Create key** on `/admin/tokens/keys`, and what the team uses it for. It takes someone who's staff of
  the team's track, and who may handle the key if it has an owner already
- **Making one:** every fellow on the team can, on `/me/ai`, and can turn one off. An alum who's still on it asks staff ([ai.md](ai.md#keys-that-people-make-themselves)). They see it once
- **More than one** for the same site is fine, so a team can swap an old key for a new one. They all share one set of limits
- **A team without a project** gets no new key. `linkKey()` and `createRouterKey()` refuse it, so every route does. The keys it has from CTP stay, and can go to its other site
- Only a key for the models. One for coding is for one person
- **What it used counts for the team** in every table and warning, also what it used before it was the team's. The router keeps use by key, so we can't split it. The audit log keeps who had it
- **It stays on** when its cohort is finished, and when someone on the team is dropped or their account is removed. Its own last day still ends it
- **Who changes it:** the staff of the team's track, also after the semester. A team can only add one and turn one off. The audit log has `router_key.given`, `router_key.taken_off` and `router_key.environment_set`, about the team
- **What the team sees**, for as long as they're on it: `/me/ai` has which site it's for, the last day and whether it's stopped. AI help, on the same page, has what it used of each limit this month. Keys that are off are only in its list of keys.
  `teamsOf()` never returns the key, its id, its name in the router or a teammate's own keys
- **On a partner's account:** the partner sees the team's name, and only when the team is of one of their cohorts. Staff can't put another team's key on it. What the team uses is
  in the total that the partner sees, and not on its own. The team's card says that a partner owns the backend, for the team and for staff

Weekly roles and matching people into teams aren't here. The public page has no pictures of the project and no badges yet.
