# Cloudflare Turnstile on the email sign-in form

- **Status:** Proposed
- **Date:** 2026-12-26

## Context

Anyone can fill in the email form on the sign-in page. Only invited addresses get an email, and there are limits per
address and per network. The email service has a daily quota for the whole platform, so each email should come from a
person who asked for it.

## Decision

- The email form uses [Cloudflare Turnstile](https://developers.cloudflare.com/turnstile/) in managed mode. The server
  checks the token with Better Auth's `captcha` plugin, before it counts or sends anything.
- It's on when `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` are both set. Without them the form works as it did.
- GitHub sign-in and the links in invitation emails have no check. Neither sends an email.
- The limit per network counts an IPv6 `/64` as one, like one IPv4 address.

## Consequences

### Positive

- The daily quota goes to people who asked for a link.
- No new vendor or package: the platform runs on Cloudflare, and Better Auth has the plugin.

### Negative

- The sign-in page loads a script from Cloudflare when the check is on.
- When Turnstile is down, nobody gets a link by email. GitHub still works.
- Each environment needs a widget with its hostname.

## Alternatives considered

- **A limit per address for the whole day.** A person who used it up would be without a link until the next day.
- **Lower limits per network.** Everyone at demo night shares one.
- **A signature or a proof of work of our own.** More code, and weaker.
