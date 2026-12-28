# Staff say which models each person and team may use

- **Status:** Proposed
- **Date:** 2026-12-27

## Context

A key was for Claude Code, or for every other model at once. A team that builds nothing with speech had a key that could speak,
and paid voices are easy to spend. Someone who wanted a key for two models only couldn't make one.

## Decision

- A person and a team each have a list of models they may use. It's in our database (`model_grants`), because the router knows no
  people. A key's own list is in the router, which enforces it.
- Everyone starts with Claude Code, Text and Summaries, and a team with the last two. The rest is given. Staff start with everything,
  because they hand it out.
- A new key is for any of those models. The server checks the list again, in the transaction that writes down the request.
- Staff change single models, for one or many at once, and never set the whole list. So two people who change different things
  don't undo each other, and people with different lists keep the rest of theirs.
- Taking a model away takes it off the keys first. Only when the router confirmed that do we save it. A key can then never do more than what
  staff see, apart from keys from before this.
- Changes for the same person or team take turns, with a row in `model_changes`. The router takes a key's whole list, so two at once could
  put back what the other one took.
- Those keep what they have, and staff see which ones they are. Nobody's project stops because of this change.
- The router gets one more token, `ADMIN_SCOPES_TOKEN`, which can only change what a key works for. The platform has it as
  `CLASSROOM_ROUTER_SCOPES_TOKEN`, and only ever sends a shorter list.

## Consequences

### Positive

- A key that gets out can do less.
- A model that costs a lot is only with the people who need it.

### Negative

- Whoever needs another model has to ask, and then make a new key.
- A model that the router gets later has to be added to `lib/ai/models.ts` too.

### Neutral

- A key for a project of an EPL partner gets its models from the partner and not from this list. That's a list for each project, next to
  this one: another owner of a row in `model_grants`. It waits for the router.

## Alternatives considered

- **A role or a track decides.** Two teams in one track build different things.
- **The router keeps the list.** It would need to know people and teams, and it only knows keys.
- **Give the model to the keys they have.** Then a key that's out somewhere gets more than whoever made it expected.
