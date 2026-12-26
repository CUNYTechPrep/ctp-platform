# Cloudflare Email Service for magic-link email

- **Status:** Accepted. Guests and recruiters have no accounts, and invitations are emailed too, since [Accounts by invitation only](2026-12-25-accounts-by-invitation-only.md). Supersedes the email provider in [GitHub and magic-link sign-in with Better Auth, roles from invitations](2026-12-19-github-and-magic-link-sign-in.md).
- **Date:** 2026-12-20

## Context

Magic links are the only email the platform sends today. Recruiters, EPL
partners and demo-night guests sign in with them (see
[GitHub and magic-link sign-in with Better Auth, roles from invitations](2026-12-19-github-and-magic-link-sign-in.md), which named Resend as the
provider). The mail goes through the `Mailer` interface in `lib/email.ts`, so
the provider can change without touching the sign-in code.

Demo night is the busiest evening: a few hundred guests may ask for a link
within an hour or two. Resend's free plan allows 100 emails a day, which would
run out early in that evening, and a paid plan is a second vendor and a second
API key for one kind of email.

The platform already runs on Cloudflare Workers. Cloudflare Email Service
(sending in public beta since April 2026) sends from a Worker through a
`send_email` binding, with no API key in the Worker. Its terms, as documented on
2026-12-20:

- Workers Free sends only to verified destination addresses in the account.
  Sending to anyone needs Workers Paid, which includes 3,000 emails a month,
  then $0.35 per 1,000
  ([pricing](https://developers.cloudflare.com/email-service/platform/pricing/)).
- A new account starts with a conservative daily quota, not published, that
  rises with good sending. A higher limit can be requested in the dashboard.
  Per-zone burst limits also apply
  ([limits](https://developers.cloudflare.com/email-service/platform/limits/)).
- The binding throws errors with a `code`, among them `E_DAILY_LIMIT_EXCEEDED`
  and `E_RATE_LIMIT_EXCEEDED`
  ([Workers API](https://developers.cloudflare.com/email-service/api/send-emails/workers-api/)).

## Decision

We send magic-link email through Cloudflare Email Service with a `send_email`
binding named `EMAIL`, and remove the Resend mailer.

- The app sends through the binding only when `EMAIL_FROM` is set. `wrangler
  dev` always binds a simulated `EMAIL`, so the binding alone cannot tell
  production from development. `DEV_OUTBOX=1` together with `EMAIL_FROM` is
  refused, as `DEV_OUTBOX` with `RESEND_API_KEY` was.
- `EMAIL_FROM` takes a bare address or `Name <address>`. The mailer passes the
  name and address to the binding separately.
- Binding errors are mapped to a small set of failures (daily limit, busy,
  undeliverable, not configured, unavailable, failed). The sign-in page shows a
  fixed message for each, so a guest who hits the daily limit is told to ask
  staff instead of retrying. The server log gets the failure and Cloudflare's
  code, never the address or the link.

Resend is removed rather than kept as a fallback. A fallback would be a second
production path to configure, test and keep secret, and its free quota is
smaller than the demo-night load it would cover. The `Mailer` interface keeps a
second provider a small change if one is ever needed.

## Consequences

### Positive

- No email API key: the binding is the credential.
- Demo-night volume fits the Workers Paid allowance (3,000 a month included).
- One vendor and one account for hosting and email.
- Failures name a cause the guest can act on.

### Negative

- Email Service sending is in beta, so behaviour and limits may change.
- Real sending needs Workers Paid. On Workers Free only verified addresses get
  mail, which breaks magic links for guests.
- The starting daily quota is not published. It must be raised before demo
  night, and Cloudflare gives no timeline for an increase.
- There is no automatic failover if Email Service is down. GitHub sign-in is
  unaffected.

### Follow-ups

- Before demo night: request a higher daily sending limit, and send test links
  to a few outside mailboxes (setup steps in `docs/auth.md`).
- Onboarding can add a DMARC `p=reject` record to the sending domain. Check
  alignment of existing senders first, or use a separate sending subdomain
  (`docs/auth.md`, account setup).
- Once the sender address is final, pin it with `allowed_sender_addresses` on
  the binding in `wrangler.jsonc`.
- Consider `remote: true` on the binding for a staging Worker that should send
  real mail from `wrangler dev`.

## Alternatives considered

- **Keep Resend.** Works today, but the free plan's 100 a day would not last
  demo night, and a paid plan adds a vendor and an API key for one email.
- **Keep Resend as a fallback behind Cloudflare.** Rejected for the reasons in
  the decision: two production paths for a small gain.
- **SMTP to a mailbox provider (Gmail, Microsoft 365).** Sending limits and
  terms are written for people, not apps, and Workers would need an SMTP
  client over TCP sockets.
