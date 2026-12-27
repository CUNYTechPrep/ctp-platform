# Instructors and TAs are account roles, by track

- **Status:** Accepted
- **Date:** 2026-12-27

## Context

CTP has full-time staff, part-time instructors and TAs, and one person can be more than one of them. The platform only knew Staff. Teaching was a
place in a section, which came from a file, so a part-time instructor who had to manage badges needed the Staff role, and with it the list of
every account and every private profile.

## Decision

- `INSTRUCTOR` and `TA` are account roles, next to the others. Roles add up. Staff keeps meaning full-time staff, and only staff have permissions.
- Each comes with tracks, in a table of its own, `teaching_tracks`. The staff of a track give and take them, nobody gives themselves one, and a change to one track never touches the other.
- The role alone opens nothing. It takes a place in a section of that track in the semester that's running, and ends with it. The place alone opens nothing either.
- Sections and homework have a track. An instructor publishes only their own track's.
- A TA reads every section of the track, because they stand in for each other. Answering stays with the section's own TA and the instructors: excuses, their reasons, and flags for class.
- Instructors manage badges and teams of the fellows they teach now, on pages of their own, and never reach the admin pages. Router keys stay with staff.
- Someone who is a fellow in a semester and track can't teach in it.
- An invitation carries its staff roles, permissions and tracks. They're checked against its sender again when it's accepted.

## Consequences

### Positive

- A part-time instructor needs no Staff role, and doesn't see accounts or private profiles.
- Teaching ends by itself with the semester.
- New staff can start with the right staff roles on their first sign-in.

### Negative

- There are two things to set for someone who teaches, the role and the place. The track page lists who has only the place.
- TAs read work outside their own section. The pages where fellows write say so.
- While a deploy is running, the old version doesn't know the new role names.

### Follow-ups

- Setting sections on a page instead of from a file.
