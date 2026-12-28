# Conftest for our own deployment rules, with zizmor and Scorecard beside it

- **Status:** Proposed
- **Date:** 2026-12-27

## Context

What keeps staging and production apart is a few lines in `wrangler.jsonc` and in the workflows ([deploys.md](../deploys.md)). A wrong one
still builds, and only a reviewer who knows the rule would see it. The cybersecurity fellows should be able to keep the rules
and add some each term.

The repository is public, and so are its logs.

## Decision

We use Conftest for the rules that are only ours. They're written in Rego, in `policy/`, each with a test, and run on every push.

- **zizmor and Scorecard for the rest.** They know the common mistakes, so we don't write those down again.
- **Their results go to the Security tab only,** which takes write access. Scorecard's score isn't published.
- **Nothing old blocks a PR.** `main` passes our rules today, and what the other two find on `main` doesn't turn a PR red.
- **Ryan still approves each change,** because `policy/` is protected code.

How to run them and add a rule: [deployment-checks.md](../deployment-checks.md).

## Consequences

### Positive

- A risky setting gets a message that says what to change, before it merges.
- Rego and Open Policy Agent are used well outside this project, so what a fellow learns here goes along.

### Negative

- Rego is one more language, and only a few people here will know it.
- It reads the files, and not what's set in the Cloudflare or GitHub dashboards.
- Pinned versions have to be updated by hand.

### Follow-ups

- Ryan: whether **Our rules (Conftest)** becomes a required check.

## Alternatives considered

- **Tests in Vitest.** No new language, but the rules would sit between the app's tests, and nobody could take the skill along.
- **zizmor and Scorecard alone.** Neither reads `wrangler.jsonc`.
- **zizmor's and Scorecard's own GitHub Actions.** Both print what they find, in a log that everyone can read.
