# Permissions

What someone may do on the platform beyond what every member can. `lib/permissions.ts` has the list, and which roles have
which of them. Why it works like this: [the record](adr/2026-12-26-permissions-under-roles.md).

| Permission | What it opens |
| --- | --- |
| `admin.open` | Open the admin pages |
| `people.view` | See everyone with an account |
| `people.invite` | Invite people, and revoke invitations |
| `people.roles` | Change people's roles |
| `people.remove` | Remove an account |
| `people.closed` | Read what's kept of a removed account |
| `profiles.all` | See every profile, also private ones |
| `badges.give` | Give and take away badges |
| `help.view` | See what AI help a fellow used |
| `tokens.view` | See what the platform and every key used |
| `keys.manage` | Create, link and stop router keys, and set the limits of one |
| `router.limits` | Set the limits for every router key |
| `router.accounts` | Look after the accounts that pay for the models |
| `audit.view` | Read the audit log |

Staff have all of them, and no other role has any.

## Checking one

- **A page:** `await requirePermission("/admin/badges", "badges.give")`. Signed-out visitors go to the sign-in page, and everyone else gets a 403
- **A route:** `withPermission(request, "badges.give", async ({ db, actorId }) => ...)` in `lib/admin/staff-request.ts`. It also checks that the request came from our own pages
- **Anywhere else:** `can(user, "badges.give")`, for example to leave out a button. Hiding a button is never the check
- **A change to someone else's account:** `lockFor(tx, "people.roles", actorId, ids)` looks again inside the transaction, because someone may have just lost it

Never ask for the Staff role itself. `lib/permissions.test.ts` fails for an admin page or route without a permission, and for code
that looks for `"STAFF"` to decide what someone may do.

## Adding one

1. Add a line to `PERMISSIONS`, with words that staff understand, and to the table here.
2. Say which roles have it in `OF_ROLE`.
3. Add who can open the page to `scripts/page-gate/expectations.mjs`.

## What this isn't for

- **Homework** goes by section: fellow, TA or instructor ([homework.md](homework.md#who-sees-what)). The homework pages under `/admin` and publishing use that. Importing problems has a token of its own
- **A partner's account** goes by who staff picked as its owner ([ai.md](ai.md))
