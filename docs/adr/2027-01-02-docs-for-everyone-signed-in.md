# Docs are for everyone who's signed in

- **Status:** Accepted
- **Date:** 2027-01-02

## Context

How the platform is built was called "Development help", and it was
[only on your own computer](2026-12-27-development-help-only-on-your-own-computer.md). So a partner, a mentor or a fellow who didn't run the
platform never saw it, and nobody could look at the design system on the live site. The files are public in our repo already.

It was kept out of a deployed build for its size too. We measured a build with everything in it on 2027-01-02: the server is about 14 MB,
and [Cloudflare allows 64 MB](https://developers.cloudflare.com/workers/platform/limits/). The docs and the records are 0.8 MB of it, and the examples 0.3 MB.

## Decision

- **Docs has its own link in the top bar, next to Help**, on every platform. Help is how to use it, and Docs is how it's built and run.
- **Everyone who's signed in reads all of it:** the files in `docs/`, the decision records and the design system. There's no list of who sees what.
- **It's called Docs everywhere:** the top bar, the menu on a phone, the footer, the search and the links between the sets.
- **The addresses stay** `/docs` for Help and `/dev-help` for Docs, so old links work.
- **The code runner's own pages stay on your own computer.** They're for building the runner, and a page to run any code isn't something to read.

## Consequences

### Positive

- One place for everyone, and the live design system is the one that's deployed.
- No special step in the build that leaves pages out.

### Negative

- A fellow or a partner can read every doc next to their own pages. So a doc can't say something about them that their help pages don't.
- The addresses don't match the names in the top bar.
- To check a browser for the code runner, someone still has to run the platform on that computer.

## Alternatives considered

- **Show partners and alumni only some of the docs.** They're public on GitHub, so it would only hide them from people who look here.
- **Move Docs to `/docs` and Help to `/help`.** Every help link that's out there would open something else.
- **Keep them on GitHub and link there.** Then the design system has no live examples, and there's one more place to search.
