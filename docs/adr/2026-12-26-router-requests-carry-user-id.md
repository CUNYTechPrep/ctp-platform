# Requests to the router say who they're for, with a user id

- **Status:** Proposed
- **Date:** 2026-12-26

## Context

The classroom router keeps a record of each request: when it was, the model, the tokens and the cost. All
homework help goes through the platform's one key, so in that record everyone looks the same. The platform
counts its own tokens, but it misses answers that got lost on the way, and it doesn't know about people's own keys.
Until now nothing about an account left the platform.

## Decision

- Each request for homework help has the header `x-on-behalf-of` with the user id of whoever is signed in.
- When staff create a key, the router gets the person's user id with it, as `on_behalf_of`, and uses it for every request
  with that key.
- It's only the id. A name, an email or a login never goes along.
- The id is for the router's record. It isn't in a message, and it never goes to Claude or another provider.
- Only the platform's key can say who a request is for. The router ignores the header with any other key, so
  nobody can put their use on someone else.
- Nobody behind a request means no id. It's never guessed.
- `getRouter` takes the id as its first argument, so new code has to say who it's for.

## Consequences

### Positive

- One record can answer who used what, for homework help and for people's own keys.
- The router has no list of people. Only someone who can read the platform's database can tell whose an id is.

### Negative

- The router's record is now about people, through an id. Removing an account has to keep that in mind.
- A key linked to someone after it was made has nobody in the router's record.
- The router has to keep its side: no passing on, and no header from other keys.

## Alternatives considered

- **A name or an email.** Easier to read, but it puts personal data in one more place.
- **A new random id for each person.** It says less by itself, but we'd need a table for it, and staff could
  still look it up.
- **OpenAI's `user` field in the body.** It's made for this, but a router can pass the body on to the provider.
- **A router key for each fellow's homework.** No header, but a secret for everyone, kept by the platform.
