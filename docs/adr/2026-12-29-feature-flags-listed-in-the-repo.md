# Feature flags are listed in the repo

- **Status:** Accepted
- **Date:** 2026-12-29

## Context

A new flag took two steps that didn't know of each other: the code asked for a name, and someone typed the same name on `/platform/flags`,
once for each site. A typo made a flag that did nothing. Nobody could see in the repo which flags there are, or what one is for.

## Decision

- **`lib/experiments/flag-list.ts` has every flag,** with what it turns on. A new one is a line in the PR that uses it.
- **The code can only ask for a name in the list.** The type check fails for any other one.
- **`/platform/flags` changes flags and doesn't add them:** on, off, who gets it, and A/B tests. The server refuses a name that isn't in the list.
- **The setting stays in the database,** for each site. The first change makes the row, so a deploy has no step for it.
- **A row without a line in the list is off,** and isn't deleted. An open test of it can still be stopped. A locked flag goes by what staff set, in the list or not.
- **The list has no owner of its own,** so an ordinary flag doesn't wait for Ryan. Protected code still goes by the locked ones only, and that list needs Ryan. A test fails when a locked flag isn't in the list.

## Consequences

- What a flag is for is reviewed with its code, and its history is in Git.
- A flag needs a deploy before anyone can turn it on. Turning one on or off still doesn't.
- A flag that someone only added on the page is off from this version on, until it's in the list.

## Alternatives considered

- **A sync at each deploy:** one more step that can fail, for rows that say "off".
- **Reading the names from the calls in the code:** there'd be no place for what a flag does.
