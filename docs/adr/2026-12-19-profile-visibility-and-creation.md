# Profile visibility, profile creation and 404 for hidden profiles

- **Status:** Accepted. The parts about slugs are replaced by [Profile addresses are random UUIDs](2026-12-26-profile-uuid-addresses.md)
- **Date:** 2026-12-19

## Context

The schema defines three visibility levels on `profiles.visibility`: `PUBLIC`
(anyone, including demo-night guests), `PLATFORM` (signed-in, not guest) and
`PRIVATE` (owner and staff). Every page that shows a profile, and the directory,
the avatar route and the admin pages, has to apply the same rule. Two decisions
were open: when a profile is created, and what a viewer gets when they may not
see one (403 or 404).

## Decision

- **One rule**, in `canViewProfile(viewer, profile)`. The owner and staff always
  see the profile. Otherwise `PUBLIC` is open to everyone, `PLATFORM` to signed-in
  non-guests, and `PRIVATE` to nobody. The directory query is the same rule written
  as a Prisma filter (`visibleProfilesWhere`), and a test checks the two agree.
- **Profiles are created lazily** on the first signed-in request, from
  `loadSession()` (`ensureProfile`). A taken slug gets a numeric suffix, then a random
  one if the numbered ones run out. A race for one user's profile is resolved by the
  unique constraint (the loser reads the winner's row). A race between two users for the
  same free slug is retried a bounded number of times; it is not resolved in one pass.
- **Guests start `PRIVATE`.** Other roles start `PLATFORM`, the schema default.
- **Hidden profiles answer 404**, on `/people/[id]` and on the avatar route. The
  directory and admin pages answer 403 for roles they exclude, as before.
- **Saves carry the version they were loaded at.** A details save is applied only if
  the profile's `updatedAt` is unchanged; otherwise it is refused with 409, so a stale
  tab cannot revert a privacy change made elsewhere.

## Consequences

### Positive

- A hidden profile looks the same as a missing one, so the existence of a private
  profile is not revealed by its URL.
- Creation covers every signed-in account, including seeded ones and accounts
  created before this step, without a separate backfill.
- A guest's details are private until the guest chooses otherwise.

### Negative

- **Accepted risk: slug occupancy is visible.** Saving a slug that another profile
  uses answers "That address is already taken", whatever that profile's visibility.
  A signed-in member can therefore learn that a hidden address is occupied, but not
  whose it is or anything else about it. The alternative (a vague message, or a
  different answer for hidden profiles) was judged worse for the people choosing
  addresses. Revisit if profile existence itself becomes sensitive.
- A user who has never signed in has no profile, and so is not listed. This is
  intended, but it means the directory can lag behind the user list.
- Every signed-in request performs a profile lookup (and, once, an insert). This
  is one indexed query per request.
- A guest with a PUBLIC profile can view that profile page (`/people/[id]`), but
  not the directory: `/directory` requires a platform (non-guest) user and refuses
  guests. This is by design: `PUBLIC` means public.

### Follow-ups

- Visibility of a profile's links and skills separately from the profile itself,
  if the program asks for it. Not needed now.
- Field-level merge for saves: a stale save is refused as a whole, so the user copies
  their edits and reloads. Merging unchanged fields would need per-field versions.
- A staff override to change a profile's visibility. Staff can see every profile
  but cannot change one. Add it with the role-change admin step.

## Alternatives considered

- **Create profiles at sign-in only.** Misses accounts that exist before the change and any account created outside the sign-in path, such as the seed. Rejected.
- **Backfill in a migration.** Works once, but then the next account needs the same logic. The lazy path is the same code and needs no separate job.
- **403 for hidden profiles.** Tells a visitor that a private profile exists at that address. Rejected.
- **Guests start `PLATFORM`.** Shares a demo-night visitor's details with every member by default. Rejected.
