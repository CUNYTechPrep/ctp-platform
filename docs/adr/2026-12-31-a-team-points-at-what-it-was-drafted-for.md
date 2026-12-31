# A team points at what it was drafted for, and copies nothing

- **Status:** Accepted
- **Date:** 2026-12-31

## Context

Staff save a draft, and every choice in it becomes a team. The team got the choice's title as its name and nothing else, so it didn't know what
it builds, and staff typed the project, the repo and the partner by hand.

Two things are in the way of just filling it in. A team with a project has a [public page](../teams.md#the-public-page-of-a-project), and a
linked partner sees its fellows' names, so a person has to decide both. And a pitch belongs to the fellow who wrote it: its words go when they
withdraw it, and only their section reads it.

## Decision

A new team remembers the pitch or the choice it came from (`teams.pitchId`, `teams.choiceId`), and nothing of it is copied. Staff can pick one for a team they added by hand.

- **Its fellows read it through that link** (`lib/pitches/team-from.ts`), with the readers a pitch always has: a teammate who isn't in the writer's section now doesn't get it, and nobody does once it's withdrawn or off the list
- **The team's form starts with it.** Staff look at it and press **Save**, and only then the team has a project, a repo and a partner. After the first save the form has only what the team has, so what staff emptied stays empty
- **A choice holds a partner, a repo and labels,** for whoever changes the list. A partner on a choice sees nothing. Only a link to a team opens something for them
- **One thing is decided without a press:** a new team whose choice has a partner starts with planning on the platform off, like when staff pick the first partner on the form. It shows less, and nobody's name goes anywhere

## Consequences

### Positive

- The team reads what it builds as soon as the draft is saved, and nothing is typed twice
- Withdrawing a pitch, taking it off the list and removing an account work as before, with no copy to find

### Negative

- Staff still open each new team and press Save. The Teams page lists the ones without a project or a repo
- When a pitch is withdrawn before that, its team has only a name

## Alternatives considered

- **Fill in the project when the draft is saved.** That makes a public page for every team with one press, with words a fellow wrote for their section.
- **Copy the text to the team.** Then a withdrawn pitch stays readable, against what the pitch's page promises.
