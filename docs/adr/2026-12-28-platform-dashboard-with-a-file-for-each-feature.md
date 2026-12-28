# A platform dashboard with a file for each feature

- **Status:** Proposed
- **Date:** 2026-12-28

## Context

Errors, logs and counts are in Cloudflare's dashboard. It knows Workers and addresses, and nothing about our features. Student teams
need to see how their own feature does, and most of them have no Cloudflare account of ours.

## Decision

- `/platform` reads the counts and the names of logged problems from Cloudflare, and product events from our database. It
  shows counts and no log lines, and it never replaces Cloudflare's dashboard.
- A feature adds one file in `dashboards/`, with cards, a page of its own, or both. The build finds the files, so teams don't
  change the same list.
- A card gives data and not a component, so the dashboard draws all of them the same and one that fails stays in its place.
- The platform gets one more token, which can only read analytics and logs.
- Without a token, a deployed site says it's not connected. Sample data is only for a computer where nothing is counted.
- Every fellow can open it, because any of them can help with DevOps. A fellow who was dropped can't. The TAs and instructors who
  have a section now can too. On staff it takes a new permission, `platform.view`, which comes with the Admin role and can be added to one person. It's not under `/admin`, which stays for staff.

## Consequences

- The token can read every log in the account. The code only asks for how often each of our own problem names was logged.
- Each open of the page asks Cloudflare again: two questions about the counts and one about the logs.
- Fellows, TAs and instructors read what every card shows, so a card has counts and nobody's name. The review of protected code looks at a card that
  reads a protected table.

## Alternatives considered

- **Cloudflare's dashboard alone:** it can't show a feature's own numbers, and everyone would need an account.
- **A tool like Grafana:** one more service, with its own sign-in and its own copy of the access rules.
- **Our own tables for errors and counts:** a second copy of what Cloudflare already keeps.
