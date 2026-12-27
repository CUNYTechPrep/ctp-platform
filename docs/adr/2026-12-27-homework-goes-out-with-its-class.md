# Homework goes out when its class starts

- **Status:** Accepted
- **Date:** 2026-12-27

## Context

An instructor published each piece of homework by hand, for every section at once. The sections meet on different days, so one of them
got it early or late, and a forgotten click meant no homework.

## Decision

Each section gets a week's homework when its class of that week starts. An instructor can pick another time, or hold it back, for a
week or for one item in a section. Whether something is out is worked out on each request from those dates (`lib/homework/out.ts`).

- The time comes from the class date and isn't copied, so there's one date to keep right.
- No job runs at that moment. A job can fail or run twice, and a date in a query can't.
- One function answers for every page and route. A second rule somewhere else would be a way to see homework early.
- A version that came in after its time waits, so an import never changes what fellows have.
- What went out is written down before its date changes, so moving a class takes nothing away.

## Consequences

### Positive

- Nobody has to be there when a class starts.
- Sections can be on different days, and a snow day is one change of the class date.

### Negative

- An import with a mistake goes out by itself. The page shows the times, and an instructor can hold something back.
- Two sections can have different versions of the same homework.
- Every page reads the versions and dates of the section first.

### Follow-ups

- Later, take `hintsOn` and `interviewerOn` off `homework_items`. The version that's out has them.

## Alternatives considered

- **A scheduled job that publishes.** One more thing to run and watch, and homework is late when it fails.
- **Save a date for each section and item.** Every one would have to change when a class moves.
