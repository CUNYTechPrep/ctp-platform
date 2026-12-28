# The Platform badge goes by CODEOWNERS, through a label

- **Status:** Accepted
- **Date:** 2026-12-28

## Context

The Platform badge is for whoever reviews the changes to code that teams share. `CODEOWNERS` says which code that is, in its shared part
and its protected part. The [GitHub app](2026-12-28-read-only-github-app.md) only listens, and GitHub's events don't say which files a pull request changes.

## Decision

- **Both parts count.** A file with an owner is shared code.
- **The check for protected code sets a label.** It compares the files of every pull request already, on `main`'s version of the rules. Now it also
  puts `shared code` on the ones that change such a file, and takes it off when they don't anymore.
- **The app reads the label,** like it reads a team's own labels. It gets no new permission, and still never asks GitHub for anything.
- **We keep a little more:** who opened a pull request, whether a review approved it, and the number of the pull request that one reverts.

## Consequences

- Only a repo with the check has the label, so the badge is for teams that share this repo.
- Someone who may set labels could change it by hand. The next push puts it right, and badges aren't grades.
- A revert that wasn't made with GitHub's button isn't seen.

## Alternatives considered

- **Asking GitHub for the files of each pull request:** the app would need a private key.
- **Reading pushes to main:** they list files, but the app would need permission to read code.
