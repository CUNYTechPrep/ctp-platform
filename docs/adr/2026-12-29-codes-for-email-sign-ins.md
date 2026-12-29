# A code from an app for every email sign-in

- **Status:** Proposed
- **Date:** 2026-12-29

## Context

EPL partners sign in with a link by email, and mentors and alumni can. Whoever can open their mailbox could sign in as them. Partners can also change the settings of
the model backends that fellows use.

## Decision

After an email link, everyone types a code from an authenticator app (TOTP). It isn't optional, and there's no "remember this device".

- The link makes a session that opens nothing until the code is right ([auth.md](../auth.md#the-code-after-an-email-link))
- Someone who uses GitHub connects the app while they're signed in with it. Until then an email link opens nothing for them
- The codes are our own small module, `lib/auth/totp.ts` and `lib/auth/authenticator.ts`, and not Better Auth's `twoFactor` plugin
- The QR code is drawn on the server with `uqr`, a package without dependencies. The secret never goes to another service

## Consequences

### Positive

- A mailbox alone isn't enough anymore, once someone has connected their app
- A session has to be opened. One that nothing says anything about stays shut

### Negative

- For someone who only has email links: before they connect an app, whoever opens their email first can do it. The same goes after a reset
- A mentor or an alum who has an app and wants to start with GitHub needs a reset first
- Partners need a phone or a password manager, and Admins get requests to reset it
- We look after the counting, the encryption and the backup codes ourselves
- A new `BETTER_AUTH_SECRET` means that every app has to be reset
- Everyone who can sign in by email is signed out once, when this deploys

## Alternatives considered

- **Better Auth's `twoFactor` plugin** (1.7.31). It asks for a code only after a password, a username or a phone number. Turning it on takes a session that's already open, so it can't
  be required before anything opens. It also adds paths to turn it off and to trust a device
- **Codes for partners only.** Mentors and alumni read fellows' profiles, and use the same link
- **GitHub only for whoever uses it.** Safer, but someone who loses their GitHub account then has no way in without an Admin
- **Passkeys.** Safer against phishing, and worth a look later. More work, and more to explain to partners
- **A code by email.** It goes to the same mailbox
