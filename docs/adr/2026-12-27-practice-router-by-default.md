# A practice router by default on your own computer

- **Status:** Proposed
- **Date:** 2026-12-27

## Context

Keys, limits and backends live in the classroom router. Without a real token those pages were empty on a
fellow's computer, and with one, a click there changed something real.

## Decision

- `pnpm local` starts the stand-in router that was already in `scripts/homework`, and uses it unless a `CLASSROOM_ROUTER_` setting says otherwise.
- It makes, pauses and turns off keys, and shows usage, limits and backends. Every number and answer is made up.
- Real and practice settings are never mixed. One real setting turns the practice router off.
- Its keys say that they aren't real. It only listens on the computer itself, and it isn't in the build.

## Consequences

- Nobody needs the live router, a key or a token to work on the platform.
- What the platform newly asks of the router has to be taught to the practice router too.
- It isn't the router. Something that only the real one does can still go wrong, so tests keep the shapes of its answers.
