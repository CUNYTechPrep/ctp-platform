# Partners bring their own AI key, and it goes past the platform

- **Status:** Proposed
- **Date:** 2026-12-29
- **Changed since:** what a partner sees of the use, by [Partners see the whole total of their account](2026-12-29-partners-see-the-whole-total.md)

## Context

An EPL partner wants the fellows on their project to use the partner's own AI account, with models that the partner picks. Until
now staff had to put each account in the router by hand, and only Anthropic's. A partner can be at any provider.

The platform's code is public and many people change it. A partner's key is worth money, so it should be in as few places as
possible.

## Decision

- The key goes from the partner's browser straight to the classroom router. The platform asks the router for a ticket, for one
  use, and gives that to the browser. It never has the key, and there's no table for these backends: the router has them.
- Any endpoint in Anthropic's or OpenAI's format can be used. Prompts go to it, so an Admin approves an address that isn't one of
  the three we know.
- The models are the ones the endpoint says it has. The partner picks from those, or types a name.
- A model that a partner offers counts as given to the fellows on that partner's teams. It isn't in `model_grants`, and staff can take it away.
- A fellow makes a separate key for each of these backends. It's never for CTP's models too, and it's turned off when they leave the team.
- Limits and use are in tokens, because we don't know what a partner pays.
- A partner sees who has a key and since when, and a rounded total when at least five fellows have one.

## Consequences

### Positive

- Something that goes wrong in the platform can't give away a partner's key.
- A partner sets it up alone, with any provider that has one of the two formats.
- Work for one partner is never paid by another account, or read by another partner.

### Negative

- It needs the router's part, which isn't there yet everywhere. Until then the pages say so.
- Fellows have one more key to keep apart from the others.
- The list of models is only as new as the last time the key was put in.
- A new model needs a new key.

### Neutral

- The router has to know the platform's address, because it takes a key from there only.
