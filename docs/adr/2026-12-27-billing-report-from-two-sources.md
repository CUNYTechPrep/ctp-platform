# The billing report puts a bill and an estimate side by side

- **Status:** Accepted
- **Date:** 2026-12-27

## Context

Staff want to see what the platform costs this month. Cloudflare has an API for what it bills. Anthropic's cost report needs a
key for a whole organization that can do much more than read costs. But each call to Anthropic comes back with its tokens, and the classroom router
already works out and keeps what that costs at list prices, for each account and model.

## Decision

- One page, `/admin/tokens/billing`, for one calendar month in UTC.
- Cloudflare's number comes from its billable usage API, with a token that can only read billing. The page shows only Workers AI from it, because the report is about the models.
- Anthropic's number is the sum of the router's estimates. The platform doesn't count anything itself, and it gets no Anthropic key.
- The names say which one is a bill: "Workers AI, billed by Cloudflare" and "Anthropic, from each call".
- A permission of its own, `billing.view`. Admins have it, and it can be added to one person.
- A source without an answer is never shown as $0.

## Consequences

### Positive

- One place for both, without a key that can do more than read.
- Nothing is stored or counted twice.

### Negative

- Cloudflare doesn't document what Workers AI is called in its report, so we look for the name and say when we didn't find it.
- The Anthropic number can be a little higher than the real bill: for a call that came back without its tokens, the router counts a careful guess.
- Cloudflare's invoices can start on another day than the 1st, so the page shows the days that its charges are about.
- Each look asks both again, and an old month is there for as long as they keep it.

### Follow-ups

- The router doesn't say how many calls came back without their tokens. When it does, the page should show it.
