# Counts in the analytics views

- **Status:** Proposed
- **Date:** 2026-12-26

## Context

The software factory teams read production through the `analytics` views
([A seeded database of fake people, and masked read-only views for the Data teams](2026-12-21-fake-people-and-masked-analytics-views.md)).
A `person_id` has no name next to it, but it isn't a secret. Ryan's rule is that no fellow can read another fellow's private data. What someone did on the platform, and what
they filled in on a profile that isn't public, is private.

## Decision

- `person_id` is only in the views that say who is in which group: `people`, the two memberships and
  `experiment_assignments`.
- What people did and filled in is there as counts: `event_counts`, `profile_counts` and `experiment_results`. The last
  two leave out groups of fewer than five.
- Times are days. No view has the id of an event, a profile or an invitation, or says that an account is suspended.
- Each person who needs production numbers gets their own login.

## Consequences

### Positive

- Nothing that somebody did can be looked up by person, whatever a reader knows about them.
- An experiment can still be analysed: the number of people, how many did it, the mean and the standard deviation.
- A login can end for one person.

### Negative

- No analysis person by person on production: no paths through the site, no models that learn from one person's history,
  no results of an experiment split by track. No time of day, no counts by property, and no visits for each profile.
- A new question can need a new view, which is a migration and a review.
- Ryan makes more logins.

### Follow-ups

- Teams add the counts that their module needs, for example RSVPs for each event.

## Alternatives considered

- **Rows with another made-up id for each view.** The days and the roles would still match them up.
- **A keyed code for the ids.** A reader can see how a view is made, so the key would have to be in a table of its own, and
  the rows would still show when things happened.
- **Keep the rows, and ask people not to look.** That was the rule, and it can't be checked.
