# An instructor brings homework in from its repo, with an app that can only read

- **Status:** Proposed
- **Date:** 2026-12-28

## Context

Changes to homework came in through a command on someone's computer, with a token. An instructor who fixed a typo on GitHub had to find that person.

## Decision

- **A button.** An instructor presses Resync, and the platform reads the newest commit of the semester's repo.
- **An app of its own.** A GitHub app that can read contents and checks, installed on the homework repos only. Teams install another one, which never gets their files.
- **`homework.json` says which semester a repo is for.** Nobody has to connect the two on the platform.
- **Only a commit whose check passed.** The platform never runs code, so GitHub Actions runs the solutions in the homework repo.
- **The rules of an import stay the same.** Drafts only, all of it or nothing, and what's out waits for Publish now.

## Consequences

- Two secrets to set, and a private key to look after. It can read homework, and nothing else.
- An instructor only brings in their own track. Two instructors each press it for theirs.
- Whoever can change `homework.json` in one of those repos decides which semester it's for. They can already change the homework in it.
- Homework that's removed from the repo stays on the platform.

## Alternatives considered

- **Bringing in every push by itself:** a half-finished change would come in, and a webhook is one more way in.
- **One app for teams and homework:** every team that installs it would let the platform read its code.
- **A personal access token:** it's tied to one person, and ends when they leave.
- **A table with the repo of each semester:** one more thing to set, for what the repo already says.
