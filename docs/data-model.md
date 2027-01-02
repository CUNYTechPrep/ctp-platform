# Data model

The shared schema for the platform: people and their roles, profiles, cohorts,
organizations, invitations, an audit log, product events, experiments and homework.
Fake people for development and the masked `analytics` views are in
[data-teams.md](data-teams.md).

Source of truth: `prisma/schema.prisma`. The initial migration is
`prisma/migrations/20261219183519_init`.

## Overview

The main tables. [Tables](#tables) lists them all.

```mermaid
erDiagram
  users ||--o{ sessions : "signs in with"
  users ||--o| authenticators : "makes codes with"
  authenticators ||--o{ backup_codes : "has"
  users ||--o{ accounts : "linked sign-ins"
  users ||--o| profiles : "has"
  users ||--o{ cohort_memberships : "joins"
  users ||--o{ organization_memberships : "works at"
  users ||--o{ invitations : "sends (invitedBy)"
  users ||--o{ invitations : "accepts (acceptedBy)"
  users ||--o{ audit_logs : "acts in"
  users ||--o{ badges : "has now"
  users |o--o{ router_keys : "owns"
  users |o--o| model_grants : "may use"
  cohorts ||--o{ semesters : "has two"
  cohorts ||--o{ cohort_memberships : "has"
  cohort_memberships ||--o{ semester_tracks : "has a track in"
  semesters ||--o{ semester_tracks : "has"
  cohorts ||--o{ partner_cohorts : "works with"
  users ||--o{ partner_cohorts : "works with"
  cohorts ||--o{ invitations : "offers seat in"
  organizations ||--o{ organization_memberships : "has"
  organizations ||--o{ invitations : "offers seat at"

  semesters ||--o{ teams : "has"
  teams ||--o{ team_members : "has"
  users ||--o{ team_members : "is on"
  teams ||--o{ team_badges : "earned"
  teams ||--o{ team_roles : "splits up"
  teams ||--o{ standup_notes : "writes down"
  users ||--o{ standup_notes : "is about"
  teams ||--o{ team_sprints : "plans"
  shared_projects ||--o{ shared_project_teams : "connects"
  teams ||--o{ shared_project_teams : "is connected in"
  teams ||--o{ team_notes : "is about"
  users ||--o{ team_notes : "writes"
  teams ||--o{ team_partners : "is seen by"
  partner_cohorts ||--o{ team_partners : "has"
  teams |o--o{ router_keys : "owns"
  teams |o--o| model_grants : "may use"
  semesters ||--o{ sections : "meets as"
  sections ||--o{ section_members : "has"
  sections ||--o{ class_sessions : "meets on"
  class_sessions ||--o{ attendance_marks : "has"
  sections ||--o{ project_choices : "votes on"
  homework_items ||--o{ project_pitches : "gets"
  users ||--o{ project_pitches : "pitches"
  users ||--o{ project_votes : "votes"
  project_votes ||--o{ project_ranks : "has in order"
  project_pitches ||--o{ project_ranks : "is picked in"
  project_choices ||--o{ project_ranks : "is picked in"
  users ||--o{ attendance_marks : "was there"
  sections ||--o{ attendance_exceptions : "has"
  semesters ||--o{ homework_items : "gets"
  homework_items ||--o{ homework_versions : "says"
  homework_items |o--o{ homework_items : "opens after"
  sections ||--o{ homework_dates : "gets it at"
  homework_items |o--o{ homework_dates : "goes out at"
  homework_versions ||--o{ homework_publications : "is out in"
  sections ||--o{ homework_publications : "has"
  homework_versions ||--o{ test_cases : "is checked by"
  homework_versions ||--o{ homework_data_files : "comes with"
  homework_versions ||--o| homework_starter_repos : "starts from"
  homework_versions ||--o| homework_staff_notes : "staff only"
  homework_versions ||--o| homework_solutions : "solved by"
  homework_versions ||--o| homework_answer_keys : "answered by"
  homework_items ||--o{ quiz_closings : "closed in"
  homework_items ||--o{ submissions : "answered by"
  users ||--o{ submissions : "writes"
  submissions ||--o{ code_drafts : "keeps"
  submissions ||--o{ hints : "asked for"
  homework_items ||--o{ excuse_requests : "asked to skip"
  users ||--o{ excuse_requests : "asks"
  submissions ||--o| share_flags : "picked for class"
  submissions ||--o{ evidence_feedback : "answered with"
  users ||--o{ promotion_notes : "gets"
  semesters ||--o{ promotion_notes : "is about"

  users {
    text id PK
    text email UK
    text githubLogin UK
    enum role
    enum[] extraRoles
    enum status
  }
  teaching_tracks { text userId PK enum[] instructor enum[] ta }
  sessions { text id PK text token UK text userId FK timestamp expiresAt boolean needsCode }
  authenticators { text userId PK text secret timestamp confirmedAt int lastStep int misses timestamp waitUntil }
  backup_codes { text userId PK text hash PK timestamp usedAt }
  accounts { text id PK text providerId text accountId text userId FK }
  verifications { text id PK text identifier timestamp expiresAt }
  profiles { text id PK text userId UK uuid publicId UK enum visibility text[] skills }
  cohorts { text id PK text slug UK date startsOn date endsOn }
  semesters { text id PK text cohortId FK enum term text slug UK date startsOn date endsOn }
  semester_tracks { text membershipId PK text semesterId PK enum track }
  cohort_memberships { text id PK text userId FK text cohortId FK enum role timestamp droppedAt text droppedById FK }
  organizations { text id PK text slug UK enum kind text websiteUrl }
  organization_memberships { text id PK text userId FK text organizationId FK text title }
  partner_cohorts { text userId PK text cohortId PK }
  invitations { text id PK text email text githubLogin text githubId enum role text cohortId FK text organizationId FK text invitedById FK timestamp acceptedAt timestamp revokedAt }
  audit_logs { text id PK text actorId FK text action text targetType text targetId json metadata text note text scopes }
```

## Tables

| Table | Purpose |
| --- | --- |
| `users` | One row per person who can sign in. `role` is the main platform role, and `extraRoles` has any others. `githubLogin` is set on GitHub sign-in and matched against invitations. `status = SUSPENDED` blocks sign-in for a while. `CLOSED` is an account staff removed: the row stays with their work, and only staff see it ([auth.md](auth.md#removing-an-account)). |
| `staff_access` | What someone on staff may do: their staff roles, and single permissions ([permissions.md](permissions.md)). It counts only with the Staff role. Never in the directory, a profile or an analytics view. |
| `teaching_tracks` | The tracks someone is an instructor or a TA of ([permissions.md](permissions.md#instructors-and-tas)). It counts only with the role, and opens nothing without a place in a section. Not in an analytics view. |
| `sessions`, `accounts`, `verifications` | Better Auth 1.x core tables with the same field names (checked against `@better-auth/core` 1.7.31). `accounts` holds OAuth and password credentials. `verifications` holds magic-link and other one-time tokens. |
| `authenticators`, `backup_codes` | The app that makes someone's codes for signing in by email, its secret encrypted, and the hashes of their backup codes ([auth.md](auth.md#the-code-after-an-email-link)). `sessions.needsCode` is true until the code was right |
| `profiles` | One per user. Public fields shown on `/people/[id]`, where the id is `publicId`, a random UUID. `visibility` decides who may see the profile (below). `avatarKey` is an R2 object key. |
| `badges` | The badges a fellow has now: one level and one row per role badge. FE1 has a row only while its owner shows it. Who gave them is in `audit_logs`. Not in an analytics view. |
| `router_keys` | The classroom router's keys and whose they are: our UUID, the router's id and the kind (`CODE` for coding with an agent, `MODELS` for the other models), never the key. A person (`userId`) or a team (`teamId`) owns it, never both, and each can have more than one. `environment` says which site of a team's project it's for ([teams.md](teams.md#a-teams-key)). `name` is what its owner calls it, like "Laptop", and null for a key that staff made. A paused, expired or turned off key keeps its row. Not in an analytics view. |
| `backend_owners` | Who owns which of the router's accounts, when that isn't CTP: someone on staff or an EPL partner (`kind`). Only counts while they have the role and an active account, and while the router says that it isn't CTP's: read it with `lib/ai/owner-rows.ts` and `ownerOf()`. Not in an analytics view. |
| `backend_keys` | From when to when a router key used an account of its own, and which person (`userId`) or team (`teamId`) had it. Not in an analytics view. |
| `backend_shares` | From when an account's owner saw its use in steps of 10%. Nothing reads or writes it anymore, and a later migration removes it. |
| `platform_key` | The router's id of the platform's own key, as staff picked it. One row at most. |
| `model_grants` | Which of the router's models a person or a team may use, as the whole list. Without a row it's the list everyone starts with. See [ai.md](ai.md#which-models-someone-may-use) |
| `model_changes` | Someone is changing which models a person or a team may use, so a second change waits. A row lasts a minute at most |
| `code_keys` | Replaced by `router_keys`. Nothing reads it, and a later migration removes it. |
| `cohorts` | A program cohort, a full year like C12. `slug` is unique. `startsOn` and `endsOn` are the first day of its first semester and the last day of spring. Nothing reads `season` and `year`, and a later migration removes them. |
| `semesters` | The fall and the spring of a cohort, each with its days. `slug` is what homework folders and sections files call it. See [cohorts.md](cohorts.md#semesters). |
| `semester_tracks` | The track of one place in one semester. No row is no track yet. |
| `cohort_memberships` | A user's role in one cohort. Nothing reads `track` here, and a later migration removes it. Unique per (user, cohort). `droppedAt` and `droppedById` say that a fellow was dropped ([cohorts.md](cohorts.md#dropping-a-fellow)). |
| `organizations` | Employers, EPL partners, universities, nonprofits. |
| `organization_memberships` | A user's job title at an organization. Unique per (user, organization). |
| `invitations` | How staff grant roles, with the staff roles, single permissions and tracks that come along. See below. |
| `audit_logs` | Append-only record of what staff, TAs, instructors and the platform change. `actorId` is null for system actions, and when the account that did it was deleted. See [below](#audit-log). |
| `events` | Append-only product events for every module (`<module>.<object>.<action>`). See [events.md](events.md). |
| `feature_flags`, `flag_tests`, `experiment_assignments` | Switches fellows and staff can turn on without a deploy, their A/B tests, and which variant each person or visitor got. See [experiments.md](experiments.md). |
| `teams` | Fellows of one track, in one semester of a cohort, who build a project together, with their section, project and its links. `noProject` marks one for fellows who do interview prep instead. `pitchId` or `choiceId` is what it was drafted for, and nothing of that is copied ([the record](adr/2026-12-31-a-team-points-at-what-it-was-drafted-for.md)). See [teams.md](teams.md). Not in an analytics view. |
| `team_members` | One stay of a person on a team. `leftAt` is empty while they're on it, and coming back is a new row. Not in an analytics view. |
| `team_roles` | Who has a role on a team in one sprint, picked by the team, and when someone gave them its badge or decided not to. See [teams.md](teams.md#team-badges). Not in an analytics view. |
| `standup_notes` | What someone said at their team's standup in class, by week. `own` is the fellow's own version. Protected, and deleted with the account. Not in an analytics view. See [teams.md](teams.md#team-badges) |
| `team_sprints` | What a team wrote for one sprint: the goal, who's away and what it waits on, its retro, and when it closed the sprint with how many features done and how big each was. Protected, and not in an analytics view. See [teams.md](teams.md#team-badges) |
| `team_notes` | What a TA, an instructor or staff wrote about a team after a week's class: a worry number from 1 to 5, why, and what to follow up. One for each writer, team and week. Protected, never for fellows, and not in an analytics view. Deleted with the team, and 90 days after the cohort's last day. See [teams.md](teams.md#the-staffs-weekly-notes) |
| `github_repos`, `github_milestones`, `github_issues`, `github_blocks`, `github_reviews`, `github_comments`, `github_builds`, `github_alerts` | What GitHub's events say about a team's repo. No text of an issue, a review or a comment, nothing about what an alert found, and people only as GitHub's numbers. See [github-app.md](github-app.md). Not in an analytics view. |
| `evidence_feedback` | Each answer that a TA, an instructor or the staff gave to one part of a weekly entry: accepted, not yet or only a note, which level it was for, the note, and what the part said then. Protected, and deleted with the account. See [homework.md](homework.md#the-advancement-page). Not in an analytics view. |
| `promotion_notes` | What whoever decides about a fellow's level wrote to them after a sprint, with their North Star. Protected, and deleted with the account. Not in an analytics view. |
| `team_badges` | Something a team finished together in one week, by its id in `lib/team-badges/sets.ts`. See [teams.md](teams.md#team-badges). Not in an analytics view. |
| `sprint_boards` | A team's [Planning board](brainstorm.md) for one sprint: new cards, what's different from GitHub, and what the AI suggested. The [work that a team picks](brainstorm.md#picking-the-work-on-the-plan) on its plan is there too. Protected, and deleted 30 days after the sprint. Not in an analytics view. |
| `board_publishes` | One press of [Publish](brainstorm.md#publish): what goes to GitHub, saved before anything is sent, and what became of it. `way` says whether it's of the whole board, of the work picked on the plan, or of [one new issue](brainstorm.md#a-new-issue-for-the-backlog), which has no board and no sprint. So does one of an issue that a team [takes](brainstorm.md#every-issue-of-a-shared-repo). Without who pressed it. Protected, and it goes with the board. Without a board it goes 30 days after it was made, the next time any team writes on its board or gets a list with something in it. One that nobody pressed goes after a day, with the team's next list. Not in an analytics view. |
| `issue_takes` | That a team is [taking an issue](brainstorm.md#every-issue-of-a-shared-repo) right now, so no other team takes the same one, or that it took one from another team. The first kind goes a moment later, and the second 30 days after the sprint. Without who pressed it. Protected. Not in an analytics view. |
| `brainstorm_asks` | That a team got an answer on its Planning board or the AI read a card to see whether someone needs help, and its tokens. Never what that found. What was said isn't saved, and neither is who asked ([brainstorm.md](brainstorm.md)). Not in an analytics view. |
| `shared_projects` | Teams of one semester that staff connected ([teams.md](teams.md#connected-teams)): whether they build one app or help each other, a name and a line about it. Not in an analytics view. |
| `shared_project_teams` | Which teams are in it. `app` is true for teams that build one app and empty for the others, so a team can only be in one app. `teams.sharedId`, from before there were two kinds, isn't used anymore. Not in an analytics view. |
| `team_partners` | Which EPL partners see which teams ([teams.md](teams.md#epl-partners-who-see-a-team)). Both sides have to be of one cohort. Not in an analytics view. |
| `partner_cohorts` | Which EPL partners work with which cohorts. It decides whose names a partner sees, so only the Cohorts page writes it. See [cohorts.md](cohorts.md). |
| `sections`, `section_members`, `class_sessions` | A class group of a semester and a track, who is in it and as what (fellow, TA, instructor), and when it meets. `section_members.interviewPrep` is read from the sections file and nothing goes by it. See [homework.md](homework.md). |
| `attendance_marks`, `attendance_exceptions` | How a class went for a fellow, whether they were excused, how much of the time their camera was on, who set each part of a mark, and until when their camera can be off or they aren't called on. Protected. See [homework.md](homework.md#attendance). |
| `project_pitches`, `project_votes`, `project_ranks` | What fellows pitched, and what they'd like to work on, in order. Votes, ranks and a pitch's answer about class credit are only for whoever puts the teams together. Protected. See [homework.md](homework.md#project-pitches-and-rankings). |
| `project_choices`, `project_dates` | A section's own voting list (interview prep is on every one, without a row), with the sizes, the repo and the labels for each choice's team, and until when it can pitch and vote. |
| `project_choice_partners` | The EPL partners that the form of a choice's team starts with. It opens nothing for them. Protected, and it goes with their place in the cohort. Not in an analytics view. |
| `homework_items`, `homework_versions`, `starter_codes`, `test_cases` | One thing to do in a week of a semester, and what it says. Text changes make a new version. `opensAfterId` holds Part 2 back until a fellow's own Part 1 is turned in. |
| `homework_data_files` | The datasets of a version, as text. Read through `lib/homework/data-files.ts`, for whoever sees the problem. See [homework.md](homework.md#data-science). |
| `homework_starter_repos` | The zip with the repo that an Interview Prep Task starts from, byte for byte. Read through `lib/homework/starter-repo.ts`, for whoever sees the problem. See [homework.md](homework.md#starter-code). |
| `homework_answer_keys` | The right answers to a set of questions. Only read through `lib/homework/question-keys.ts`, which says who sees them and when. |
| `quiz_closings` | When a quiz was closed in a section. |
| `homework_solutions` | How a version can be solved. Only TAs and instructors see it, through `lib/homework/solutions.ts`. |
| `homework_dates`, `homework_publications` | When a week or an item goes out in a section, in place of the start of its class, and the versions that are out in one section only or went out before a date changed. [homework.md](homework.md#when-it-goes-out) has the rule. |
| `homework_staff_notes`, `hint_notes`, `interview_facts` | Staff only: written hints, notes, the words a hint may never use, and what the interviewer can share (fellows can read that part when Haiku is out). |
| `submissions`, `code_drafts`, `design_answers`, `hints` | One fellow's work on one item, a draft per language, their drawings, and the hints they were given. |
| `chat_messages` | Each line of a chat with the interviewer, without its words. A TA's or an instructor's own try is marked (`looking`) and never counted with the fellows'. |
| `log_reads` | That Haiku read an AI log for a fellow's weekly entry, and its tokens. The log isn't saved. |
| `drawing_asks` | That Haiku drew tables a fellow described, and its tokens. What they typed isn't saved. |
| `voice_uses` | That the interviewer read a reply out loud or listened to a question, with its counts: characters and credits, or seconds and an estimated cost. Null is not reported. Never the audio or a word of it. Not in an analytics view. |
| `ai_tries` | How often someone asked Haiku on their last day of doing so, answered or not: a number and the day. One row for each person, for the limit of tries. Never in an analytics view. |
| `excuse_requests` | A fellow asked to be excused from one item, why, and the answer. Without a reason nobody asked: staff excused someone who joined late. The reason can be private: never in an analytics view, a log or an export. |
| `share_flags` | An answer picked to share in class, and the note for the fellow who wrote it. Never in an analytics view or an export. |

Conventions: ids are `cuid()` strings, except in `router_keys` and `model_grants` (a UUID) and `ai_tries` (the person); table names are snake_case plurals
(`@@map`); most tables have `createdAt`, and `updatedAt` when rows change.
Foreign keys and lookup fields are indexed.

### Profile visibility

| Value | Who can see the profile |
| --- | --- |
| `PUBLIC` | Anyone, also signed out |
| `PLATFORM` (default) | Everyone who's signed in |
| `PRIVATE` | The owner and staff only |

A profile the viewer may not see answers 404, not 403.
The rule lives in `lib/profiles/visibility.ts`; see [profiles.md](profiles.md).
A profile is created the first time its user loads a signed-in page.

## Roles and invitations

Roles are defined once in `lib/roles.ts` and mirrored by the Prisma `Role` enum.
A test (`lib/roles.test.ts`) fails if the two lists differ in value or order.

| Role | Who | How they get it |
| --- | --- | --- |
| `FELLOW`, `STAFF` | Program fellows, full-time staff | Invitation (GitHub sign-in) |
| `INSTRUCTOR`, `TA` | Who teaches a track, and who helps its sections | Invitation (GitHub or magic link), or the staff of the track |
| `MENTOR`, `ALUMNI` | Mentors, alumni | Invitation (GitHub or magic link) |
| `EPL_PARTNER` | Employer partner contacts | Invitation (magic link) |

`users.role` is null until someone has a role, and an account without one opens nothing. Recruiters and
guests have no accounts ([ADR](adr/2026-12-26-no-recruiter-or-guest-role.md)).

An invitation names an email, a GitHub login, or both. A DB CHECK constraint
rejects an invitation with neither (blank strings count as empty). Emails and
GitHub logins are stored in lowercase, and matching is exact. `githubId` has the
number of the GitHub account, and with one only that account matches, whatever
its login is by then ([auth.md](auth.md#policy)). `section_members` has the same. Invitations carry
an optional `cohortId` and `organizationId`, which create the matching
membership rows when accepted. Invitations can expire (`expiresAt`) and be
revoked (`revokedAt`).

Staff invite people at `/admin/invitations` ([profiles.md](profiles.md#staff-admin)), and
the role is given at the first sign-in ([auth.md](auth.md#policy)). Later
changes go through `lib/admin/roles.ts`, which writes a `user.roles_changed` row to
`audit_logs` with the old and new roles in `metadata`.

Someone can have several roles. `role` is the main one and `extraRoles` has the others, so read
them with `rolesOf()`, and find people with `hasRole()`, both in `lib/roles.ts`. Two CHECKs keep out the main role
twice, other roles without a main one, and `EPL_PARTNER` with a role that needs GitHub. Why:
[ADR](adr/2026-12-26-several-roles.md).

## Audit log

Staff read `audit_logs` at `/admin/audit`, newest first, by person, kind, day and what it's about. Nothing in the
platform changes or deletes a row, except that `actorId` becomes null when the account is deleted.

When you add something that staff, a TA, an instructor or the platform changes for someone else:

1. Write the row with `writeAudit()` or `writeAudits()` (`lib/admin/write-audit.ts`), and nothing else: a test fails for
   code that writes to the table itself. Do it in the same transaction as the change, so there's never one without the other.
   When the change is in another service, write one before you ask it (`…_asked`) and one for what
   came of it, with the id of the first in `metadata.asked`. A name that ends in `_refused` is a no.
2. Name it `<thing>.<what_happened>`. `targetType` and `targetId` are who or what it was done to.
   For something about a person that's `user`, so the filter finds it.
3. Put ids and old and new values in `metadata`. Never a key, a token, an answer, a chat, a note or
   a reason that somebody wrote.
4. Give it words in `lib/admin/audit-words.ts`, with the fields to show. A test fails for an action
   without them. The page shows such an action too, with the names of its fields and not their values,
   because nobody has checked what's in them.
5. Does it need a reason? Ask for a note (`WhyBox`), take it with `auditNoteSchema`, refuse the change in the route without it
   (`saysWhy()` in `lib/admin/audit-note.ts`), and pass it as `note`. It goes on one entry, the asked one for another service.
   Add it to `lib/admin/audit-note-routes.test.ts`.
6. Say in `lib/admin/audit-scopes.ts` what it's about, or it's for Admins only.

### Notes

`note` is why, in the words of who did it. It's plain text, up to 300 characters, and only the audit log page shows it, to whoever may read
the entry. It's never in `metadata`, in a log line, in an event or in what the router gets. What scripts, CSV files and the platform
write has none.

| | Changes |
| --- | --- |
| Needed | Dropping a fellow, removing an account, a level up or down, turning off a key for good, any change of a limit, the Staff role, staff roles and single permissions |
| Can be left out | Undoing a drop, role badges, pausing a key, a track |

### Who reads what

`scopes` has what an entry is about, as it was when it was written. `lib/admin/audit-scopes.ts` decides that, and what each
reader gets. `lib/admin/audit-log.ts` puts it in every query, also for a search and the filters.

| Scope | On entries about | Read by |
| --- | --- | --- |
| `track:WEB_DEV`, `track:DATA_SCIENCE` | The badges, roles, keys and track of that track's fellows. Someone without a track has both. Homework and sections are web dev's | The staff of the track |
| `cohorts` and `cohort:<id>` | Cohorts: who is in them, their partners, drops, and inviting fellows | Whoever has `cohorts.manage` |
| `account:<id>` | A model backend: its settings and owner, and the keys that have it | Admins. Its owner gets the few that `lib/ai/account-changes.ts` picks, on `/partner/history` |
| None | Staff roles, router limits, voices, keys of staff, and everything from before there were scopes | Admins |

What someone does with their own work or profile isn't in it. `lib/admin/audit-log.ts` looks the names
up when the page is read. Without scopes a page took 5 to 50 ms with 300,000 rows on a laptop. The scopes have an
index of their own.

## Running locally against Postgres

`pnpm local` does all of this for you, with a Postgres that comes with the platform
([local.md](local.md)). What follows is for a Postgres you installed yourself.

Requires Postgres 16.

```bash
# one-time: role and database
sudo -u postgres psql -c "CREATE ROLE ctp LOGIN PASSWORD 'ctp' SUPERUSER;"
sudo -u postgres psql -c "CREATE DATABASE ctp_dev OWNER ctp;"

cp .env.example .env            # copies an empty DATABASE_URL
cp .dev.vars.example .dev.vars  # already has the local URL, read by wrangler
pnpm install                    # runs pnpm db:generate (postinstall)
```

Copying `.env.example` leaves `DATABASE_URL` empty. Set it in `.env`, which the
Prisma CLI and the seed read (they do not read `.dev.vars`):

```
DATABASE_URL=postgresql://ctp:ctp@localhost:5432/ctp_dev
```

Check that `.dev.vars` has the same line (the example already does). Then:

```bash
pnpm db:migrate                 # prisma migrate dev: applies migrations, creates the shadow DB
pnpm db:seed                    # idempotent: safe to run again
pnpm dev                        # then open http://localhost:5173/api/health?check=db
```

### The tests' own database

`pnpm test` never writes to the database in `DATABASE_URL`. It uses one beside it with
`_test` after the name (`ctp_dev_test`), makes it when it isn't there, and applies the
migrations first (`scripts/test-database/`). It has to be on your own computer. With a
`DATABASE_URL` anywhere else, such as Neon, the tests that need a database fail and
nothing is written. You can drop the test database at any time. If your own database's name
already ends in `_test`, the tests use that one, so give the one you work in another name.
It has Postgres's `jit` off, because compiling a query of a millisecond could take seconds there.

The seed exits with `DATABASE_URL is not set` if `.env` has no value.

The local role is a superuser, as in CI. `prisma migrate dev` creates a shadow
database (`CREATEDB`), the analytics migration creates the `ctp_data_reader`
role (`CREATEROLE`), and the analytics tests switch to that role with
`SET ROLE`. Only do this on a database on your own machine.

`pnpm start` (built Worker, `wrangler dev`) reads `dist/server/.dev.vars`. The
build copies the root `.dev.vars` into `dist/`, so after you change `.dev.vars`
run `pnpm build` again.

## Running against Neon

Neon gives a database two addresses, and each has its place:

| Address | Who uses it | Why |
| --- | --- | --- |
| Pooled: the host has `-pooler` in it | the Worker | Every request opens its own connection. The pooler takes 10,000 of them and shares the few that Postgres has |
| Direct: the same host without `-pooler` | migrations, the seed and other scripts | Migrations hold a lock for as long as they're connected, which a pooler can't keep for them |

```
# the Worker's secret
DATABASE_URL=postgresql://USER:PASSWORD@ep-example-123456-pooler.us-east-2.aws.neon.tech/ctp?sslmode=require
# GitHub's secret, and your own terminal
DATABASE_URL=postgresql://USER:PASSWORD@ep-example-123456.us-east-2.aws.neon.tech/ctp?sslmode=require
```

On the direct address, Neon's smallest size takes
[112 connections](https://neon.com/docs/manage/computes), for everyone together.

Any host ending in `.neon.tech` (pooled or direct) uses `@prisma/adapter-neon`
over WebSocket. Anything else uses `@prisma/adapter-pg`. The choice is made by
`pickAdapterKind()` in `lib/db.ts`.

For a deployed Worker, put `DATABASE_URL` in the Worker's secrets
(`wrangler secret put DATABASE_URL`). Run `pnpm db:deploy` against Neon before
deploying code that needs new tables.

Changing the schema: see [migrations.md](migrations.md).

## Code layout

| Path | What |
| --- | --- |
| `prisma/schema.prisma` | Models, enums and the two generator blocks |
| `prisma/migrations/` | SQL migrations. The init migration includes the invitation CHECK constraint, which Prisma cannot express |
| `prisma.config.ts` | Prisma CLI config: schema path, migrations path, seed command, and `DATABASE_URL` (loads `.env`) |
| `prisma/seed.ts` | Fictional data: one user per role, plus about 90 generated fake people (`lib/dev-data/fake-people.ts`) across two cohorts and four organizations. Refuses to run where real people exist. See [data-teams.md](data-teams.md) |
| `prisma/migrations/20261221180000_analytics_views` | The `analytics` schema of masked views and the `ctp_data_reader` role. See [data-teams.md](data-teams.md) |
| `lib/db.ts` | `createPrismaClient`, `createAdapter`, `pickAdapterKind`, `withDb`, `resolveDatabaseUrl`, and the types `Db` and `Tx`. Queries leave out the fields marked `@protected` ([protected-code.md](protected-code.md#queries-leave-them-out)) |
| `lib/db-node.ts` | `createNodeClient`: the same client for scripts, the seed and tests |
| `generated/prisma/` | Worker client (`runtime = "workerd"`). Git-ignored |
| `generated/prisma-node/` | Node client for scripts (`runtime = "nodejs"`). Git-ignored |
| `app/api/health/route.ts` | `GET /api/health` answers `{ ok: true }` without touching the database. `GET /api/health?check=db` runs `SELECT 1` through Prisma and returns 503 if it fails |

## Why two generated clients

Prisma 7's `workerd` runtime loads a WASM query compiler built for Workers. It
loads in Node, but its first query fails there ("loaded wasm module was
unexpectedly undefined"). The app runs in the Worker, so it uses the `workerd`
client. The seed and other Node scripts use the `nodejs` client on the same
adapter. Both come from one schema, so models and enums are identical.

## Per-request client rule (Workers)

- Never create a Prisma client or pool at module scope or cache one between requests.
  Workers can run several requests in one isolate, and a socket opened for one
  request may fail for another.
- Use `withDb(async (db) => ...)` in each route handler or server action. It
  creates a client for that call, passes it to your function, and disconnects it
  in `finally`.
- Make one `withDb` call per request and pass `db` down the call chain.
- A client has one connection (`CONNECTIONS_PER_REQUEST` in `lib/db.ts`), so the
  queries of a request take turns, `Promise.all` or not. That's what lets a whole
  class open a page at once, and the [page-error gate](page-error-gate.md#a-whole-class-at-once)
  checks it.
- Inside `db.$transaction(async (tx) => ...)`, only use `tx`. A query on `db` there
  waits for the connection the transaction holds, until the transaction times out.
- `DATABASE_URL` is read by `resolveDatabaseUrl()`. In a Worker it comes from
  `env` in `cloudflare:workers` (bindings, `.dev.vars`, secrets). In Node it
  comes from `process.env`, which `dotenv` fills from `.env`.
