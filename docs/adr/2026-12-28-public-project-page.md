# A public page for each team's project

- **Status:** Accepted
- **Date:** 2026-12-28

## Context

Teams want one link to send to someone who has no account, like a guest of demo night. Until now only the team, CTP staff and
its EPL partners could see a project on the platform.

## Decision

- Each team's project has a page, `/projects/<team id>`. Anyone with the address can open it. Nothing public lists the pages.
- It has the team's name, what they build, and the links to the project and its code.
- It names only the people on the team now whose profile is Public. That's the choice they already made about being seen by
  anyone. The page is the same for everyone, and never says that someone isn't on it.
- It starts small: no badges and no pictures of the project.

## Consequences

- What staff write about a project is public, also the address of a private repo. The form says so.
- Someone who counts the people on a page can't tell how many are on the team.
- A teammate can still write a name into the project's own text or site. The platform doesn't check that.

## Alternatives considered

- **Everyone by name, with links only for public profiles:** it's what teammates see. A name on a public page is already more
  than a fellow with a private profile chose.
- **A switch for each team:** one more thing to set. Leaving out what the project is does the same.
