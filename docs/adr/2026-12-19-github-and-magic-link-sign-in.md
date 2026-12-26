# GitHub and magic-link sign-in with Better Auth, roles from invitations

- **Status:** Accepted. The email provider (Resend) is superseded by [Cloudflare Email Service for magic-link email](2026-12-20-cloudflare-email-service-for-magic-links.md). Accounts for guests and recruiters are superseded by [Accounts by invitation only](2026-12-25-accounts-by-invitation-only.md). Accounts are matched by number since [Match GitHub accounts by their number](2026-12-26-github-accounts-by-number.md), and staff can change roles since [A main role on the user, and the others in an array next to it](2026-12-26-several-roles.md). The limits now are in [auth.md](../auth.md). The rest of the sign-in decision stands.
- **Date:** 2026-12-19

## Context

The platform has seven roles (`FELLOW`, `MENTOR`, `ALUMNI`, `STAFF`,
`RECRUITER`, `EPL_PARTNER`, `GUEST`) and people with very different relationships
to the program. Fellows and staff already have GitHub accounts, and their work
(repositories, commits, pull requests) lives there. Recruiters, EPL partners and
demo-night visitors usually do not have a GitHub account, and should not need a
password to see the platform. Nobody should be able to take a role they were
not given.

## Decision

Sign-in uses [Better Auth](https://www.better-auth.com) 1.7.x with two methods:

- **GitHub OAuth** for `FELLOW` and `STAFF`. `MENTOR` and `ALUMNI` may also use it.
- **Magic links by email** for `RECRUITER`, `EPL_PARTNER` and `GUEST`. `MENTOR`
  and `ALUMNI` may also use it.

Roles are set by **invitations** that staff create, matched by verified email
or by GitHub login. The rules:

- An uninvited GitHub sign-in is refused, unless the login is in
  `BOOTSTRAP_STAFF_GITHUB_LOGINS`, which makes the person `STAFF`.
- An uninvited magic-link sign-in creates a `GUEST`.
- A user who already holds a role other than `GUEST` keeps it. A later
  invitation does not change it. Invitations grant the first role only: a
  `GUEST` takes the invited role. Changing an existing role is a follow-up.
- Suspended users cannot sign in, and their existing sessions stop working on
  the next request.

The policy is pure functions in `lib/auth/policy.ts`. It is enforced through
Better Auth hooks in `lib/auth/create-auth.ts` and `lib/auth/hooks.ts`, at magic-link
request and verify, at user creation and account linking, and again at session
creation as the last check. A first grant (role, invitation claim, memberships)
is applied in one transaction after the session is created. If the grant is
refused at that point, the new session is removed and the sign-in is refused.

Evidence in the repo:

- `package.json`: `better-auth` 1.7.31.
- `lib/auth/policy.ts` and `lib/auth/policy.test.ts`: the role and method table.
- `lib/auth/create-auth.ts`: the GitHub provider, the `magicLink` plugin, and
  the `validateUserInfo` and `databaseHooks` wiring.
- `docs/auth.md`: the policy table, configuration, rate limits and threat notes.
- `prisma/schema.prisma`: `Role`, `UserStatus`, `Invitation` and `AuditLog`.

## Consequences

### Positive

- Fellows and staff sign in with the account they already use, and their GitHub
  login is checked against invitations.
- Partners and guests need no GitHub account and no password.
- Staff grant a first role through invitations, and each grant is audited
  (`invitation.accepted`, `user.role_changed`).
- The sign-in rules are tested without a browser: policy tests, hook tests
  against the local database, and the GitHub callback through Better Auth with
  GitHub's endpoints stubbed.
- Magic-link requests are rate limited to 5 per email address and 30 per client
  IP every 15 minutes, which slows mail flooding. The IP check runs first, and
  only when Cloudflare supplies the client IP. The limits are approximate: KV is
  eventually consistent across regions. Without the `AUTH_KV` binding, each
  isolate counts separately. A store error refuses the request.

### Negative

- Two sign-in methods means two paths to test and to explain to users.
- The sign-in page says which method a role uses. A refused magic-link request
  for a fellow-only or staff-only address therefore reveals that the account
  exists. `docs/auth.md` accepts this, and the approximate per-email limit bounds it.
- Magic-link tokens are stored in plain text in the `verifications` table.
  They expire 15 minutes after issue, and an expired link is refused. The row
  may stay in the table until cleanup. Better Auth's default is
  `storeToken: "plain"`.
- Mail needs a provider. Production uses Resend (superseded by
  [Cloudflare Email Service for magic-link email](2026-12-20-cloudflare-email-service-for-magic-links.md): Cloudflare Email
  Service). Without a mailer, magic-link requests fail closed and send nothing.
- Invitations are created in SQL until the profiles step adds an admin screen.
- Only a verified GitHub email counts for matching and linking.

### Follow-ups

- Confirm with staff that `MENTOR` and `ALUMNI` may use either method. `PLAN.md`
  marks this as an assumption, and the code allows both.
- Decide whether magic-link tokens are hashed (`storeToken: "hashed"`).
- Invitation admin and role changes (profiles step). The current known limits
  are listed in `docs/auth.md`, for example a later GitHub login is not
  refreshed.
- Route protection is in `proxy.ts` (no database) and in the page helpers
  `requireUser`, `requireRole` and `requirePlatformUser` in `lib/auth/session.ts`.

## Alternatives considered

- **Auth.js (NextAuth).** A mature library with GitHub and email providers.
  Rejected because Better Auth's plugin model covers the magic-link flow and the
  invitation hooks in one place, and works with the Prisma adapter the schema
  already uses.
- **Clerk or another hosted auth service.** Fast to set up, with its own user
  store and UI. Rejected because roles and invitations would have to be mirrored
  into the platform's own tables, and the sign-in policy would live partly
  outside the repo.
- **Passwords.** Rejected. Partners and guests would need accounts to manage, and
  the platform would own password storage and reset for every visitor, including
  demo-night visitors.
