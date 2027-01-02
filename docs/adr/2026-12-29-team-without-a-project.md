# Fellows without a project have a team, marked as one without a project

- **Status:** Accepted
- **Date:** 2026-12-29
- **Changed since:** there are no best three anymore, by [A sprint recap instead of a ranking of teams](2026-12-30-sprint-recap-instead-of-a-ranking.md)

## Context

Some fellows pick interview prep and no project. Teams have a page, homework badges and a place on the board, and these fellows had none of it. They still have
homework every week, and helping each other finish it is what the homework badge is for.

## Decision

They're on a normal team with `teams.noProject` set. Staff and instructors add one for a section, and put people on it like on any team. It's called Unassigned
until someone gives it a name.

- **It earns homework badges and is on the board.** It can't earn a milestone, so the board says that it has no project, instead of showing a milestone as missing
- **It has no project page, milestones, roles or partners.** Saving clears what was there, and the database refuses a project on such a team
- **It gets no new router key.** Those are for a project's sites. A team that has some from CTP keeps them, because taking them away could stop something that runs
- **Its name isn't next to a person's where the whole track reads it.** "Moved up" leaves out everyone's team, in what the server sends, because a name without one would say who has no project
- **It decides who has to do an Interview Prep Task.** Everyone in the track sees one, and it's required only on a team without a project. For everyone else it's optional: never late
  or missing, and in no count. One function decides it (`lib/homework/required.ts`). It used to be a mark on each fellow in the sections file, which nobody else could see and which had to be kept the same as the
  team. The mark is still read, so old files work, and nothing goes by it
- **What was due before someone joined isn't required.** So a move never makes homework late that wasn't theirs
- **Nobody is put on it by itself.** Picking interview prep in the vote isn't a place on a team

## Alternatives considered

- **A group that isn't a team:** it would need its own members, page, badges and board, all the same as a team's
- **Going by an empty project field:** a new team has one too, before its project is written down
- **A board of their own:** they'd be apart from everyone else, for the same homework

## Consequences

- A project team can have two badges a week and this one has one, so it's rarely among the best three of a sprint
- We don't store when a team became one without a project. Its people have to do what was due since they joined it, and staff can excuse them
- New pages and counts of homework have to ask `isRequiredOf()`, or they call something missing that's optional
- New pages about a team's project have to leave these teams out: `onProjectTeam()` does it for the people on one
