# Starter code is a zip with a git repo in it, kept in Postgres

- **Status:** Proposed
- **Date:** 2026-12-29

## Context

A small task for interview prep starts from code that fellows change over a few weeks. They turn in pull requests, so it has to become a repo of their own, and
one task needs a second branch. The homework repo is private, so fellows can't get the code from there.

## Decision

- **`starter.zip` sits next to `problem.md`,** in the first part of a task. It holds a git repo with its branches.
- **We keep and send the same bytes,** in `homework_starter_repos`, with the version. Nothing repacks it.
- **Whoever has the problem on their page can download it.** There's no public address.
- **The import looks through every file, branch and commit** by name, and refuses what looks like it's for staff or could run on someone's computer.

## Consequences

### Positive

- Fellows push it and start. Their pull request shows only what they changed
- An answer that was committed by mistake and deleted again is found, when its name says so

### Negative

- An answer with a name like any other isn't found. A person still has to look
- 1 MB at most, because it's a row in Postgres
- The history can't be packed, so `git gc` before zipping makes the import refuse it

## Alternatives considered

- **A template repo on GitHub for each task:** another public place to keep in step, and anyone could find next week's task there
- **Files in the homework folder, zipped by the platform:** no branches, and the platform would have to write git's own format
- **R2:** more to set up and to clean up, for files this small
