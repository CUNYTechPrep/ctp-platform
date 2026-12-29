# A meeting marks who's there, and the TA confirms

- **Status:** Accepted
- **Date:** 2026-12-29

## Context

[A class counts once its TA confirmed it](2026-12-29-a-class-counts-once-its-confirmed.md) had someone mark every class by hand. In a remote class the meeting already
knows who came, when, and whose camera was on.

## Decision

While a class page follows a meeting, it marks who's here, who's late, whose camera was off and who spoke. The TA can change each mark, still picks **Excused** or
**Unexcused**, and confirms. Nothing counts before that.

- What a person tapped wins. Each part of a mark says who set it (`stateBy`, `cameraBy`, `partBy`), and the meeting never changes one that's `HAND`
- Nobody is marked absent by the meeting. A name that nobody matched, or someone on a phone call, would count against a fellow who was there
- An instructor sets two numbers for a section: after how many minutes someone is late (10), and for how much of the time a camera has to be on (75%)
- Only the marks and the percentage are saved. The events stay in the browser and are gone when the page closes

## Consequences

### Positive

- A TA only looks at what's different: the names to match, the absences and the cameras

### Negative

- The page has to be open and in the meeting. What it missed counts against nobody, so it marks less
- After a reload in the middle of a class, the percentage is only from the part after it
- A percentage about a person is kept with their mark

## Alternatives considered

- **Mark whoever didn't come as absent when the meeting ends.** One tap for the TA instead of one for each, but wrong for everyone whose name nobody matched
- **Keep every event on the server.** It would survive a reload. It's also a record of when each person looked away, and nobody needs that
