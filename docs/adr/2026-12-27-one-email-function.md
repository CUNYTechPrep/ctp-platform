# Every feature emails people with one function

- **Status:** Proposed
- **Date:** 2026-12-27

## Context

Until now the platform only sent sign-in links and invitations. The feature teams need to email people too: an RSVP that's in, a new match,
an event that moved. Each of them could call the email service itself, but then every feature would handle addresses, and one loop could use
up the emails that sign-in links need.

## Decision

- **One function, `emailPerson()` in `lib/email/person.ts`.** A feature says who by the person's id. The function looks up the address, and never returns it or logs it
- **It decides who can get one:** someone with a role and an active account, who wasn't dropped
- **Limits:** 5 a day for one person and 400 for everyone together. They count an event in our own database, `core.email.requested`
- **Plain text and a page of ours.** No links, addresses or keys in the text, so an email can't point anywhere else
- **It never throws.** A feature works when email doesn't
- **On your own computer nothing goes out.** `/api/dev/sent` shows it

## Consequences

- Good: a feature team needs no key, no address and no template
- Good: sign-in links keep working when a feature sends too much
- Hard: no pictures or design of a feature's own, and no attachments
- Hard: someone can't turn these emails off yet. That has to be there before anything that isn't about what a person did themselves, like a newsletter
- Every email waits its turn for a moment while it's counted, so the limits also hold when many are asked for at once

## Alternatives considered

- **Each feature calls the email service:** every feature would then handle addresses, and nothing would hold them all to one limit
- **A queue:** it would try again after an error. It's one more service, and there's little email so far. The function can use one later without a change for the teams
- **Count in KV:** two requests at once can miss each other there for up to a minute. The events table is there already
