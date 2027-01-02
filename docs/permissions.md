# Permissions

What someone may do on the platform beyond what every member can. `lib/permissions.ts` has the list, and which roles have
which of them. Why it works like this: [the record](adr/2026-12-26-permissions-under-roles.md).

| Permission | What it opens |
| --- | --- |
| `admin.open` | Open the admin pages |
| `people.view` | See everyone with an account |
| `people.others` | Invite mentors, alumni and partners, change their roles and remove their accounts |
| `people.fellows` | Invite and add fellows, and remove their accounts |
| `people.closed` | Read what's kept of a removed account |
| `cohorts.manage` | Add and finish cohorts, say who is in them, and drop fellows |
| `profiles.all` | See every profile, also private ones |
| `help.view` | See what AI help the fellows they manage used |
| `tokens.view` | See what the platform used, and the keys they manage |
| `use.everyone` | See what everyone used, whatever their track |
| `audit.view` | Read the audit log of the tracks and cohorts they manage |
| `audit.all` | Read the whole audit log |
| `web_dev.fellows` | Manage web dev fellows: badges, tracks and teams, and read their weekly entries |
| `web_dev.keys` | Create, link and stop the router keys of web dev fellows and teams |
| `web_dev.staff` | Manage web dev staff, instructors and TAs |
| `data_science.fellows` | Manage data science fellows: badges, tracks and teams, and read their weekly entries |
| `data_science.keys` | Create, link and stop the router keys of data science fellows and teams |
| `data_science.staff` | Manage data science staff, instructors and TAs |
| `staff.manage` | Make someone staff, and give or take staff roles and permissions |
| `keys.staff` | Create, link and stop the router keys of staff, and of nobody in particular |
| `billing.view` | See the billing report: what Workers AI and the calls to Anthropic cost |
| `platform.view` | See what's failing, slow and used on the platform |
| `flags.manage` | Turn feature flags on and off, and set who gets them |
| `router.limits` | Set the limits for every router key |
| `router.voices` | Choose the voices that apps can speak with |
| `router.accounts` | Manage model backends |

Only people with the Staff role have any. Everyone on staff can open the admin pages, and see everyone with an account and
every profile. The rest comes from their **staff roles**, which add up:

| Staff role | What it's for |
| --- | --- |
| Admin | Staff roles, router limits, voices, model backends, removed accounts, the keys of staff, the billing report, the platform dashboard, feature flags, the whole audit log. Also everything Program staff and Cohort managers do. **Not** the fellows of a track |
| Web dev staff, Data science staff | The badges, weekly entries, router keys and teams of that track's fellows, and what the audit log has about them |
| Program staff | Mentors, alumni and partners |
| Cohort manager | Cohorts: their days, who is in them, dropping fellows, and which EPL partners work with them. Also inviting and adding fellows ([cohorts.md](cohorts.md)), and what the audit log has about cohorts |

- **Whose fellow:** the track they have in the semester that's running, and before the next one starts the one they already have for that too ([cohorts.md](cohorts.md#semesters)). It takes the staff of every cohort they're in. A cohort that's over doesn't count. A fellow without a track is for the staff of either
- **A fellow's track** in a semester is changed by the staff of the track they leave and the one they join. `mayMoveTrack()` says so
- **What one person used** of Claude's help or with their keys is for that person, the staff who handle their keys, and Admins. Everyone with `tokens.view` sees what the whole platform used. `useSeenOf()` in `lib/admin/scope.ts` and `lib/ai/keys-seen.ts` pick what goes to a page
- **Filters on `/admin/people`** go with what someone may see elsewhere, and changing several people there takes the same as for one. `filtersFor()` in `lib/admin/people-filters.ts` picks them
- **The audit log** shows each reader what they look after ([data-model.md](data-model.md#who-reads-what)). `audit.view` on its own, without a track or cohorts, shows nothing. Changing a staff role or a permission needs a note that says why ([notes](data-model.md#notes))
- **Only an Admin** changes or removes the account of someone on staff, a TA or an instructor of a cohort that's still going, or the owner of a model backend. `adminsOnly()` in `lib/admin/scope.ts` finds them, also for a CSV upload
- **One permission more:** an Admin can add single permissions to one person. `staff.manage`, `use.everyone`, `audit.all`, `router.limits`, `router.voices` and `router.accounts` come only with Admin
- **The billing report** ([billing.md](billing.md)) can be added to one person on its own. It has sums for whole accounts, and nothing about one person
- **Nobody gives themselves more**, and there's always an Admin. Anyone can give up something of their own
- **Someone with `web_dev.staff` or `data_science.staff`** adds and removes that track's staff on `/admin/tracks/web-dev` or `/admin/tracks/data-science`, and can't pass that on
- **An invitation** gives what it says only while whoever sent it could still give all of it. Staff see on `/admin/invitations` when one doesn't work anymore
- **An invitation for staff** can come with staff roles and single permissions, and only an Admin picks those. It can change until it's accepted, and whoever changed it last counts as its sender. The email and the page before sign-in only say "Staff"
- **Only staff see staff roles.** They're in a table of their own, `staff_access`, which counts only with the Staff role. To everyone else it's "Staff". Don't send them to a page that others can open
- **Someone new on staff** has only the staff roles from their invitation, or none until an Admin picks them. The first staff, from `BOOTSTRAP_STAFF_GITHUB_LOGINS`, get Admin and both tracks

## Instructors and TAs

`INSTRUCTOR` and `TA` are account roles, next to `STAFF`. They have no permissions. What they open takes two things at once:

1. The role in a track: `teaching_tracks` has the tracks, and it counts only with the role (`lib/teaching.ts`).
2. A place in a section of that track, in the semester that's running.

| | Instructor | TA |
| --- | --- | --- |
| Homework ([homework.md](homework.md#who-sees-what)) | Every section of the track and its solutions, sets when it goes out, and publishes | Reads every section of the track and its solutions, and answers in their own |
| The syllabus and class docs ([class-docs.md](class-docs.md)) | Reads them for the track with the drafts and what's wrong in the file, and shows them in class | Reads what isn't a draft, and shows it in class |
| What teams gave them to code live | Of every section of the track, on `/teaching/live-coding` | no |
| Badges and teams | Of the fellows they teach now, on `/fellows` and `/teaching/teams`. With their weekly entries | no. They read entries in the grid |
| Router keys | Their own, on `/me/ai`. Sees that a team has a key, and if it's on | Their own, on `/me/ai` |
| Admin pages, the list of accounts, private profiles | no | no |

- **Who makes someone one:** whoever has `web_dev.staff` or `data_science.staff`, for that track (`lib/admin/teaching.ts`). `people.others` isn't enough. For several people at once it's the same function for each of them (`setTeaching` in `lib/admin/batch.ts`). Nobody gives it to themselves
- **The sections file gives no role.** A place without the role opens nothing, and the script and the track page say who still needs it
- **A fellow** in the same semester and track has no place that counts as a TA or an instructor, so they never see classmates' work
- **What an instructor may change** is asked in `lib/admin/managers.ts`: `managesFellow()` and `managesTeams()`. Every route that changes something asks it
- **Someone who is staff too** has both, and each check looks at its own

## Taking someone off staff

Take away the tick at Staff, under **Change**, **Roles** on `/admin/people`. It first shows what they lose, and then takes all of it in one step:
staff roles and permissions, sections they look after, router keys (turned off for good), model backends they own, and open invitations they
sent. `lib/admin/take-off-staff.ts` is the only code that takes the Staff role away. When the router doesn't confirm a key, they
stay on staff, and running it again goes on from there. Someone who stays an instructor or a TA keeps those sections and
their own keys. Those keys lose every model that not everyone has first, and when the router can't do that they stay on staff.
If that can't wait, take away their staff roles first, which doesn't ask the router. Removing an account ends the same things.

## When there's no Admin

The platform always keeps one Admin whose account is open. If nobody can reach that account, make someone else on staff an Admin:

```
pnpm staff:restore-admin their-github-login           # says who it would be
pnpm staff:restore-admin their-github-login --save    # saves it to DATABASE_URL
```

If nobody on staff can sign in at all, use the [bootstrap list](auth.md#bootstrap-staff).

## Checking one

- **A page:** `await requirePermission("/admin/audit", "audit.view")`. Signed-out visitors go to the sign-in page, and everyone else gets a 403
- **A route:** `withPermission(request, TRACK_FELLOWS, async ({ db, actorId, who }) => ...)` in `lib/admin/staff-request.ts`. Any one of a list is enough to come in. It also checks that the request came from our own pages
- **A route that instructors use too:** `withManager(request, ...)`, and then `badgeRefusal(db, manager, userId)` or `managesTeams()`
- **For one person, invitation or key:** ask `lib/admin/scope.ts`, like `keyRefusal(db, who, userId)`. Coming in isn't enough
- **Anywhere else:** `can(user, "router.limits")`, for example to leave out a button. Hiding a button is never the check
- **A change to someone else's account:** `lockFor(tx, PEOPLE_PERMISSIONS, actorId, ids)` looks again inside the transaction, because someone may have just lost it. These changes wait for each other. If you also need the `router_keys` lock, take that one first

Never ask for the Staff role itself. `lib/permissions.test.ts` fails for an admin page or route without a permission, and for code
that looks for `"STAFF"` to decide what someone may do.

## Adding one

1. Add a line to `PERMISSIONS`, with words that staff understand, and to the table here.
2. Say which staff roles have it in `STAFF_ROLE_PERMISSIONS`.
3. Add who can open the page to `scripts/page-gate/expectations.mjs`.

## What this isn't for

- **Homework** goes by section and track: fellow, TA or instructor ([homework.md](homework.md#who-sees-what)). The homework pages under `/admin` and publishing use that. Importing problems has a token of its own
- **A model backend of someone on staff or of a partner** goes by who its owner is, also for an Admin ([ai.md](ai.md#the-model-backends))
