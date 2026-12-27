# Staff create the router's keys on the platform, with a token that can only do that

- **Status:** Accepted. A lost or leaked key can be turned off without the admin token since [Staff pause router keys and turn them off on the platform, and no key is deleted](2026-12-26-staff-pause-router-keys.md).
- **Date:** 2026-12-26

## Context

Fellows need keys of the classroom router: one for Claude Code, and often one for the other models, to
try things on their own computer. Making one took the router's admin token and a command, and then
linking the key to the fellow by hand. That token can also read, reset and delete everything, so it
shouldn't be on a public website. `code_keys` had room for one key for each fellow.

## Decision

- The router gets one more token, `ADMIN_CREATE_TOKEN`. It creates ordinary keys, for `code` alone or
  for models without `code`, and nothing else. The router checks this, not only our form. The platform
  has the token as `CLASSROOM_ROUTER_CREATE_TOKEN`.
- No key opens the router's `/admin` addresses, so a key can't make another key.
- Only `STAFF` can create a key. The server checks it. TAs and instructors can't.
- A key is for a fellow, for staff, or for whoever is a TA or an instructor now, who may want to try
  things. Alumni, mentors and partners can't get one by that role alone. The server checks this too.
- Staff see the key once. The platform doesn't save or log it.
- `router_keys` replaces `code_keys`. Each key has a UUID of ours, the router's id, a kind and one
  person, and a person can have more than one. The UUID is only for us: the router's API stays as it
  was, and a request has the key and nothing more.
- A key can have a last day, and the form starts with the next May 15, when a cohort is over. The router
  refuses the key after it, so an old key stops without anybody deleting it.
- If linking a new key fails, staff still get it, because nobody can ask for it again.

## Consequences

### Positive

- One step in place of three, and nobody needs the admin token for it.
- Teams can have keys later without a new kind of id.

### Negative

- With a leaked create token, somebody could make keys, and each has the router's limits to spend. The
  new keys show up as not linked. To stop it, change the token in the router and delete those keys.
- Somebody with two Claude Code keys has two budgets.
- The platform can't delete keys, so a lost key still takes the admin token.
- `code_keys` stays until a later migration, because the old code reads it until the next deploy.

## Alternatives considered

- **The admin token on the platform.** No change in the router, but a leak would open everything.
- **Fellows create their own key.** Less work for staff, but it's harder to see who has one, and why.
- **The router uses our UUIDs.** One id in place of two, but every key it has would need a new one.
