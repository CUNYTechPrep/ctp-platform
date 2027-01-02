# A fellow and the staff look at the same advancement page

- **Status:** Accepted
- **Date:** 2026-12-28
- **Changed since:** staff also see their notes about the fellow's team next to it, by [Staff take notes on teams, apart from everything fellows see](2026-12-29-staff-notes-on-teams.md). The fellow reads that they exist, and not what they say

## Context

Promotions go by the weekly entries, the homework and how a fellow helps others. Staff had the entries and a level. The fellow had only
switches for their badges, and didn't see what a decision goes by. Turns from a chat were pasted by hand, so most entries had none.

## Decision

- A fellow has `/me/advancement`, with the same parts as the page staff use to move a level.
- **Staff of the track see whether homework was on time**, as counts for each week. They don't open the work, and get no titles or reasons.
- **The fellow who helped reads the kudos**, when the writer picked them from the list under a line that says so.
- **Turns from homework chats can go in the entry.** The fellow picks each one and sees exactly what staff will read. The rest stays in their browser.
- The help and [the promises](../privacy.md) said this before the code did it.
- `claims` is JSON already, so there's no migration. Picked turns are in `agents.picked`, and a kudo has `to`.

Before this, a fellow could only send a coding session to find good turns. Now a homework chat can go too, only when they ask, under the same daily limit.

## Consequences

### Positive

- A decision about a level can't rest on something the fellow doesn't know about, apart from kudos that only name them. Staff see those marked.
- Nobody can get someone else's kudos by changing their name.

### Negative

- Staff who don't teach learn that someone was late. They don't learn why.
- Kudos written before this don't reach the fellow.
- Turns that were picked can leave out what makes them look worse. The entry says where something was left out in between.

## Alternatives considered

- **Kudos found by name for the fellow too:** rejected, because names change and older ones were written for staff only.
- **Saving the chats, so staff can check them:** rejected. The platform promises that it doesn't.
- **Numbers from GitHub now:** left for later. The platform doesn't collect them, and made-up ones could end up in a decision.
