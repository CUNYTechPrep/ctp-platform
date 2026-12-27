# Find new uses of protected code by comparing the code

- **Status:** Proposed
- **Date:** 2026-12-27

## Context

`.github/CODEOWNERS` asks for Ryan's review when a file with an owner changes
([Code owners for shared paths, and checked rules for migrations](2026-12-21-code-owners-and-migration-rules.md)). It says nothing about a
file without an owner that starts to call the router, reads a private table or drops a permission check. From Week 3, about ten
teams write files like that.

The repository is public, and everyone with write access can push a branch with a workflow of its own.

## Decision

A check on each PR into `main` compares the code before and after with TypeScript's own parser and type information. It needs Ryan's
approval of the newest commit when a PR changes protected code, starts to use some, takes out or changes a check, adds a
route that asks nobody, or goes around the list.

- **Each thing in one place.** The last part of `CODEOWNERS` has the paths for GitHub, and in the comments under them what anyone may use.
  Tables and fields have their mark in the Prisma schema, where whoever adds one sees it. Main's marks count until a PR without them is merged.
- **It spreads.** A function that reaches the router, email, Slack, billing, a secret or a role is protected like they are, until it's on the list as open.
  Reading data doesn't spread, because nearly everything does that in the end.
- **Closed unless it says open.** What a protected file exports later needs Ryan until someone lists it.
- **Always `main`'s version.** `workflow_run` starts it, so a PR can't change it. It reads the PR's code as text, and never installs or runs any of it.
- **The status comes from a GitHub App** whose key only `main` can use, once that's set up.

How it works, and how to turn it on: [protected-code.md](../protected-code.md).

## Consequences

### Positive

- A new use shows up wherever it is, with the line and the reason.
- The same PR always gets the same answer, and a fellow can get it before opening the PR.

### Negative

- Every use of protected code waits for one person.
- It sees code and not intent. A function that reads private data is looked at once, and what calls it later isn't.
- What a value turns out to be is only known when the code runs. The review still has to be a real one.
- A new kind of danger needs a new rule in `scripts/protected-code/`.

### Follow-ups

- Ryan: the app, the environment and the ruleset.
- After a few weeks of team PRs: move what teams keep needing to `open`.

## Alternatives considered

- **Only code owners.** They look at which file changed, and not at what it does.
- **A list of files that may use each API.** Everyone would have to keep a second list up to date, and it can't tell when a check goes away.
- **Search the text for names.** Another name for an import gets around it, and a comment sets it off.
- **An AI reviewer as the gate.** CodeRabbit still reviews, but its answer can change between runs, and a PR's text can talk to it.
- **`pull_request_target`.** GitHub blocks it by default in public repositories since December 2026, and it isn't started by a review.
- **An environment that needs approval.** Free, and hard to fake, but it's a button away from the code, and each push would ask again even with nothing new.
