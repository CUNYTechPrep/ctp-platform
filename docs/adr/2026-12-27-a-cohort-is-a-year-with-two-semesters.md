# A cohort is a year with two semesters

- **Status:** Proposed
- **Date:** 2026-12-27

## Context

CTP calls its cohorts C11, C12, C13. One is a full year, and its fellows stay together. Between fall and spring some of
them switch tracks, and both semesters have a week 12.

The platform had one cohort for each semester (`cohorts.season` and `year`), and a fellow had one track in it. So a year
was two cohorts, everyone had to be put in twice, and a switch either lost the first track or looked like a new
fellow.

## Decision

A cohort always has two rows in `semesters`, fall and spring, each with its own days and address.

- A fellow is in the cohort once. `semester_tracks` has their track for each semester, or no row for none. Dropping and finishing stay on the cohort.
- Sections, teams and homework belong to a semester. They keep `cohortId` too, and a foreign key on both columns keeps the two the same.
- A semester runs until the next one of its cohort starts, also over the break.
- A fellow is looked after by the staff of their track in the running semester. Before the next one starts, the staff of the track they already have for it can too. A past semester gives nobody access (`lib/semesters.ts`).
- A homework folder and a sections file name a semester by its address. A semester from before this keeps the address it had, so no folder has to be renamed.

## Consequences

### Positive

- Someone who was in data science in fall and is in web dev in spring is one fellow with both.
- A track or a team can be set before its semester starts. The staff of the new track look after the fellow only from its first day, and until then the staff of the old one do.
- Spring tracks are decided in January. Nothing copies the one from fall, and a fellow without one is for the staff of either track once spring starts.
- Last semester's TA doesn't keep the homework of fellows who aren't theirs anymore.

### Negative

- Until staff type in the first day of a semester it isn't running while the other one has it. Cohorts from before this have the days of one semester only.
- Two cohorts that were one year stay two. Nothing puts them together.
- `cohorts.season`, `cohorts.year` and `cohort_memberships.track` are still there, and nothing reads them.

### Follow-ups

- A later migration removes those three columns, once this one has run everywhere.

## Alternatives considered

- **Keep a cohort for each semester, and link the two.** Every place, partner, drop and alum would be there twice, and could differ.
- **A second track column on the place (`fallTrack`, `springTrack`).** Enough for tracks, but sections, teams and homework need something to belong to.
- **Only the staff of the running semester.** Then nobody can prepare spring before its first day.
