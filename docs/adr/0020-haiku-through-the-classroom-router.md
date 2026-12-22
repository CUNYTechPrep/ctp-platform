# 0020. Haiku answers through the classroom router, and the platform checks every reply

- **Status:** Proposed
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

- **Haiku never gets the solution.** It gets the problem, the fellow's work and
  the instructor's note for one hint. No name, email or GitHub login.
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
- Tokens are saved with each reply, so the real cost can be read from the database.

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
