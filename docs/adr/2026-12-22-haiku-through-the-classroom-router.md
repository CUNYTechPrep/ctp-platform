# Haiku answers through the classroom router, and the platform checks every reply

- **Status:** Proposed. The TPM brief asks the router from a script of its own since [A scheduled GitHub Actions script writes the TPM brief](2026-12-23-tpm-brief-from-github-actions.md).
- **Date:** 2026-12-22

## Context

Homework hints should respond to what a fellow wrote, and should never give the
answer. Haiku can do the first. Nothing makes sure of the second, because a
model that is told not to give an answer can still work one out and say it.

CTP already has a router in front of its AI providers. It holds the keys and the
spending cap, and students' projects use it.

## Decision

The platform asks Haiku through the router and has no provider key of its own.
One file knows the router's format (`lib/ai/classroom-router.ts`).

- **Haiku never gets the solution.** For a hint it gets the problem, the fellow's
  work as they typed it, the hints they already got, the instructor's note for
  this one and the problem's `neverSay` list. Nothing from the fellow's account
  goes along: no name, email or GitHub login. The page says that their work goes
  to Claude, and a page that didn't say so gets the written hint.
- **Every reply is checked by code** before anyone sees it: length, a question
  in it, no code, nothing from the problem's `neverSay` list. One more try, and
  then the written version.
- **Something written is always underneath.** With no key, no budget or no
  router, a fellow sees what an instructor wrote.
- **Replies arrive whole,** because they are checked first. They don't stream.

## Consequences

### Positive

- Homework works with no AI at all. That is also how CI and a fresh clone run.
- One place to change if the router's format does.
- Tokens are saved with each reply, so the database shows roughly what it costs.
  An answer that got lost on the way isn't in there. The router's own count is.

### Negative

- A reply can pass every check and still say too much. People have to read test
  hints before fellows get them.
- A failed check costs a second request.
- When the router is down, hints stop being about what the fellow wrote.

## Alternatives considered

- **The provider's API directly.** A second key and a second cap to look after.
- **Workers AI.** It's already bound, and it doesn't have Haiku.
- **A second model that judges each reply.** Slower and more to pay for, and it
  can be wrong too. Worth another look if test hints show the checks miss a lot.
