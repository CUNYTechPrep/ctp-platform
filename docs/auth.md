# Auth and sign-in

Sign-in uses [Better Auth](https://www.better-auth.com) 1.7.x with two methods:
GitHub OAuth, and magic links by email with a code from an authenticator app. Only people staff have invited can sign
in. The invitation gives them a role, and their roles decide the method. This page covers the policy, how it is
enforced, setup for each service, and the threat notes.

## Policy

| Role | GitHub | Magic link | How the role is set |
| --- | --- | --- | --- |
| `FELLOW`, `STAFF` | yes | no | Invitation (GitHub) or bootstrap list (STAFF) |
| `MENTOR`, `ALUMNI` | yes | yes | Invitation |
| `EPL_PARTNER` | no | yes | Invitation |

- **Several roles** ([ADR](adr/2026-12-26-several-roles.md)): a method has to be allowed by every role the person has, so the stricter one wins. EPL Partner doesn't go together with the roles that need GitHub, because no method would be left. For what they can open, any one role is enough.
- **Invitations** match by email (magic link, or GitHub with a verified email) or by GitHub account (GitHub only). An invitation is open until it is accepted, revoked, or expired.
- **Which invitation applies:** `findOpenInvitation` (`lib/auth/store.ts`) takes the
  open invitation (not accepted, not revoked, not expired) that matches the person's
  email or GitHub account, earliest created first. A new invitation for the same person
  on the other field does not replace an older open one, so it applies only once the
  older one is accepted, revoked or expired. The admin form says this when it creates one.
  The link in an invitation email is the exception: it uses the invitation it was made
  for, or none.
- **A GitHub account is matched by its number**, because a login can change and the number never does
  ([ADR](adr/2026-12-26-github-accounts-by-number.md)). When staff type a login, `lib/auth/github-account.ts` looks it up
  and `githubId` keeps the number. An invitation or a place in a section with a number goes by that alone. One without
  a number, from before or from the seed, goes by the login.
- **First grant:** on the sign-in that uses an open invitation, the role is set, the invitation is marked accepted (`acceptedAt`, `acceptedById`), cohort and organization memberships are created, staff roles and tracks that came with it are saved, and audit rows are written. The role change only applies while the stored role is still the one the decision was made on, and the invitation is claimed only while it is still open and unexpired, both in one transaction. If the grant is refused at that point, the sign-in is refused and its new session is removed. A role change also ends the person's other sessions.
- **Uninvited GitHub sign-in** is refused, unless nobody is on staff yet and the login is in `BOOTSTRAP_STAFF_GITHUB_LOGINS` ([below](#bootstrap-staff)).
- **Uninvited magic-link request:** no link is made and no email goes out. The page says the same as for an invited address, so nobody can use it to find out who is invited.
- **An account without a role** (`users.role` is null) counts as signed out everywhere, and can't sign in without an invitation. That's how every new account starts, for the moment between being made and getting its role. Recruiters and guests have no accounts ([ADR](adr/2026-12-26-no-recruiter-or-guest-role.md)).
- A user who already has a role keeps it, and signing in never changes it. Staff add and take away roles on the People page, or add one with a CSV file ([profiles.md](profiles.md#people-adminpeople)).
- **A role change that takes away a way to sign in** ends the person's sessions, because they may have come in that way.
- **Suspended users** (`status = SUSPENDED`) cannot sign in. Their existing sessions stop working on the next request, on our pages and on Better Auth's own paths. Only signing out still works.
- **Closed accounts** (`status = CLOSED`) are the ones staff removed. They are refused before anything else is looked at: by GitHub, by magic link, with an old or a new invitation, and on the bootstrap list. See [Removing an account](#removing-an-account).

The rules are pure functions in `lib/auth/policy.ts`, tested in `lib/auth/policy.test.ts`.

## The code after an email link

Whoever signs in by email also types a code from an authenticator app (TOTP), every time. With GitHub, a second step is up to GitHub and to how that account is set up: we don't ask for one. Why it's ours and not
Better Auth's plugin: [the record](adr/2026-12-29-codes-for-email-sign-ins.md).

- **A link alone opens nothing.** The session it makes has `needsCode`. `loadSession()` and Better Auth's `/get-session` answer as if nobody is signed in, and Better Auth's other paths
  answer 403 `code_needed`, apart from the ways in and signing out. It ends after 15 minutes (`CODE_MINUTES`), for someone who connects an app too, and nothing makes it longer. The page says until when, and then goes to the sign-in
  page with `code_time_over`. `signInEnded()` says so only for a cookie that we signed. Links from the sign-in page and from an invitation go the same way
- **`needsCode` is true unless something says otherwise.** Only a GitHub sign-in and the made-up people say so. Never read a session row yourself: ask `loadSession()`
- **`/sign-in/code`** shows a QR code the first time, and a box for the code every time (`lib/auth/authenticator.ts`). A right code opens the session for the usual week, and that's
  when `core.user.signed_in` is recorded. Accepting an invitation still happens at the link
- **The secret belongs to one session until it's confirmed.** Another session gets a new one, so nobody who saw an earlier QR code can make someone's codes.
  The page then says to delete the old entry in the app (`startedBefore`)
- **Whoever has signed in with GitHub sets the app up first.** Instructors, TAs, mentors and alumni can use both ways (`canUseBoth`). Once a GitHub account is linked, their email link
  opens nothing until an app is connected, and it can't be connected from the link (`needsAppFirst`). They do it on `/me/authenticator`, from their profile, while they're signed in
  (`POST /api/me/authenticator`). The sign-in page says so only after a link was opened, never when one is asked for. GitHub sign-ins ask for no code
- **A new GitHub account isn't added to someone who has an app,** also when the email address is the same. An Admin resets the app first
- **Codes** are 6 digits, for 30 seconds, and the ones just before and after count too. None works twice, and none from before the last one used
- **Ten backup codes,** shown once, and each works once. Leaving the page asks first, and printing it prints only them. There's no button for new ones: a reset gives them
- **Wrong codes:** after five in a row there's a wait of 15 minutes, then 30, and twice as long each time up to a day. A right code or a reset ends it. The wait mostly outlasts the sign-in, so the page says to ask for a new link, and its box is off. A code with digits missing isn't counted, because it can't be right.
  The answer says only which kind of code was wrong. It's counted per person in the
  database, one try after the other
- **What we keep** (`authenticators`, `backup_codes`): the secret, encrypted for that person with a key made from `BETTER_AUTH_SECRET`, and an HMAC of each backup code. A new
  `BETTER_AUTH_SECRET` makes them unreadable, so then every app has to be reset
- **An Admin can reset it** on the People page, with a note (`POST /api/admin/people/authenticator`). That ends the person's sessions, app and backup codes, and writes
  `user.authenticator_reset`. Nobody resets their own. After it, whoever can open the email of someone who never used GitHub here can connect an app, so be sure who's asking
- **There's no "remember this device".** A session lasts a week from the last visit, and a month after signing in at most
- **To try it locally,** ask for a link with `DEV_OUTBOX=1`. Signing in as a made-up person asks for no code

## Removing an account

**Change**, **Remove account** on `/admin/people` (`POST /api/admin/people/remove`, `lib/admin/remove-account.ts`). Who can remove whom: [permissions.md](permissions.md).
Why it works like this: [the record](adr/2026-12-26-staff-close-accounts.md).

1. Every router key that's linked to them is turned off, one after the other. One that's off already counts. When the
   router doesn't confirm one, or isn't set up, it stops there. The account stays open, and the answer names the keys
   that are off. Running it again goes on from there.
2. One transaction closes the account. It takes the same lock as linking a key, so a key that was linked meanwhile is
   found, and the account then stays open. A key that the router was still making is turned off again
   (`lib/ai/create-router-key.ts`).
3. The picture's file is deleted. If that fails, the page says so. Nothing leads to the file by then.

| Goes | Stays |
| --- | --- |
| Sessions, unused sign-in links, the authenticator app and backup codes, the tokens from GitHub | The `users` row, and the `accounts` row that ties it to their GitHub account |
| Profile, picture, badges, attendance, the feedback on their weekly entries with what those said before, the reasons on their excuses, the names on their router keys | Submissions, drafts, hints, excuses without the reason, flags |
| Cohort, section and organization memberships | Token use: `chat_messages`, `drawing_asks`, `log_reads`, `voice_uses`, `hints`, and the tries of their last day (`ai_tries`) |
| Staff roles and permissions, and open invitations to them or from them (revoked) | `router_keys`, `audit_logs` (also what they called a key when they made it), `events` |

- Nobody can remove themselves, and whoever removes someone is locked and checked again in the transaction. So there's
  always an Admin left, also when two people remove each other at once.
- `audit_logs` gets `user.closed`, with the number of keys and the ids of the cohorts, sections and organizations they were
  in, and `invitation.revoked` for each invitation.
- `createInvitation`, the CSV upload, `changeRoles`, `changeBadge`, `linkKey` and `saveSections` all refuse a closed account or leave it out.
- Only staff see their work ([homework.md](homework.md#who-sees-what)), from **Closed** on the People page
  (`/admin/people/closed/[id]`, `lib/admin/closed-account.ts`). The reason for an excuse is gone by then.

**Opening one again** has no button. By hand, set `status` back to `ACTIVE`. They can then sign in with the roles they had, and get
an empty profile. Someone on staff has no staff roles until an Admin picks them. The `user.closed` row says which cohorts, sections and organizations to add them to again. The
profile, picture and badges are gone, and their old keys stay off, so they need new ones.

## Where the policy is enforced

| Entry point | Hook (`lib/auth/create-auth.ts`) | What it refuses |
| --- | --- | --- |
| Magic-link request `POST /api/auth/sign-in/magic-link` | `hooks.before` | With Turnstile on, a request without a good token, before anything is counted (Better Auth's `captcha` plugin). Rate limit (5 per email and 300 per client network per 15 minutes, network only when Cloudflare sets `cf-connecting-ip`). Policy refusals send no email. An uninvited address gets the usual answer and no email. |
| Magic-link verify `GET /api/auth/magic-link/verify` | `hooks.before` | Refusals that appeared after the link was sent (for example a role change). Redirects to the sign-in page with `error=<code>`. The token is not consumed. |
| New user (GitHub or magic link) | `user.validateUserInfo` (`create-user`) | Refused before any user row is written. |
| GitHub account link to an existing user | `user.validateUserInfo` (`link-account`) | Refused before the GitHub account is linked. |
| GitHub sign-in to a linked account | `user.validateUserInfo` (`sign-in`) | Refused with the fresh GitHub profile. |
| Setting up the app `POST /api/me/authenticator` | `connectApp` (`lib/auth/authenticator.ts`) | A role that doesn't have both ways, a wrong code, an app that's connected already, a session that ended. |
| The code `POST /api/sign-in/code` | `enterCode` (`lib/auth/authenticator.ts`) | A wrong, used or late code, too many tries, a session that ended, someone who was suspended meanwhile. |
| Better Auth's other paths under `/api/auth` (sessions, linked accounts, tokens…) | `hooks.before`, and `hooks.after` for `/get-session` | Suspended users get a 403, and `/get-session` answers `null`. The paths that stay open are in `OPEN_WHEN_SUSPENDED`. |
| Any session creation | `databaseHooks.session.create.before` | Last check: suspended and closed users, method not allowed for the role, uninvited GitHub logins. After an email link, the session waits for a code. |
| Successful sign-in | `databaseHooks.session.create.after` | Applies the grant: sets the role, accepts the invitation, memberships, audit rows. |
| Client writes to `githubLogin` | `databaseHooks.user.update.before` | Refused unless the write comes from the GitHub callback. |

`screenMagicLinkRequest`, `validateUserInfoHook`, `screenSessionCreate` and
`applySignInGrant` in `lib/auth/hooks.ts` hold the logic. They take their
dependencies as arguments, so tests can call them with a simulated GitHub
profile against the local database (`lib/auth/sign-in.test.ts`). The GitHub
callback is also exercised end to end through Better Auth's own route, with
GitHub's endpoints stubbed (`lib/auth/github-callback.test.ts`).

Sign-in refusals are returned with fixed copy from `lib/auth/policy.ts`. The
sign-in page maps the `error` query parameter to that copy through
`lib/auth/messages.ts`. It never displays the raw parameter or the provider's
`error_description`.

## Invitations

Staff create and revoke invitations at `/admin/invitations` (see
[profiles.md](profiles.md#staff-admin)). The rules below hold for any
invitation, however it was created, and the database enforces them:

- At least one of `email` and `githubLogin` (CHECK constraint). Store both lowercase.
- `githubId` is the number of the account that had the login when the invitation was made. When GitHub doesn't know the
  login or doesn't answer, no invitation is made.
- `expiresAt` is required. Set `revokedAt` to revoke.
- It works only while whoever sent it could still give that role ([permissions.md](permissions.md)). Another open one for the same person still counts.
- `cohortId` and `organizationId` are optional. They create memberships when the invitation is accepted. An EPL partner's invitation can't have a cohort ([cohorts.md](cohorts.md)).

### Invitation emails

Creating an invitation sends nothing. Staff choose who gets an email, on the same
page (`lib/invitations/send.ts`).

- **Mentors, alumni and EPL partners** get their own link, `/invite?link=<id>-<signature>`.
  It opens a page with a **Sign in** button. The button posts to `/api/invite`, which
  makes a one-minute magic-link token and sends the browser to Better Auth's verify
  route, so every check above still runs. The token ends in the invitation's id, so a
  sign-in can't use another invitation for the same person.
- **Fellows and staff** get a link to the sign-in page, and the GitHub account to use.
- The link works while the invitation is open and the person has no account: until the
  first sign-in, a revoke or the end date. It isn't stored. The signature is an HMAC of the invitation's id with
  `BETTER_AUTH_SECRET` (`lib/invitations/link.ts`), so a new secret ends every link.
- Opening the link changes nothing, so a mail scanner that opens it can't use it up.
- Each email writes an `invitation.emailed` audit row, which is also where the page's
  "emailed" dates come from.

Accepted invitations stay in the table with `acceptedAt` and `acceptedById`.
Audit rows: `invitation.accepted` (target `invitation`) and `user.role_changed`
(target `user`, metadata `from`, `to`, `source`, `method`). Sign-ins are not
audited.

## Bootstrap staff

`BOOTSTRAP_STAFF_GITHUB_LOGINS` is a comma-separated list of GitHub logins,
case-insensitive. A listed login that signs in with GitHub and has no open
invitation becomes `STAFF`, but only while nobody on staff can sign in. As soon as
an active staff account is linked to GitHub, the list lets nobody in, and staff
invite each other. So sign in yourself right after the first deploy, then empty
the list. Made-up staff from the seed don't count, because they have no GitHub. Whoever comes in this way is an
Admin and on the staff of both tracks. If staff can sign in but nobody is an Admin, see [permissions.md](permissions.md#when-theres-no-admin).

## Configuration

| Variable | Required | Notes |
| --- | --- | --- |
| `BETTER_AUTH_SECRET` | yes | At least 32 characters. `openssl rand -base64 48`. |
| `BETTER_AUTH_URL` | yes | Public origin, no path. Local: `http://localhost:8787` (`pnpm start`). |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | for GitHub | Without both, GitHub sign-in is not offered. |
| `BOOTSTRAP_STAFF_GITHUB_LOGINS` | no | See above. |
| `EMAIL_FROM` | production | Sender for magic links, `no-reply@example.org` or `CUNY Tech Prep <no-reply@example.org>`. Setting it turns on sending through the `EMAIL` binding. |
| `EMAIL` (binding) | production | `send_email` binding in `wrangler.jsonc`. Required when `EMAIL_FROM` is set. |
| `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | production | The check on the email form ([below](#cloudflare-turnstile-the-check-on-the-email-form)). Without both, the form works with no check. |
| `DEV_OUTBOX` | development | `1` logs sign-in links and enables the dev outbox. Must not be set with `EMAIL_FROM`. |

The app fails with a message that names the variable (never its value) when a
required setting is missing. Without a mailer, magic-link requests fail
closed and send nothing.

Local values go in `.dev.vars` (copied to `dist/server/.dev.vars` by
`pnpm build`, so rebuild after changing it). `.env.example` and
`.dev.vars.example` list every key on this page.

## GitHub OAuth app

1. GitHub: Settings, Developer settings, OAuth Apps, New OAuth App.
2. Homepage URL: `BETTER_AUTH_URL`.
3. Authorization callback URL: `<BETTER_AUTH_URL>/api/auth/callback/github`.
   Local: `http://localhost:8787/api/auth/callback/github`.
4. Copy the client ID and generate a client secret into `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET`.

The app asks for the `read:user` and `user:email` scopes. Only a verified
GitHub email is used for invitation matching and account linking.

## Cloudflare Email Service (magic-link email)

Magic links are sent with the `EMAIL` `send_email` binding
([Cloudflare Email Service for magic-link email](adr/2026-12-20-cloudflare-email-service-for-magic-links.md)). The binding
is in `wrangler.jsonc`. The app sends through it only when `EMAIL_FROM` is set.

### Account setup (once, in the Cloudflare dashboard)

1. Put the account on **Workers Paid**. On Workers Free, Email Service only
   sends to verified destination addresses, so most people would get no link.
   Workers Paid includes 3,000 emails a month, then $0.35 per 1,000.
2. Before onboarding, check the domain's DMARC record (`_dmarc.<domain>`).
   Cloudflare adds one with `p=reject` **only if the domain has none**, and a
   Worker rollback does not undo DNS. If the domain also carries staff mail (for
   example Google Workspace) and has no DMARC record, either:
   - add your own DMARC record first with `p=none` and a report address, read
     the reports for a week or two, and confirm every sender is *aligned* (its
     DKIM signing domain or its SPF return-path domain matches the visible From
     domain; passing SPF or DKIM for some other domain is not enough), or
   - send magic links from a separate subdomain (for example
     `mail.<domain>`) so the staff domain's policy is left alone.
3. Onboard the sending domain: Compute, Email Service, Email Sending, Onboard
   Domain, then pick the domain (its DNS is on Cloudflare). Review the records
   before you select Done: MX, SPF and DKIM on `cf-bounce.<domain>`, plus DMARC
   if there was none. Wait until the domain shows as ready.
4. Set `EMAIL_FROM` on the Worker to an address on that domain, for example
   `wrangler secret put EMAIL_FROM --env production` with
   `CUNY Tech Prep <no-reply@example.org>`. Staging and production each list
   the `EMAIL` binding in `wrangler.jsonc`, because environments don't inherit
   bindings. With `EMAIL_FROM` set and no binding, the auth config refuses to
   start.
5. Run **Deploy to production** in GitHub Actions ([deploys.md](deploys.md)). The
   binding is created from `wrangler.jsonc`.
6. Request a sign-in link for an outside mailbox (not one on the sending domain)
   and check that it arrives and is not in spam.
7. Only after that works, delete any old `RESEND_API_KEY` secret. Nothing in
   this version reads it, so leaving it until then keeps a rollback to the
   Resend version possible.

### Limits

New accounts start with a daily sending quota that Cloudflare does not publish,
and per-zone burst limits apply. Before you email many invitations at once, request a higher limit in
the dashboard (Manage account, Limits, Request increase, Email Service). Ask
early: Cloudflare gives no timeline.

When a send fails, the sign-in page shows a fixed message by cause:

| Cloudflare code | Page message (code) |
| --- | --- |
| `E_DAILY_LIMIT_EXCEEDED` | Daily limit used up, ask staff (`email_daily_limit`, 503) |
| `E_RATE_LIMIT_EXCEEDED` | Busy, wait a minute (`email_busy`, 429) |
| `E_RECIPIENT_SUPPRESSED`, `E_DELIVERY_FAILED` | Check the address or use another (`email_undeliverable`, 400) |
| anything else | Could not send, try again or ask staff (`email_unavailable`, 503) |

The server log has the cause and Cloudflare's code (`auth: magic-link email not
sent: ...`), never the address or the link. Sender, domain and plan problems
(`E_SENDER_*`, `E_RECIPIENT_PLAN_RESTRICTED`, `E_RECIPIENT_NOT_ALLOWED`,
`E_ACCOUNT_SUSPENDED`) show the generic message to the person signing in; fix them in the
dashboard.

### Local development

`wrangler dev` simulates the binding: it logs messages and delivers nothing.
Use `DEV_OUTBOX=1` (the default in `.dev.vars.example`) and leave `EMAIL_FROM`
empty. To send real mail from `wrangler dev`, set `"remote": true` on the
binding and set `EMAIL_FROM` without `DEV_OUTBOX`; it then sends to real
recipients, so use test addresses.

## Cloudflare Turnstile (the check on the email form)

Someone who asks for a sign-in link has to be a person ([ADR](adr/2026-12-26-turnstile-on-email-sign-in.md)).
Cloudflare decides that in the browser, mostly without showing anything. The page sends its token along, and the
server asks Cloudflare whether it's good. It's off until both keys are set, and GitHub sign-in never needs it.

For each environment, once:

1. In the Cloudflare dashboard, open **Turnstile** and press **Add widget**.
2. Add the hostname of that environment, without `https://`. Pick **Managed**, and leave pre-clearance off.
3. Set both keys. The check starts when the second one is there:

   ```bash
   pnpm exec wrangler secret put TURNSTILE_SITE_KEY --env staging
   pnpm exec wrangler secret put TURNSTILE_SECRET_KEY --env staging
   ```

4. Ask for a sign-in link in a private window.

- A hostname counts for its subdomains too.
- To turn the check off, delete `TURNSTILE_SITE_KEY` with `wrangler secret delete`.
- When Cloudflare doesn't answer, no link goes out and the page says to try again.
- Locally, Cloudflare's [test keys](https://developers.cloudflare.com/turnstile/troubleshooting/testing/) always pass. They're in `.env.example`.

## KV (rate limits and dev outbox)

`AUTH_KV` is bound in `wrangler.jsonc` with a placeholder id, which works for
`wrangler dev`. Staging and production each have their own namespace, and its id goes
under `env.staging` or `env.production` before the first deploy
([deploys.md](deploys.md#cloudflare)). The one at the top level stays a placeholder.

KV is eventually consistent. Limits are approximate across regions, which is
acceptable for abuse control. Without the binding the limits use memory in each
isolate, and the app logs a warning once.

## Dev outbox

With `DEV_OUTBOX=1` in `.dev.vars`:

- Each magic link is logged to the server console (`[dev-mail] ...`).
- The last message per address is kept in KV for one hour.
- `GET /api/dev/outbox?email=<address>` returns it as JSON. Without the flag, the route answers 404.

The outbox returns live sign-in links to anyone who can reach the route. The
config refuses `DEV_OUTBOX=1` together with `EMAIL_FROM`, but do not set it
on a deployed Worker in any case.

## Signing in as a made-up person

Fellows, TAs and instructors sign in with GitHub, which needs an OAuth app. So
`pnpm local` ([local.md](local.md)) shows four made-up people on the sign-in page and on `/` when signed out, and
`POST /api/dev/sign-in` signs you in as one of them.

It can't be on for a deployed Worker. `localSignInOn` in
`lib/auth/local-sign-in.ts` needs all of these, and the route answers 404 without them:

- `LOCAL_SIGN_IN` is 1. Only `pnpm local` sets it, for that run.
- `DATABASE_URL` is on the same computer. A deployed Worker can't reach such a database.
- `BETTER_AUTH_URL` is this computer or a Codespace.
- There's no `RESEND_API_KEY`, and no `AI` or `VECTORIZE` binding. Staging and
  production have those.

The page-error gate checks the 404 in every build.

### On staging

To build and test what someone else sees, whoever signed in to staging with GitHub can be one of the same made-up people for 8 hours, an Admin and an instructor
included ([ADR](adr/2026-12-29-made-up-people-for-everyone.md)). The link is on their dashboard, and `/staging/people` has the list.

- **Nobody real is in there.** Staging's own database has the names and emails of whoever signed in to try it. So the whole request of a made-up person goes to a second
  database, `<name>_samples`, with only the seed's people. The switch is in `readRuntimeEnv()` and `withDb()`, so no page has to think of it
- **Nothing goes out.** Their settings are a short list in `samplesEnv` (`lib/staging/samples.ts`): no email, Slack, GitHub or file storage. A new setting isn't in it
  until someone adds it, so think about who it reaches first
- **AI and router keys go to the test router**, the Worker `ctp-sample-router`, which answers with sample text and has keys of its own. A made-up person gets staging's
  `CLASSROOM_ROUTER_` settings only when every address in them is that Worker, on staging's own account. With any other address they get none, and the pages say it isn't set up
- **Only who signed in with GitHub**, staff included (`mayBeSample`). EPL partners use an email link, so they can't, and neither can a dropped fellow. The route checks their own session each time they pick someone. Their own session stays as it was, and **Be yourself again** or signing out brings it back
- **Each pick is in staging's own audit log** (`user.sample_picked`), with who it was and which made-up person they picked. Without that entry they don't get the cookie. The made-up people's copy has a log of its own, with only the made-up names
- **Never on production.** `samplesOn` needs the name of the staging Worker, its address, and `SAMPLE_PEOPLE`, which is in `wrangler.jsonc` for staging alone. A test checks that
- Everyone shares this copy, so one can see what another typed. The deploy to staging migrates it and seeds it again (`pnpm db:samples`)
- Never read settings from `cloudflare:workers` or `process.env` yourself, and don't keep an answer in memory for the next request without saying whose settings it came from

## Where signing in ends

On your dashboard, `/me`. That's `AFTER_SIGN_IN` in `lib/auth/redirect.ts`, the one place to change it. Set it to
`OWN_PROFILE` to end on the profile: `/people/me` sends each person to theirs, because the address isn't known before
they're signed in. The page-error gate's entry for `/sign-in` and a test in `redirect.test.ts` say it too. There's no home page: `/` shows the sign-in, and sends whoever is signed in to the same place. With `?next=` on `/sign-in`, they go to that page instead.

## Route protection

- Signed out, `/` is the sign-in choices, and the header has no links to other pages.
- `proxy.ts` redirects requests to `/me`, `/admin`, `/directory`, `/docs` and `/dev-help` without a session cookie to `/sign-in?next=...`. This layer does not query the database. `/people/[id]` and `/api/avatars/*` are public routes: they apply the profile visibility rule instead (see [profiles.md](profiles.md#visibility)).
- `lib/auth/session.ts` checks the session again in each page:
  - `requireUser(next)`: redirects to `/sign-in?next=...` when signed out.
  - `requireRole(next, ...roles)`: `forbidden()` (403) for the wrong role. Any one of the person's roles is enough.
  - `requireRunnerPages(next)` (`lib/auth/program.ts`): not found unless the platform runs on your own computer, and there a 403 for anyone who isn't a fellow, staff, or a TA or an instructor now. Only the code runner's own pages use it. [Docs](help-pages.md#docs) are for everyone who's signed in, so they use `requireUser(next)`.
  - `runsLocally()` (`lib/auth/sign-in-options.ts`): whether the app and its database are both on this computer, or in your Codespace. It reads only the app's settings, never a header of a request. It doesn't need `LOCAL_SIGN_IN`, and it opens no sign-in: `localSignInOn()` still asks for both.
  - `withViewer(fn)`: one database client for a page that also needs the viewer.
- `getSession()` is memoised per request with React `cache()`, so the layout and the page share one lookup and one database client.

The header user menu (`components/ctp/user-menu.tsx`) shows the Admin link to
`STAFF` only. Hiding a link is not a guard, and the pages and route handlers do
the real check. Admin route handlers answer 401 when signed out and 403 for
other roles.

## Threat notes

- **Open redirect.** `?next=` and callback URLs must be same-origin paths
  (`lib/auth/redirect.ts`): one leading `/`, no `//` or `/\`, no control
  characters. With anything else, signing in ends on your dashboard. Better Auth also rejects any
  `callbackURL` outside the trusted origins (`INVALID_CALLBACK_URL`).
- **CSRF.** Better Auth checks the `Origin` of state-changing requests
  (`INVALID_ORIGIN` for a cross-origin POST). The GitHub flow also uses Better
  Auth's OAuth state.
- **Enumeration.** A magic-link request for an address that is fellow-only,
  staff-only, suspended or closed is refused with the reason, and the message says
  which sign-in method the role uses. An address with no invitation, or any role
  that allows magic links, gets the same "check your email" page. (An invited address
  takes a little longer to answer, because an email goes out. While email is failing it
  gets an error, which an uninvited one doesn't, so that someone who was invited knows to
  try later.) So the
  refusal reveals that an account (or invitation) exists with a GitHub-only role
  or is suspended or closed. We accept that: the sign-in page must tell a fellow to use
  GitHub, and the per-email rate limit bounds how fast an address can be probed.
  The rate limiter counts refused requests too.
- **Rate limits.** 5 magic-link requests per email per 15 minutes, and 300 per
  client network per 15 minutes. A network is an IPv4 address or an IPv6 `/64`
  (`networkOf` in `lib/auth/rate-limit.ts`). That limit only applies when Cloudflare sets
  `cf-connecting-ip` (production), and it is generous because people at one
  venue or campus share its network. The 15 minutes start with the first request and
  don't move, so people who keep coming can't hold a limit shut. The 6th request for
  an address gets HTTP 429 (`rate_limited`). KV takes about one write a second for a
  key, so a count that can't be saved is tried again for about three seconds. After
  that the page says to wait a few seconds (`sign_in_busy`, 429). Better Auth's built-in limiter is off, because it stores counts
  per isolate.
- **Invitation links** bring whoever has them to the code, as the invited person. The first one to use it connects their app. They work for as long as
  the invitation is open (14 days unless staff choose otherwise, at most 90). The email
  asks people not to forward it, the page names the address it signs in, and revoking
  the invitation ends the link. Routes never return a link to staff.
- **Magic-link tokens** are valid for 15 minutes and for one use. They are stored
  in the `verifications` table in plain text (Better Auth's default `storeToken:
  "plain"`), until they are used or expire. Switching to `storeToken: "hashed"`
  is a follow-up.
- **The link in the email** opens `/sign-in/confirm`, a page with a Continue button, because mail
  systems open links to check them and Better Auth's own address uses a link up when it's
  opened. The button sends a form to `POST /api/sign-in-link`, which asks Better Auth
  (`lib/auth/sign-in-link.ts`). A mail system that also presses buttons would still use it up.
- **GitHub emails.** A GitHub email counts for invitation matching and linking
  only when GitHub reports it as verified. Linking also needs a verified local
  email. An existing user with an unverified email cannot be linked by GitHub
  sign-in.
- **Account linking.** A GitHub sign-in can link to an existing account with the
  same verified email. The policy then applies to that account's role: one without a role
  cannot link GitHub without an invitation.
- **`githubLogin` writes.** Better Auth only persists provider profile fields
  marked `input: true`, so `githubLogin` is `input: true`. The update hook
  refuses any write that does not come from `/callback/*`, so a client cannot
  claim another person's login.
- **Names.** Only GitHub sign-in and `PUT /api/me/profile` set a name, and both go
  through `lib/profiles/name.ts`. Better Auth's `/update-user` is off, and a name
  sent with a request for a link is dropped, because anyone can ask for a link to any address.
- **Session cookies.** Better Auth sessions live in the database
  (`storeSessionInDatabase` default). They are `HttpOnly`, `SameSite=Lax`, and
  `Secure` on HTTPS.
- **How long a sign-in lasts:** a week after someone's last visit, and a month after signing in at most (`lib/auth/session-length.ts`).
  A page can't set a cookie, so `loadSession()` never moves the end. Once a day, also in a tab that stays open,
  the layout has the browser ask `/api/auth/get-session` (`components/ctp/keep-signed-in.tsx`), which moves it in the database and in the cookie. A made-up person's session on staging has a fixed end.
- **Secrets.** `BETTER_AUTH_SECRET` signs cookies and tokens; `DEV_OUTBOX` is
  the only switch that shows tokens; provider and mail errors never include
  response bodies or keys.

## Known limits

- `githubLogin` is written when a GitHub account is created or linked (with
  `updateUserInfoOnLink`). Later GitHub sign-ins do not refresh it, so a changed
  GitHub login is not picked up. Invitations and sections with an account's number still match.
- Linking GitHub also overwrites the name and avatar from GitHub, once, at link time. A blank GitHub name is ignored. A profile editor that was open at the time has to be reloaded before it can save.
- An invitation from before someone had their account is not applied to it. Staff add
  the role to the account instead.
- If two sign-ins race to accept one invitation, or to grant one person a role, one
  wins. The other's grant rolls back, and the policy is decided again on the
  current state. A role granted by the winner is kept, and the other invitation stays open.
- A refused page (403) shows the browser's own "Failed to load resource" entry
  in the console. The app logs nothing for it.
