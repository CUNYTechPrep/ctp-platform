# Staff remove an account by closing it, and the work stays for staff

- **Status:** Accepted
- **Date:** 2026-12-26

## Context

When someone leaves, staff need one button that stops their access, their router keys included. The database
could only suspend an account, which keeps the profile and every place, or delete the row. Deleting takes the homework
and the token use with it, and it isn't even possible for someone who invited others. The program needs
those numbers, and keys that stopped have to stay in the statistics.

## Decision

- Removing closes the account: a third `UserStatus`, `CLOSED`. The `users` row stays, with the name, the email and the GitHub login.
- The router keys come first. If the router doesn't confirm that each one is off, the account stays open and
  says which are off. It can be run again.
- Then, in one transaction, the profile, badges, sessions, sign-in links and memberships are deleted, and open
  invitations to the person are revoked. The picture's file goes right after.
- A closed account is refused at every way in, before invitations and the bootstrap list are looked at. The link to their GitHub account stays
  for this, without its tokens, so a new email at GitHub doesn't make them a new person.
- Their work is for `STAFF` only. This is the one case where that role opens homework, and TAs and instructors lose it.
- Only `STAFF` can do it, and nobody to themselves. So someone is always left on staff.
- Opening an account again is done by hand for now.
- Changed later the same day: open invitations they sent are revoked too, and only an Admin removes staff ([staff roles](2026-12-26-staff-roles.md)).

## Consequences

### Positive

- A person who left has no working key and no way in, and the statistics don't change.
- Every query that asks for `ACTIVE` people was right already.

### Negative

- Every new page that shows someone's work has to handle closed accounts. `canReadSubmission` makes the caller say
  whether the author's is closed, so it can't be forgotten there.
- The router and the database can't change together. It can stop with keys off and the account open, never the other way around.
- The name, email and GitHub login of someone who left are kept. Someone who asks for those to go needs another step.
- Whether old work was late isn't shown anymore, because that comes from the section.

## Alternatives considered

- **Use `SUSPENDED`.** No migration, but suspending is for a while: the profile, badges and section stay, and TAs keep
  seeing the work. One status can't mean both.
- **A `closedAt` date next to the status.** The audit log has the date already, and two fields can disagree.
- **Delete the row.** The homework, the token use and the key links would go too.
- **Close first, then turn off the keys.** With the router down, a closed account would have keys that work.
