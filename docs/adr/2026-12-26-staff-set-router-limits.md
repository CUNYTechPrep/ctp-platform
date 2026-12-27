# Staff set the router's spending limits on the platform

- **Status:** Accepted
- **Date:** 2026-12-26

## Context

The classroom router limits what each key can spend. The amounts were in the router's settings, so changing
one took a deploy of the router.

## Decision

- Staff set the limits on `/admin/tokens`. The router keeps them and enforces them. The platform keeps no copy.
- The router gets one more token, `ADMIN_LIMITS_TOKEN`, that can only read and set the limits. The platform
  has it as `CLASSROOM_ROUTER_LIMITS_TOKEN`.
- The limits hold for every key. The router has the default and the highest amount for each one.
- The same token sets how many tokens a prompt and a reply can have. Here one key can get a higher prompt limit,
  because some work needs long prompts.
- Only `STAFF` can do it. The server checks it, and `audit_logs` has every change.

## Consequences

### Positive

- A limit can change in a minute, without a deploy.

### Negative

- With a leaked limits token, somebody could raise every limit to its highest amount, or turn everything off.
- One more secret to set.

## Alternatives considered

- **Spending limits for each key.** Nobody asked for it yet, and one list is easier to check. The router can add it later.
- **Keep the limits in our database.** Then the router would have to ask us on every request.
