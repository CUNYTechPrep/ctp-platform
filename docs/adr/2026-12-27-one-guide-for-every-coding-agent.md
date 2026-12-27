# One guide for every coding agent

- **Status:** Proposed
- **Date:** 2026-12-27

## Context

People work on this repo with Claude Code, and with OpenCode, which fellows can use with their CTP key. Claude Code reads `CLAUDE.md`. OpenCode
and other tools read `AGENTS.md`. Two guides would soon say different things.

## Decision

- `AGENTS.md` is the guide. `CLAUDE.md` has one line that brings it in, and below that only what is for Claude Code alone.
- `opencode.json` is in the repo, with the classroom router as the model's provider. The address and the key come from each person's own environment.
- OpenCode asks before it runs a command, apart from a short list that only reads or checks. We list what is allowed, and not what is dangerous.

How to set it up: [opencode.md](../opencode.md).

## Consequences

### Positive

- Every tool gets the same conventions, and one file to keep up to date.
- A fellow needs a key, an address and nothing else.

### Negative

- Whoever has another default model in OpenCode has to pick it again in this repo.
- The limits of a usual key are in `opencode.json` too, so they can go out of date.
- The rules are for mistakes. They don't lock the agent in: a command that someone allows can do what they can do.

## Alternatives considered

- **Only `CLAUDE.md`.** OpenCode reads it when there is no `AGENTS.md`, but other tools don't.
- **A link from one file to the other.** Links in Git don't work on every Windows computer.
- **The router's address in the repo.** The repo is public.
