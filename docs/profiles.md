# Profiles, directory and avatars

Every signed-in user has one profile. It is what other members see on
`/people/[id]` and in `/directory`. This page covers who may see a profile,
how profiles and avatars are stored and served, and the staff admin flows.
Decisions behind it: [Avatars in R2, served through the Worker under the profile visibility rule](adr/2026-12-19-avatars-served-through-the-worker.md)
(avatar storage and serving) and [Profile visibility, profile creation and 404 for hidden profiles](adr/2026-12-19-profile-visibility-and-creation.md)
(visibility, creation, 404 for hidden profiles).

## Visibility

One rule, in `lib/profiles/visibility.ts`: `canViewProfile(viewer, profile)`.

| Viewer | `PUBLIC` | `PLATFORM` | `PRIVATE` |
| --- | --- | --- | --- |
| Signed out | yes | no | no |
| No role yet | yes | no | no |
| Any role | yes | yes | no |
| A fellow who was dropped | yes | no | no |
| Owner | yes | yes | yes |
| `STAFF` | yes | yes | yes |

- The owner always sees their own profile, whatever its visibility.
- A fellow who was dropped sees others like a signed-out visitor does, and `/directory` doesn't open for them. Another role that
  counts gives them back what it gives, and so does undoing the drop. It's the same rule as for their own profile, below.
- The profile of a fellow who was dropped is for them and staff, whatever they picked, and it's in no directory ([cohorts.md](cohorts.md#dropping-a-fellow)).
- Staff see every profile, including `PRIVATE`. A suspended user's profile is
  not listed in the directory for anyone, and its page and picture are hidden
  from everyone except staff.
- `visibleProfilesWhere(viewer)` is the same rule as a Prisma filter. The
  directory uses it. `lib/profiles/visibility.test.ts` checks that the two agree
  for every viewer role, every visibility and both owner and non-owner.
- Every read goes through one of the two: the public profile page, a fellow's private page, the
  directory, the members of a team (`lib/profiles/people-to-show.ts`), the avatar route and the admin people list (which shows profile
  links only, never the profile content).

### Why a hidden profile answers 404, not 403

`/people/[id]` and `/api/avatars/[...key]` answer **404** when the viewer may
not see the profile. A 403 would confirm that a private profile exists at that
address. With 404, a hidden profile looks the same as one that does not exist.
The admin pages are different: the page as a whole is for staff, so a fellow
gets the 403 page there.

### Defaults

- New profiles are `PLATFORM`, the schema default.

## Creation

`ensureProfile()` (`lib/profiles/service.ts`) creates the profile the first time
a signed-in request loads it. `loadSession()` calls it, so every signed-in page
and route has a profile, and so does every account, including seeded ones.
Creating it in a sign-in hook would have covered only new sign-ins.

The address is `publicId`, a random UUID the database makes. Nobody picks it and it never
changes, so a link says nothing about the person, or about anyone with the same name. Why:
[the decision](adr/2026-12-26-profile-uuid-addresses.md). Two requests racing to create the
same user's profile are resolved by the unique constraint: the loser reads the winner's row.

## Editing (`/me/profile`)

The one page about themselves, under their name at the top right. It ends with how they sign in, which nobody else sees (`signing-in.tsx`). Someone who can use GitHub and email links sets up their app from there, on `/me/authenticator`.

- Fields: name (80, needed), headline (120), bio (1000), pronouns (40), location (80), website,
  LinkedIn and GitHub URLs (200, `http://` or `https://` only), skills (up to 15,
  each up to 30, case-insensitive duplicates removed) and visibility.
- The same zod schema (`lib/profiles/validation.ts`) runs in the browser (react-hook-form)
  and in `PUT /api/me/profile`. The server never trusts the client.
- Field errors come back as `fieldErrors` (HTTP 422).
- Blank optional text is stored as null.
- **Stale saves are refused.** The editor sends the profile's `updatedAt` as it was
  loaded (`expectedUpdatedAt`). The save is a compare-and-swap on that version: if
  the profile changed since (another tab, or a picture change), the server answers
  409 and writes nothing, so an old tab cannot revert a visibility change. An editor
  with no edits takes the fresh values when the page refreshes. One with edits keeps
  them, and can still save when only the picture changed. When the details changed too,
  they must reload after copying their edits. The check covers the details form only;
  the picture has its own compare-and-swap on the avatar key.

## Public profile (`/people/[id]`)

Avatar, name ("New member" when there is none), role badge, headline, pronouns and location, bio, skills, links,
cohort and organization memberships, and the badges the owner shows. Anyone with the link can open a PUBLIC profile.
The public page of a team's project links to the ones of its people who picked PUBLIC ([teams.md](teams.md#the-public-page-of-a-project)). No other signed-out page links to one, and search engines are asked not to list them ([deploys.md](deploys.md#search-engines-and-ai-crawlers)).

- **Only what other people can see is loaded**, for the owner too. A new private thing goes on the dashboard.
- The owner sees the same page, plus a line that says who can see it, and a link to the editor.
- Whoever looks after a fellow also gets a link to that fellow's private page.

## Dashboard (`/me`)

Everything private to the person who's signed in. There's no id in the address, so it's never about anyone else.

| Page | Has | For |
| --- | --- | --- |
| `/me` | What needs them first: on the day of class, the class for whoever teaches it (`lib/class-day`), then this week's homework and what waits for them. Then their teams, or for an EPL partner their account, keys and teams (`app/partner/partner-dashboard.tsx`), a short note when an EPL partner or someone on staff owns the backend their key uses. On a phone it has the pages of the menu too | Everyone, except a mentor or an alum who has nothing on it yet. They start on `/directory` |
| `/me/homework` | What they turned in, to read. A fellow in a section goes on to `/homework`, which has it all | A fellow who isn't in a section now, also one who was dropped |
| `/me/ai` | What they used of Claude's help and what's left, the limits of their teams' keys, and the chats and logs their browser keeps | A fellow in a section |
| `/me/ai` | Their router keys and those of their teams, with a line of its own that says who sees them | Whoever has a key or could have one |
| `/me/advancement` | Their level, their weeks as counts, kudos, their entries, and the switches for which badges the profile shows. Not only theirs: [who sees it](homework.md#the-advancement-page) | Whoever has a badge or is a fellow |

- `lib/dashboard/pages.ts` decides who has which page of these. [The menu](design-system.md) and each page ask it, and a page they don't have sends them to `/me`.
- A page loads only what it shows, through `app/me/open-page.ts`. A team adds its page there.
- Old links to a part, like `/me#badges`, go on to its page (`components/ctp/moved-parts.tsx`).

## A fellow's page (`/fellows/[id]`)

Everything about one fellow, for the people who look after them. `lib/badges/asking.ts` decides who has the level and the entries, and
`lib/people/private-page.ts` the other two. Each part asks by itself, and `lib/people/person-pages-db.test.ts` opens the page as every role:

| Reader | Level and entries | Homework | AI help |
| --- | --- | --- | --- |
| The TAs of their track | no | yes | no |
| The instructors of their track | yes | yes | no |
| The staff of their track | yes | only when they also teach it | yes |
| Admins who aren't on the staff of that track | only when they also teach it, or got that track's permission by itself | only when they also teach it | yes |
| The fellow | on their advancement page | on their dashboard, where the page sends them | on their dashboard |
| Anyone else | 404 | 404 | 404 |

- A TA has no page with the level. They see it where they answer the weekly entry of a fellow in their own section, because an accept is for the next level ([homework.md](homework.md#the-advancement-page)).
- Homework goes by [who sees what](homework.md#who-sees-what), and AI help by `lib/ai/help-use.ts`.
- For the homework and the AI help, the reader has to be able to open the profile too. On a `PRIVATE` one, a TA or an instructor only has
  those when they're also `STAFF`.
- Once someone left the program, only the staff of their track still have the level and the entries, and not whoever taught them.
- The profile, `/admin/people`, `/fellows` and the names in the homework table link to it.
- Why it's apart from the profile: [the decision](adr/2026-12-26-dashboard-apart-from-profile.md).

Fellows also have their agent logs on their own dashboard. Nobody else gets that part,
staff included, because their browser keeps the logs ([homework.md](homework.md#who-sees-what)).

## Badges

What a fellow has earned: a level on the FE ladder (FE1 to FE4) and a badge for each
role they took on (TPM, DevOps, Security, Platform). The rules are in `lib/badges/`, and
why is in [the decision](adr/2026-12-26-badges.md).

- **Every fellow starts at FE1**, and nobody gives it to them. They can show it like any other badge. It has a
  row only while it's shown. Someone who was a fellow in a cohort has it too, and other people don't.
- **One level at a time.** Nobody skips one, so `changeBadge()` goes up only to the next. Down can be more, for a mistake. Giving FE3 takes the place of FE2. Role badges add up.
- **The fellow decides which ones others see**, with a switch for each on the dashboard
  (`PUT /api/me/badges`, only for the signed-in person's own). A new badge is off, and
  another level keeps the switch as it was. `badgesOnProfile()` leaves the hidden ones out on the server, so they
  aren't in the page's data either. Everyone who can open the profile sees the others.
- **A level that went up while its switch is on** is also on `/me/teams`, under Moved up, if members can open the profile ([teams.md](teams.md#team-badges)).
- They keep their badges when they stop being a fellow. Only a fellow can be given one.
- Every picture has an alt text and a description of what the badge means (`badgeInWords()`).
- Pictures are in `public/badges/`. Anyone can open those files, and they don't say who has one.

## Directory (`/directory`)

Everyone who's signed in sees every profile the rule allows, ordered by name,
24 per page. Filters: name (case-insensitive substring), role and cohort. They
are a plain GET form, so the page works without JavaScript. Parameters that do
not parse are dropped rather than producing an error (`lib/profiles/directory-params.ts`).
Someone with no name isn't listed, and a line under the header asks them to add one.

## Avatars

**Storage.** The `AVATARS` R2 binding in `wrangler.jsonc`. Each environment has its
own bucket: `ctp-avatars` is production's, and [deploys.md](deploys.md#cloudflare) says how
to create them. Local `pnpm start` simulates `ctp-avatars-local` with miniflare.

**Upload: `POST /api/me/avatar`** (multipart, field `file`).
- Signed in only. Same-origin `Origin` header required (see below).
- Size: at most 2 MB (2 097 152 bytes). A larger `Content-Length` is refused
  before the body is read (413). The page makes a larger one smaller before it sends it
  (`lib/avatars/shrink.ts`): a JPEG of at most 1024 pixels on the longest side.
- Type: decided by the file's magic bytes (`lib/avatars/validate.ts`), not by the
  name or the browser's declared type. PNG (`89 50 4E 47 0D 0A 1A 0A`), JPEG
  (`FF D8 FF`) and WebP (`RIFF....WEBP`) pass. Anything else, including SVG and
  HTML and a text file named `.png`, is refused with 415.
- The place, the time, the camera and every other note in the file are taken out before
  it's stored (`lib/avatars/strip.ts`). Only which way up it goes stays. The picture isn't
  saved again, so it looks the same. A file that can't be read to the end is refused with 415.
- Key: `<random UUID>.<png|jpg|webp>`, from `crypto.randomUUID()`. It is not
  derived from the user id or the name, so it cannot be guessed.
- Writes the object, then sets `Profile.avatarKey`, then deletes the previous
  object. If the database update fails, the new object is removed.

**Remove: `DELETE /api/me/avatar`.** Clears `avatarKey` and deletes the object.
Idempotent.

**Serve: `GET /api/avatars/[...key]`.**
- Finds the profile by `avatarKey`, applies `canViewProfile` and the owner's
  status (a suspended owner's picture is hidden from everyone except staff),
  then streams the object from R2. Unknown keys, malformed keys, hidden profiles and missing
  objects all answer 404 with `Cache-Control: private, no-store`.
- Success: the stored content type, `X-Content-Type-Options: nosniff`,
  `Content-Security-Policy: default-src 'none'; sandbox`, `Content-Length`, and
  `Cache-Control: private, max-age=0, must-revalidate` with an `ETag` from R2.
  `If-None-Match` gets 304.
- Caching is revalidated on every use, on purpose: a profile's visibility can
  change, and a cached copy would outlive that change. The cost is one database
  lookup per image view.

**Upload UI.** The picker accepts PNG, JPEG and WebP and checks the size in the
browser first, for quick feedback. The server check is the one that counts. The
preview shows before upload, and the header and public profile update after it.

## Staff admin

`/admin` is for `STAFF` only, except `/admin/homework`, which is for homework instructors
([homework.md](homework.md#who-sees-what)). Each page checks the role on the server (signed-out
visitors go to `/sign-in`, other roles get a 403), and so does each invitation route under
`app/api/admin/` (401 when signed out, 403 for other roles). The header link is a convenience, not a guard.

### Invitations (`/admin/invitations`)

- Two pages: this one to create and email invitations, and `/admin/invitations/sent` for the list. `/admin/people` has the open ones that fit a search too,
  because whoever hasn't signed in has no account to find. Only for someone who may invite people.
- **List** all, or filter by status. Status is derived from the timestamps
  (`lib/invitations/status.ts`): accepted, then revoked, then expired, else
  pending. Paginated, 25 per page, newest first.
- **Create** (`POST /api/admin/invitations`): email, GitHub login, or both;
  role; optional cohort and organization; expiry in days (default 14, at most 90).
  The form and the route use the same zod schema. Emails are stored lowercase,
  and a leading `@` is removed from GitHub logins. The route looks a login up on GitHub, stores the account's
  number, and answers with the name there, which the page shows. A login that GitHub doesn't know is refused.
- **Create many from a CSV file** (`POST /api/admin/invitations/import`): up to 500
  addresses, all with the same role, cohort, organization and expiry. The browser
  reads the file (`lib/invitations/csv.ts`) and shows who it found, which lines it
  can't use and how many repeats it left out. It takes the column headed "Email" or
  "Email address", else the first one that mentions email. A file without such a
  heading works too, if it has addresses. Then the server says what would happen to each
  person (`seen: null` in the request), and nothing is saved until staff confirm it. New people get an
  invitation. Someone who has an account gets the role added right away, keeps the roles they have, and joins
  the cohort and organization if one was picked. An open invitation stays as it is. If anything would go differently
  than the preview said, the upload is refused (409). Everything and its audit rows are written together.
- **Email the ones you choose** (`POST /api/admin/invitations/email`): creating
  invitations sends nothing. "Email invitations" lists every open one with an address
  and when it was last emailed, except for people who already have an account. What each person gets is in
  [auth.md](auth.md#invitation-emails). The page sends 20 per request. An address that
  can't get email is skipped and named. A limit or an outage stops the rest, and those
  stay ticked.
- **Sign-in method checks** (`lib/invitations/policy.ts`, built on the sign-in
  policy in `lib/auth/policy.ts`):
  - Blocked (not created): no email and no GitHub login; a magic-link-only role
    (`EPL_PARTNER`) with no email.
  - Warned (created): a GitHub-only role (`FELLOW`, `STAFF`) with an email only,
    which works only through a verified GitHub email that matches; a magic-link-only
    role with a GitHub login, which is never used; a second pending
    invitation for the same email or login.
  - **They have an account:** no invitation is made. The route answers 409 with the account, and the page asks
    whether to add the role to it. If the email and the GitHub login belong to two accounts, it changes neither.
  - The form shows the same checks live. A blocking problem disables submit.
- **Revoke** (`POST /api/admin/invitations/[id]/revoke`): pending invitations
  only, after a confirmation dialog. Expired, accepted and already revoked
  invitations answer 409.
- **Audit.** Every create writes `invitation.created`, and every revoke writes
  `invitation.revoked`, in the same transaction as the change. Every email writes
  `invitation.emailed` once it is sent. Metadata holds the
  role, the target and the expiry. Revoke uses a conditional update, so a
  concurrent accept or revoke makes it fail cleanly.

### People (`/admin/people`)

Every open account, newest first (50 per page), with a search and filters: name, email, roles, status (active or
suspended), cohort names, a link to the public profile where one exists, and one to a fellow's private page. **Closed** (`?show=closed`) has the accounts that
were removed, each with a link to what's kept.

**Filters** (`lib/admin/people-filters.ts` reads them from the address, `people-search.ts` finds the people) all count together:

- Account role, cohort, staff role and permission are for everyone on staff. A permission finds who has it, through a staff role or added.
- Track, team and class are for whoever may open the cohort pages. They go by the semester that's running.
- Router key is for whoever handles keys, and only finds people whose keys they handle. A key that's off or past its last day doesn't count.
- Model backend is for Admins, and for whoever owns one. It goes by what the router says, and finds nobody without its answer.
- `filtersFor()` decides. A filter that isn't theirs isn't on the page, and the page ignores it in the address.

**Several people at once** (`POST /api/admin/people/batch`, `lib/admin/batch.ts`, `lib/ai/batch-backend.ts`): tick people, or take everyone who
matches, and put them on a model backend, in a track or on a team.

- Up to 300 people, 20 for a team and 50 for teaching.
- With `?check=1` it only says who would change and who wouldn't, and why. Saving takes the people that were shown, never a filter.
- Who may change what is the same as for one person, and it's checked for each one. Tracks and teams go through `setTrack()` and
  `setTeamMember()`. A look runs the same function and takes it back.
- **A model backend:** the router moves all keys at once or none, so its limits count for all of them together. Only a person's own keys
  move, also paused ones. A team's key stays.
- After a move, our record (`backend_keys`) gets what the router says about all of the person's keys that aren't off. When the two don't agree,
  the look says that the person changes, and saving once more makes the record.
- Someone who can't change a track or a team doesn't read there who's in it.
- Each person's change has its own entries in the audit log. The note is optional, and goes with each of them.
- **Teaching** makes them an instructor or a TA of one track, or takes that away. It runs `changeTeaching()` for each person.
- Staff roles, permissions, removing accounts and dropping fellows stay one at a time.

Everything that changes about one person is under **Change** in their row. The menu only has what the one who looks may do.

**Remove account** closes an account, after a window that says what goes and what stays ([auth.md](auth.md#removing-an-account)).

**Roles** opens the person's roles to tick (`POST /api/admin/people/roles`, rules in
`lib/admin/role-change.ts`, writes in `lib/admin/roles.ts`):

- It asks once more before someone becomes staff, and before a change that signs them out.
- Everyone keeps at least one role, and EPL Partner doesn't go together with Fellow or Staff.
- Nobody can take the Staff role from themselves. Taking it from someone else first shows what they lose with it ([permissions.md](permissions.md#taking-someone-off-staff)).
- Some accounts are for Admins only to change ([permissions.md](permissions.md)). Everyone else doesn't get these choices.
- If the roles changed since the page was opened, it answers 409 and changes nothing.
- It writes `user.roles_changed` with the old and new roles, and `user.placed` when someone joins a cohort or an
  organization. It counts from the next page they open. A suspended account stays suspended.
- Invitations count only while whoever sent them could still give that role. The Invitations page says which ones don't.

### Fellows (`/fellows`)

Fellows and whoever still has a badge, by name, 50 per page, with a search by name or
GitHub login. **Change** opens a window: pick a badge, then confirm it by name. Nothing is
saved before that.

- `POST /api/admin/badges` makes one change, for staff only. It says what the page
  showed, so a change based on an old page answers 409 and writes nothing.
- Each change writes `badge.given` or `badge.taken_away` to the audit log in the same
  transaction, with who did it, whose badge it is and which one.
- Staff see every badge here, also the ones a fellow doesn't show.

## Same-origin check

State-changing routes (profile, avatar, admin) refuse a request whose `Origin`
header is missing or names another origin (`lib/api/respond.ts`). `SameSite=Lax`
already keeps the session cookie off cross-site POST, PUT and DELETE. The check
is a second layer.

## Tests

| Area | File | Kind |
| --- | --- | --- |
| Visibility rule and its query | `lib/profiles/visibility.test.ts` | unit |
| Profile input rules | `lib/profiles/validation.test.ts` | unit |
| Directory parameters | `lib/profiles/directory-params.test.ts` | unit |
| What each reader gets on the profile, the dashboard and the private page | `lib/people/person-pages-db.test.ts` | integration (local Postgres) |
| Avatar magic bytes, size, keys | `lib/avatars/validate.test.ts` | unit |
| Invitation policy, schema, status | `lib/invitations/*.test.ts` | unit |
| Same-origin check | `lib/api/respond.test.ts` | unit |
| Profile save, creation, directory query | `lib/profiles/profiles.test.ts` | integration (local Postgres) |
| Avatar upload, replace, remove, visibility | `lib/avatars/avatars.test.ts` | integration (local Postgres, in-memory store) |
| Reading a CSV file | `lib/invitations/csv.test.ts` | unit |
| CSV upload, invitation emails and their links | `lib/invitations/invite-many.test.ts` | integration (local Postgres) |
| Invitation create, revoke, audit rows | `lib/invitations/invitations.test.ts` | integration (local Postgres) |

The integration tests run in [a database of their own](data-model.md#the-tests-own-database).
They create their fixtures with a per-run suffix and delete them in `afterAll`. The
[page-error gate](page-error-gate.md) opens these pages in a browser on every build.
