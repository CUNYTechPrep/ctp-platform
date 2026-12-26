# Match GitHub accounts by their number

- **Status:** Proposed
- **Date:** 2026-12-26

## Context

Staff invite people and fill sections by GitHub login, often before the person has signed in. A login can
change. The account's number never does, and Better Auth stores it in `accounts.accountId` when someone signs in with GitHub.

## Decision

- When staff type a login, we ask GitHub who has it and store the number next to it (`invitations.githubId`,
  `section_members.githubId`). Staff see the name of the account.
- With a number, only that account matches. The login is for people to read.
- No answer from GitHub means no invitation and no saved sections. We don't store a login that wasn't looked up.
- `BOOTSTRAP_STAFF_GITHUB_LOGINS` keeps using logins, and counts only while nobody on staff can sign in.

## Consequences

### Positive

- An invitation and a place in a section stay with one person, whatever their login is by then.
- A typo shows up while staff are still on the page.

### Negative

- Inviting by login needs GitHub to be up. So does signing in with it.
- Rows without a number still go by the login: invitations from before this, which end in 90 days at most, and made-up people.
- When several people are on the bootstrap list, only the first one to sign in gets in with it. The others need an invitation.

## Alternatives considered

- **Ask staff for the number.** Nobody knows theirs.
- **Look the login up at sign-in.** By then it can have changed.
- **Invite by email only.** Fellows often have another address on GitHub, and it has to be a verified one.
