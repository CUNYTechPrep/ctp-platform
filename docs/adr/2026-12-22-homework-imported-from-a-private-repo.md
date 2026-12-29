# Homework lives in the database, imported from a private repo, with made-up examples here

- **Status:** Accepted. Solutions are imported since [2026-12-27](2026-12-27-homework-solutions-for-tas-and-instructors.md), homework [goes out with its class](2026-12-27-homework-goes-out-with-its-class.md), and the format changed with [A homework repo for each semester, in a format that fits data science too](2026-12-28-homework-repo-per-semester.md)
- **Date:** 2026-12-22

## Context

Fellows do their homework on the platform, and some of them also build it. This
repo is public. A problem kept here would be readable before its week, next to
its hints and its solution.

Editing problems in a form on the platform would keep them out of the repo, but
there would be no review, no history and no way to run the tests before fellows
see them.

## Decision

Homework is written as files in a private repo and imported into the database.
This repo has made-up problems in the same format, and the seed loads them with
the same import.

- **The import makes drafts only.** An instructor publishes by hand.
- **All or nothing.** One mistake in one file stops the whole import.
- **Solutions are never imported.** The command checks the tests against them
  and leaves them where they are.
- **Versions don't change.** An edit makes a new version. A fellow who started
  keeps theirs.
- **Staff-only text has its own tables** with one reader, so a fellow's page
  can't load a hint by accident.

## Consequences

### Positive

- Problems get reviewed like code, and their tests are run before anyone sees them.
- The homework pages work on any computer, with no access to the private repo.
- A broken import shows up in CI, because the seed uses it.

### Negative

- Two places to look: the file, and the version in the database.
- An example that stops matching the real format is only noticed when the import changes.

### Follow-ups

- A GitHub Action in the private repo that runs the check and sends the files.
- Tests that build a very large input.

## Alternatives considered

- **Problems in this repo, encrypted or in a submodule.** Fellows build here, so
  the key or the submodule would have to be missing for them anyway.
- **An editor on the platform.** More to build, and nothing runs the tests.
- **No examples, only stories with fake props.** Then nobody without the private
  repo can open the real page.
