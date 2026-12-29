# Staff manage the router's accounts, and EPL partners own the ones they pay for

- **Status:** Proposed
- **Date:** 2026-12-26
- **Changed since:** what a partner sees of the use, by [Partners see the whole total of their account](2026-12-29-partners-see-the-whole-total.md)

## Context

The classroom router can use several Anthropic accounts, each with a monthly limit. Some are paid for by EPL
partners, who need to know who uses their account. The limits of all keys together could be higher than what an
account has, and nobody would see it before it ran out.

## Decision

- Staff manage the accounts on `/admin/tokens/backends`. The router keeps the names, limits and amounts, and enforces
  them. The platform has no copy, and never an Anthropic key.
- The router gets one more token, `ADMIN_BACKENDS_TOKEN`, that can only read and change the accounts. The platform has it as
  `CLASSROOM_ROUTER_BACKENDS_TOKEN`.
- Every change that all keys together count for is first checked by the router, and shown before it's saved. What doesn't
  fit can't be saved, also not by staff.
- An account's owners are in our database (`backend_owners`), because the router knows no people. Only EPL partners can be one.
  Someone stops being one in the same transaction that takes the role away or closes their account, and when staff say that no partner pays
  for the account anymore. On every read the role, the account's status and what the router says are checked too.
- `backend_keys` has from when to when someone's key used an account. The audit log has it too, but that's for staff only, and
  an owner's page must never depend on what's in there.
- An owner sees their account's limits, which fellows use it, and the days on which CTP added and removed them. Of its use they see
  the share of the monthly limit in steps of 10%, worked out once a day and kept for that day (`backend_shares`), and for a month
  that's over the total in whole dollars. Both only for a month in which at least five fellows used the account. The rounding and
  that rule are on the server, so an exact number of this month never goes to the page. What one fellow spends isn't shown.
- The fellows on such an account are told that the partner sees their name and may see how much is used.
- An owner can set only their own monthly limit. A lower one is always saved, also when the keys could use more, because it's
  their money. Then they're asked to contact CTP, and staff see how far over it is.
- Which key is the platform's own is a choice of staff (`platform_key`), and not in the code or the settings. It never uses an account
  that a partner pays for. It can't be paused, turned off or given to someone while it's the platform's.

## Consequences

### Positive

- An account can't be promised to more keys than it can pay for.
- A partner who leaves loses access with the role, and nobody has to remember the owners' list. If they come back, staff add them again.

### Negative

- A change in the router itself has no date in `backend_keys`.
- An owner with fewer than five fellows sees no numbers, and a new limit shows in the share only on the next day.
- An owner's page and every change ask the router first, so they need it to answer.
- One more secret to set and to keep safe.

## Alternatives considered

- **Keep the accounts in our database.** Then the router would have to ask us on every request, and two places could disagree.
- **Let the owners' list follow the partner's organization.** Not everyone at an organization should see who uses the account.
- **Build the owner's history from the audit log.** One wrong filter would show a partner things that are for staff only.
