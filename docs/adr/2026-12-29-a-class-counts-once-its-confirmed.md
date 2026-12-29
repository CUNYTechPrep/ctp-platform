# A class counts once its TA confirmed it

- **Status:** Accepted
- **Date:** 2026-12-29

## Context

Moving up a level takes being in class, with the camera on when it's remote, or being excused. The platform knew nothing about that, so whoever
decides had to look elsewhere, and a fellow couldn't see why a promotion waited. Some classes are remote and some are in person, and not every
track uses the levels.

## Decision

A TA or an instructor marks each class by hand and then confirms it. Only a confirmed class counts. Every absence and every camera that was off
needs **Excused** or **Unexcused** from a person before the class can be confirmed.

- A class nobody confirmed can't hold a fellow back for something their TA didn't do
- Marks are rows of a class and a person (`attendance_marks`). What lasts longer, like a camera that can stay off, is a row of its own
  (`attendance_exceptions`) with a last week
- Who took part is kept for calling on people. It isn't part of the levels, and only whoever teaches the class sees it

## Consequences

### Positive

- A fellow sees what's in the way, and can still ask to be excused
- It's the same page for every track, remote or in person

### Negative

- Someone has to mark every class by hand
- A TA who stands in for another section can't mark it. An instructor can

### Follow-ups

- Filling in who's there from a video call, once there's an account for it

## Alternatives considered

- **Count every absence as unexcused until someone changes it.** It would hold people back because of a mark nobody made.
- **Read a spreadsheet.** Two places could disagree, and a fellow couldn't ask from there.
- **Count speaking.** Some fellows are excused from it, and it's meant to encourage.
