# Cohorts

A cohort has a name, a season, a year, a first and a last day, and people. Staff look after them on `/admin/cohorts`.
Everything that changes one is in `lib/cohorts/service.ts`.

| Who | What they can do |
| --- | --- |
| Admin, Cohort manager (`cohorts.manage`) | Add a cohort, change its name and days, put people in it and take them out, pick its EPL partners, make its fellows alumni |
| Web dev staff, Data science staff | Put people in their own track and take them out of it (`mayMoveTrack()` in `lib/admin/scope.ts`) |

- **Over** is a cohort after its last day, on the calendar in New York (`lib/going-on.ts`). Only an Admin gives one that's over a later last day
- **People** come in without a track. The track's staff put them in it, several at once. It all happens or none of it does
- **TAs, instructors and staff** can be put in a cohort or taken out of it by an Admin only. Someone with a class in the cohort leaves that first
- **Alumni** keep the place and the track they had as a fellow. Staff can add an alum from before the platform to a cohort that's over
- **Finishing** a cohort makes the fellows staff pick alumni, from its last day on. Someone who's a fellow in another cohort that's going on stays a fellow. Router keys stay as they are

## EPL partners

`partner_cohorts` says which cohorts a partner works with. It isn't `cohort_memberships`, because it decides whose names a
partner sees ([the record](adr/2026-12-27-partners-work-with-cohorts.md)).

- It's picked on the cohort's page only. An invitation or a CSV file for a partner can't have a cohort
- A partner sees by name the fellows of their cohorts that aren't over, when they use the account the partner pays for. Others count in the totals, without a name
- Staff can't put another fellow's key on a partner's account (`lib/cohorts/partners.ts`)
- When a cohort ends, or a partner stops working with it, the partner still sees the totals. Keys that are on their account stay on it, and staff are told how many there are
- The rows go, with an audit entry for each, when someone loses the role or their account closes

Every change is in the audit log as `cohort.…`, with the id of the cohort.
