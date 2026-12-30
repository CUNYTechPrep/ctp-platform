# Partners see the whole total of their account

- **Status:** Proposed
- **Date:** 2026-12-29

## Context

An EPL partner can own an AI account that fellows' keys use, or bring one of their own. Until now they saw how much was used only
when at least five fellows used it that month, in steps or in whole millions, so a number never said what one fellow does. A project
often has fewer fellows than that, so its partner saw nothing about their own account. Their provider shows them the total anyway.

## Decision

- A partner always sees the real total of everyone on their account, this month and in up to three months before, as far back as the router has them. The router can have only the
  cost of an older month, and the page then lists that month without an amount. There's no smallest number of fellows, and nothing is rounded.
- The total is never split by person, key or team. The platform asks the router only for the total.
- Fellows are told: that the partner sees the total, and that with only one or two people on the account it can show roughly what each
  of them used. They read it before they make a key for a partner's project, on their dashboard, and in the help pages.
- This is only about what partners see. The Data teams' `analytics` views and the results of A/B tests keep their own minimum of five
  people.

This replaces what [Staff manage the router's accounts, and EPL partners own the ones they pay for](2026-12-26-model-accounts-and-partner-owners.md) and
[Partners bring their own AI key, and it goes past the platform](2026-12-29-partners-bring-their-own-ai-key.md) say about it.

## Consequences

### Positive

- A partner can keep an eye on their own money from the first day.
- The number is the same as at the provider, give or take what our prices don't know.

### Negative

- With one fellow on an account, the total is what that fellow used.

### Follow-ups

- `backend_shares` isn't used anymore. A later migration removes it.

## Alternatives considered

- **Keep the minimum of five fellows.** Most projects have fewer, so their partners would never see what they pay for.
