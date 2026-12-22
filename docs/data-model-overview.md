# Data model overview

Everything on the platform hangs off a person. There are eleven tables on `main`, and the quickest way to understand them is to find `users` and follow the lines out.

This page is the map. [data-model.md](data-model.md) is the reference: how to set up your database, the conventions, and how Prisma runs on Workers. The schema itself is `prisma/schema.prisma`, and when a doc disagrees with it, the schema is right.

## The map

```mermaid
erDiagram
  direction LR
  users ||--o| profiles : "has"
  users ||--o{ cohort_memberships : "joins"
  cohorts ||--o{ cohort_memberships : "has"
  users ||--o{ organization_memberships : "joins"
  organizations ||--o{ organization_memberships : "has"
  users ||--o{ invitations : "sends and accepts"
  users ||--o{ sessions : "is signed in with"
  users ||--o{ accounts : "links GitHub with"
  users |o--o{ audit_logs : "is recorded in"
```

The ends of the lines say how many. Two bars is exactly one, a circle and a bar is zero or one, and a circle and a crow's foot is any number. So a user has at most one profile, and can join many cohorts.

`verifications` is the one table that isn't drawn, because no line reaches it. It holds sign-in links and other one-time tokens, and a link can go out to someone who isn't a user yet.

## Who you are and what people see

```mermaid
erDiagram
  direction LR
  users ||--o| profiles : "has"
  users {
    text name
    text email UK
    text githubLogin UK
    enum role
    enum status
  }
  profiles {
    text userId FK,UK
    text slug UK
    text headline
    text[] skills
    enum visibility
  }
```

Why two tables for one person? `users` is how you sign in and what you're allowed to do. `profiles` is what you choose to show. They change for different reasons, and different people get to change them: you edit your profile, but nobody edits their own role.

`visibility` decides who gets to read a profile:

- `PUBLIC` is anyone, signed in or not.
- `PLATFORM` is anyone signed in who isn't a guest. This is where a new profile starts.
- `PRIVATE` is you and CTP staff. A guest's profile starts here.

You and staff can always see it. Everyone else who isn't allowed gets a 404, the same as if it didn't exist, because "you can't see this" already says too much. The rule is one function, `canViewProfile` in `lib/profiles/visibility.ts`.

## What you belong to

```mermaid
erDiagram
  direction LR
  users ||--o{ cohort_memberships : ""
  cohorts ||--o{ cohort_memberships : ""
  users ||--o{ organization_memberships : ""
  organizations ||--o{ organization_memberships : ""
  cohort_memberships {
    text userId FK
    text cohortId FK
    enum role
    enum track
  }
  organization_memberships {
    text userId FK
    text organizationId FK
    text title
  }
```

A person can be in many cohorts and a cohort has many people, so neither table can hold the other. The membership in the middle does, and it's a good place for facts about the pair, like your track in that cohort or your title at that company. The database won't let you join the same one twice.

Did you spot that there are two roles? `users.role` is what you can do on the platform today. `cohort_memberships.role` is what you were in that cohort. A fellow who comes back later as a mentor would have one of the first and two of the second. When you're checking whether somebody can do something, it's always `users.role`.

## How you get in

```mermaid
erDiagram
  direction LR
  users ||--o{ invitations : "sends"
  users |o--o{ invitations : "accepts"
  cohorts |o--o{ invitations : "is for"
  organizations |o--o{ invitations : "is for"
  invitations {
    text email
    text githubLogin
    enum role
    text cohortId FK
    text organizationId FK
    text invitedById FK
    timestamp expiresAt
    timestamp acceptedAt
    timestamp revokedAt
  }
```

An invitation is a ticket. It has a name on it, it gets you one thing, it runs out, and it's punched once.

- The name is an `email`, a `githubLogin`, or both. The database refuses a ticket with neither.
- The thing it gets you is a `role`, and a seat in a cohort or an organization if it names one.
- It runs out at `expiresAt`.
- Punching it sets `acceptedAt`. Tearing it up sets `revokedAt`.

There's no `status` column. Pending, accepted, revoked and expired are worked out from those three times in `lib/invitations/status.ts`. A status column would need something to come along and flip it to expired at midnight, and we don't have anything that runs at midnight.

The punch is one update that only works while the ticket is still open, so two sign-ins can't use the same one. In the same transaction it sets your role, adds your memberships and writes to `audit_logs`. All of it happens or none of it does.

One gap to know about: a ticket only works for someone new, or for a guest. If you already have a role, a second one does nothing, so nobody can be invited into their next cohort yet.

No ticket? With an email link you come in as a `GUEST`. With GitHub you don't come in at all, unless your login is on the short list that starts the first staff accounts ([auth.md](auth.md#bootstrap-staff)).

## What happens when a row goes away

Every line on the map has an opinion about deletes. These are in the schema as `onDelete`:

- Delete a user, and their profile, sessions, linked accounts and memberships go with them.
- Their `audit_logs` rows stay, with the actor blank. A record that disappears along with the person isn't much of a record.
- Someone who has sent an invitation can't be deleted while that invitation exists. The database says no.
- Delete a cohort, and its memberships go. Its invitations stay, and just stop pointing at it.

## Adding your own table

Start from the person. If your feature remembers something about somebody, it gets a `userId` that points at `users`, and it doesn't copy their name or email. Then decide what a delete should do, before the database has real people in it.

Fellows build against made-up people, never each other's data. `prisma/seed.ts` on `main` makes seven of them, one for each role, and Maya Okafor is the fellow.

## Not on main yet

As of December 22, 2026:

- Events, feature flags and experiment assignments are in [#18](https://github.com/CUNYTechPrep/ctp-platform/pull/18) and [#19](https://github.com/CUNYTechPrep/ctp-platform/pull/19).
- About ninety more fake people, and views with the personal fields taken out for the Data teams, are in [#17](https://github.com/CUNYTechPrep/ctp-platform/pull/17).
- Sections, class dates, homework, submissions, hints and interviewer chats are on the `feature/homework-*` branches. They hang off `cohorts` and `users`, like everything here.

## Your turn

Say we want to know who came to demo night. What tables would you add, and where do they attach? Draw it before you write it. A Mermaid block in an issue is plenty, and copying one from this page is a fine way to start.
