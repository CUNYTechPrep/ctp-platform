# The staff of a track read its fellows' weekly entries

- **Status:** Accepted
- **Date:** 2026-12-27

## Context

Promotions go by the weekly entries. Only TAs and instructors could read those, one week at a time, while the staff of a track are
the ones who move a level. So whoever moved a level had to ask someone else what the fellow wrote.

## Decision

Whoever may change a fellow's badges can read the entries that fellow turned in, on the page where they move the level. That's the staff
with `web_dev.fellows` or `data_science.fellows`, and an instructor for the fellows they teach now. It's the same check as for
the badge itself (`managesFellow` in `lib/admin/managers.ts`), so there's no second list of who may do what.

- Only entries that are turned in, and only of the cohort that's going on. No other homework, no drafts, no excuse reasons.
- Fellows read this where they write the entry, and in the help.
- Where a fellow names who helped them, the reader sees it with the fellow who was named, if they look after both.
- It shows and counts. There's no score, no ranking and no summary by a model.

## Consequences

### Positive

- A decision about a level is made next to what the fellow wrote.
- Someone who loses the permission loses both at once.

### Negative

- More people can read an entry than before, so what a fellow wrote earlier reaches readers they weren't told about.
- A name is matched as text. A nickname isn't found.

## Alternatives considered

- **A permission of its own.** One more thing to give, and nobody who moves levels should go without it.
- **Making staff instructors of a section.** That gives all homework, and publishing.
- **Linking kudos to an account.** Fellows can name anyone, also people without an account.
