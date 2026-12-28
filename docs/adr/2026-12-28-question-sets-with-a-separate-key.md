# Question sets, with their right answers kept apart

- **Status:** Proposed
- **Date:** 2026-12-28

## Context

The class has quizzes and interview questions, some to pick an answer and some to write code. They should be done on the platform, like
[the other homework](../homework.md). Two sections can do the same quiz on different days, so what one section sees must not help the other.
The platform never runs a fellow's code ([the runner](2026-12-22-run-homework-code-in-the-browser.md) is in the browser).

## Decision

- One kind of homework, `QUESTIONS`, is for both. A quiz is the same thing with `quiz: true`.
- The questions are in the version, as JSON. The right answers are in a table of their own, with one reader (`lib/homework/question-keys.ts`).
- An instructor opens and closes a quiz in each section. No date does it, and a closed quiz stays closed there.
- A fellow sees their score and the right answers once every section is done. Before that the page only says so.
- The score is worked out when someone looks. Code isn't scored.

## Consequences

### Positive

- Saving, turning in, late work, excuses and the section grid work the way they do for other homework.
- Loading a version can't send the right answers along by accident.
- A corrected answer counts at once, for everyone, without a new version.

### Negative

- A TA still reads the code answers, and runs their tests by hand.
- A section that never closes a quiz keeps the scores and the right answers from every other section.
- The questions in a version aren't rows, so finding which question most people missed needs code and not a query.

## Alternatives considered

- **A table with a row for each question and answer.** More tables and joins, for something that's always read and saved as one.
- **Opening a quiz at the start of class.** Someone who isn't there would see it, and a class that starts late would lose time.
- **Showing the right answers when your own section is done.** The section after yours could get them from you.
