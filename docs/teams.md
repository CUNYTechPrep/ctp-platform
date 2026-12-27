# Teams

Fellows of one track who build a project together in one semester of a cohort. Staff change them on `/admin/cohorts/<cohort>/teams`, and
fellows see their own on their dashboard. Why it works like this: [the record](adr/2026-12-27-teams-own-router-keys.md).

| Part | Where |
| --- | --- |
| Reading and changing teams | `lib/teams/service.ts` |
| What the browser may send | `lib/teams/teams.ts` |
| Tables | `teams`, `team_members`, `team_partners`, `router_keys.teamId` |

- **Who changes them:** the staff of the team's track. Whoever can open the cohort reads them, without the keys
- **Who can be on one:** a fellow or an alum of the cohort who's in the team's track that semester and wasn't dropped. More than one team is fine, and more than five people only gets a note
- **The semester:** it's picked when the team is added, and doesn't change. When the semester is past, the same staff still see the team and its keys
- **Taking someone off** asks first, with their name and the team's
- **Links:** the project's own (`projectUrl`) and its repo (`repoUrl`), which has to be `https://github.com/owner/name`. Showing a private repo's address doesn't open it to anyone
- **History:** leaving sets `leftAt`, and coming back is a new row
- **Dropped:** they stay in the list with a label for staff, and leave their teammates' dashboards. Undoing the drop brings them back

## EPL partners who see a team

The staff of the team's track pick them in **Edit**, from the partners of its cohort (`partner_cohorts`). A partner can have more than one team, and sees
them on `/partner/teams`.

- **What they see:** the team's name, its semester, its project with its links, and the names of who's on it now. `teamsOfPartner()` picks those fields, and nothing else leaves the server
- **What they don't:** homework, AI use, emails, private profiles, keys, or who was on it before. A name isn't a link to a profile
- **What stays the same:** who pays for a backend, who owns a key, and the rounded spending on `/partner`
- **When it holds:** every request checks the role, the open account, the place in the cohort, and that the cohort isn't over
- **When it ends:** with the place in the cohort, which ends with the role or the account. The database deletes the link then, so it doesn't come back with the place
- Fellows see the partner's name with their team, and what the partner sees
- The audit log has `team.partner_added` and `team.partner_removed`

## A team's key

Staff pick the team in **Who uses key** on `/admin/tokens/keys`. It takes someone who may handle that key, and who's staff of
the team's track. The audit log has who did it (`router_key.team_set`).

- Only a key for the models. One for Claude Code is for one person
- It's still in one person's name (`router_keys.userId`), so what it used counts for them
- It stays on when its cohort is finished, when that person is dropped, or when their account is removed. The team's page then says to put someone else's name on it
- The staff of the track can always see it, stop it and set its limits, also when its person is an alum
- Its own last day still ends it

Weekly roles, matching people into teams and the showcase pages aren't here.
