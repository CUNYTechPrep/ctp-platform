# Staff have roles of their own, by track

- **Status:** Accepted
- **Date:** 2026-12-26

## Context

CTP has a web dev and a data science track, with their own staff. The staff of one shouldn't change anything of the other by
accident, also when they're the ones who give out staff roles. Other staff look after partners and mentors, or cohorts.

## Decision

Everyone on staff keeps the one role that others see, Staff. What they may do is in a table of its own, `staff_access`: staff
roles, which are sets of permissions, and single permissions for one person. It counts only while they have the Staff role.
An Admin gives them out and doesn't look after any track's fellows without that track's role. Nobody can give themselves more.

The accounts of staff, of TAs and instructors now, and of owners of model accounts are for Admins to change. Leaving staff is one
step that takes everything that came with it, after showing it. An invitation counts only while its sender could give that role.

Whoever was staff before gets Admin and both tracks, so nothing changes until someone takes a role away.

## Consequences

### Positive

- An Admin can stay out of a track, and can't let themselves in.
- Each check says what it's about, and for a fellow also whose.

### Negative

- Someone new on staff can do little until an Admin picks their staff roles.
- Reducing what someone can do also ends invitations of theirs that are still open. The list of invitations says so.
- An Admin can still ask another Admin for a track. The audit log has both.

### Follow-ups

- TAs by track, a page for cohorts, permissions for each account that pays, and an audit log that shows each person their part.

## Alternatives considered

- **New values in the `Role` enum.** They'd show on profiles and in every list of roles, and only staff should see them.
- **Columns on `users`.** Every list of people, profile and analytics view reads that table, and only staff should see this.
- **A table of roles and permissions that staff edit.** More than two tracks need, and harder to test.
