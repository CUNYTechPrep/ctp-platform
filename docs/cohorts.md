# Cohorts

A cohort is a full year, like C12, with a fall and a spring semester ([why](adr/2026-12-27-a-cohort-is-a-year-with-two-semesters.md)).
Staff look after them on `/admin/cohorts`, which opens on the one that's running (`?all=1` has the list). Each cohort has a page for its fellows, its teams, its EPL partners, its mentors and staff, and
for finishing it (`cohort-frame.tsx` has the menu). `loadCohort()` loads only the people of the page that asks. Everything that changes one is in `lib/cohorts/service.ts`.

| Who | What they can do |
| --- | --- |
| Admin, Cohort manager (`cohorts.manage`) | Add a cohort, change its name and days, put fellows and mentors in it and take them out, pick its EPL partners, drop a fellow, make its fellows alumni |
| Admin (`staff.manage`) | Put staff in it and take them out |
| Web dev staff, Data science staff | Put people in their own track and take them out of it (`mayMoveTrack()` in `lib/admin/scope.ts`) |

- **Over** is a cohort after spring's last day, on the calendar in New York (`lib/going-on.ts`). Only an Admin gives one that's over a later last day
- **Fellows** come in without a track. The track's staff put them in it, several at once. It all happens or none of it does
- **TAs and instructors** can be put in a cohort or taken out of it by an Admin only. Someone with a class in the cohort leaves that first
- **Mentors and staff** have a list of their own. Only someone who has the role can be added as one. The place shows on their profile, and nothing they can open or change depends on it. Everyone else who looks at the page reads the list
- **Alumni** keep the place and the track they had as a fellow. Staff can add an alum from before the platform to a cohort that's over
- **Finishing** a cohort makes the fellows staff pick alumni, from its last day on. Someone who was dropped stays dropped, and someone who's a fellow in another cohort that's going on stays a fellow. Their router keys are paused, except a team's

## Semesters

Every cohort has both, and `lib/semesters.ts` has every rule about them.

| Belongs to a semester | Belongs to the cohort |
| --- | --- |
| A fellow's track, sections, teams, homework | Being in it, being dropped, becoming an alum, EPL partners, mentors and staff |

- **Running:** a semester runs until the next one of its cohort starts, also over the break. The first one counts before it starts. One without a first day isn't running while the other one has it
- **Tracks:** a fellow has one for each semester, or none yet (`semester_tracks`). Changing spring never changes fall. Spring's is decided in January: until then it's "Not decided yet", and nothing fills it in from fall. `lib/cohorts/track-file.ts` reads a CSV file with them, in the browser
- **No first day for spring:** the cohort stays in fall, and its page says so
- **Whose fellow someone is:** the staff of their track in the running semester look after them. A track or a team that's set early for spring gives its staff nothing before spring's first day (`trackGroups()` in `lib/semesters.ts`). Without a track in the running semester they're for the staff of either. A past semester gives nobody access
- **TAs and instructors** of fall open its homework until spring starts
- **Going back to fall** gives fall's staff, TAs and instructors their access again. So once spring has started, only an Admin can give it a later first day
- **The address** of a semester is what a homework folder and a sections file call it. A new cohort C13 has `c13-fall` and `c13-spring`. `spring-2027` is C12's spring, from before cohorts were a year
- **On a page,** `?semester=fall` or `?semester=spring` picks one. Without it, it's the running one

## Dropping a fellow

`droppedAt` and `droppedById` on the place say that a fellow was dropped. `lib/cohorts/drop.ts` sets them, and
`lib/cohorts/dropped.ts` has every query about what that means. Nothing is deleted, so undoing it brings everything back.
Fellows read about it in [their help](../content/docs/your-account.mdx#when-you-stop-during-a-cohort).

| What | While they're dropped |
| --- | --- |
| Signing in | Works as before |
| Homework | They read what they turned in, from their dashboard. Nothing else opens, and Claude's help is off |
| Profile | Only they and staff can open it. They're in no directory, kudos list or list of answers to share in class |
| Router keys | Paused, and nobody can resume one or give them another |
| Other people | They see what a signed-out visitor does: public profiles by their link. The directory, and profiles and pictures shared with members, are closed |
| EPL partners | Don't see their name |
| Badges, track, section | Kept, and back when the drop is undone |

- **What another role gives** stays: a TA or an instructor now, staff, an alum or a mentor. Only TAs, instructors and staff keep their keys
- **A fellow of another cohort that's going on** stays a fellow there, with their keys and profile
- **The keys come first.** The router has to confirm that each one is paused, or they stay in the cohort and staff try again. Undoing it resumes only the keys the drop paused (`router_keys.pausedByDrop`), and staff see how many are still paused
- **A team's key** isn't theirs, so it stays on ([teams.md](teams.md#a-teams-key))
- **They stay dropped** when the cohort is finished
- **Why** goes in a note on the audit entry, and a drop needs one ([notes](data-model.md#notes))
- **A sections file** changes nothing for them, also when they aren't in it anymore

`session.user.dropped` says that whoever looks was dropped. A new page that shows people to members asks `isMember(viewerOf(session))`
or goes through `canViewProfile()`.

A new list of fellows leaves them out with `notDroppedFrom()` or `stillHere()`. A new thing that fellows can do starts with
`fellowPlace()`, which is null for them.

## Router keys at the end

`lib/cohorts/close.ts` finishes a cohort. Why it works like this: [the record](adr/2026-12-27-finishing-a-cohort-pauses-keys.md).

- **Paused:** the keys of the fellows who become alumni now, and of anyone who's an alum of the cohort already
- **Left on:** the keys that its teams own (`router_keys.teamId`), and every key of someone who can still have one: staff, a TA or an instructor now, or a fellow in another cohort that's going on. Someone staff leave out stays a fellow with their keys
- **Staff see both lists first.** The page sends the keys it showed, and one it didn't show stops the whole thing. So the key of a project that no team owns yet isn't paused unnoticed
- **Staff type "close cohort c11"** with the cohort's own name. Capitals and extra spaces don't matter. The server checks it too (`saysToClose`)
- **The keys come first,** like in a drop. The router has to confirm each one, or nobody becomes an alum. Trying again goes on from there
- **Opening the cohort again,** with a last day that hasn't come, resumes only the keys in `router_keys.pausedByCohortId` whose person can have one, so of fellows. Its alumni stay alumni and their keys stay paused, until staff resume one by hand. Saving the cohort once more tries the ones that are still paused

Dropping and finishing share `lib/cohorts/pause-keys.ts`.

## EPL partners

`partner_cohorts` says which cohorts a partner works with. It isn't `cohort_memberships`, because it decides whose names a
partner sees ([the record](adr/2026-12-27-partners-work-with-cohorts.md)).

- It's picked on the cohort's page only. An invitation or a CSV file for a partner can't have a cohort
- A partner sees by name the fellows of their cohorts that aren't over, when they use the account the partner owns. Others count in the totals, without a name
- A team's key on their account shows the team's name, when the team is of one of those cohorts
- Staff can't put the key of another fellow or another team on a partner's account (`lib/cohorts/partners.ts`)
- When a cohort ends, or a partner stops working with it, the partner still sees the totals. Keys that are on their account stay on it, and staff are told how many there are
- The rows go, with an audit entry for each, when someone loses the role or their account closes

Every change is in the audit log as `cohort.…`, with the id of the cohort.
