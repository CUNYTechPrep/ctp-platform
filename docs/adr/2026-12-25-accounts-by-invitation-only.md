# Accounts by invitation only

- **Status:** Accepted, except for keeping the `RECRUITER` and `GUEST` roles, which is superseded by [No recruiter or guest role](2026-12-26-no-recruiter-or-guest-role.md). Supersedes accounts for guests and recruiters in [GitHub and magic-link sign-in with Better Auth, roles from invitations](2026-12-19-github-and-magic-link-sign-in.md).
- **Date:** 2026-12-25

## Context

Anyone could enter an email address on the sign-in page, get a link and have a
`GUEST` account. That was meant for demo-night visitors. They don't need it: public
profiles show to people who aren't signed in. It also let anyone make the platform
email any address.

Staff made invitations one at a time, and the platform didn't tell people they were
invited, which is slow for a whole cohort.

## Decision

- Only invited people have accounts: fellows, staff, mentors, alumni and EPL
  partners. Recruiters and guests have none (`ACCOUNT_ROLES` in `lib/roles.ts`).
- Asking for a link with an uninvited address gives the same page and sends nothing.
- Staff can invite up to 500 people from a CSV file. It sends no email.
- Staff choose who gets an email. The link in it works as long as the invitation is
  open. Its page has a button, and only the button signs in. The link is the
  invitation's id signed with `BETTER_AUTH_SECRET`, so nothing new is stored.

`RECRUITER` and `GUEST` stay in the database's `Role` enum, and no account or
invitation is deleted. A stored recruiter or guest can't sign in until staff invite
them in a role that has an account.

## Consequences

### Positive

- Everyone with an account was let in by a staff member, and the audit log says who.
- The sign-in page can't be used to send email to strangers.
- Demo night needs no accounts or sign-in emails for visitors.

### Negative

- Someone who mistypes their address isn't told. The check-email page says to use the
  address staff invited, or to ask them.
- An invitation link signs in whoever has it until it is used, revoked or ends. A
  15-minute link would be safer, but would have ended before most people read the email.
- A fellow invited by email needs that address verified on GitHub.

### Follow-ups

- The CSV gives everyone in it one role. A role column could come later.

## Alternatives considered

- **Tell people their address isn't invited.** Kinder to a typo, but anyone could check
  who is in the program.
- **Email an ordinary sign-in link.** It ends in 15 minutes and works once, so a mail
  scanner can use it up before the person does.
- **Drop the two roles from the enum.** Needs a migration of every row that has them,
  and a decision about those people. Nothing is gained yet.
