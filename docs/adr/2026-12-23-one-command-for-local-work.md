# One command runs the platform locally, with its own Postgres and a sample sign-in

- **Status:** Proposed
- **Date:** 2026-12-23

## Context

Running the platform took a Postgres 16 that you installed yourself, two env
files and a GitHub OAuth app. Without the app nobody could sign in as a fellow, a
TA or an instructor, because sign-in allows GitHub and an email link, and nothing
else ([GitHub and magic-link sign-in with Better Auth, roles from invitations](2026-12-19-github-and-magic-link-sign-in.md)).
Fellows work on Windows, macOS and Linux.

## Decision

`pnpm local` runs everything with made-up people ([local.md](../local.md)).

- **Postgres comes from the `embedded-postgres` package,** a dev dependency pinned
  to a Postgres 16 release, like CI and Neon. It listens on this computer only.
- **A sample sign-in is the one exception to the sign-in decision.** `lib/auth/local-sign-in.ts` makes a
  session for one of four made-up people. It needs a setting that only `pnpm
  local` gives, a database on the same computer, and an address that's local or a
  Codespace. It refuses next to real email or a binding that only staging and
  production have. Anywhere else the route is a 404, which the page-error gate checks.
- **One run per computer.** The run holds a port from before it touches the database
  until it's over, so two runs can't stop or empty each other's database.

## Consequences

### Positive

- A fresh clone runs with Node and pnpm. A GitHub Codespace does the same.
- Everyone sees the same people and the same homework.

### Negative

- `embedded-postgres` calls every release a beta, and `pnpm install` gets about 60 MB
  more for it.
- There's a way in with no password in the code, so its checks and their tests have
  to stay.
- New sample homework only shows up after `pnpm local --fresh`, because the seed sets
  its own rows back and runs on a new database only.

## Alternatives considered

- **Docker Compose.** Fellows would install Docker first, and it's heavy on an
  older laptop.
- **A Neon branch for each fellow.** It needs an account and a connection for local work.
- **PGlite.** It takes one connection at a time, and the Worker and scripts use Postgres's
  own protocol.
