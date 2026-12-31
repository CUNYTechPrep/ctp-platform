// Who on the teams of a shared repo has an issue, by their username on GitHub (docs/brainstorm.md). This is the only place that decides whose name
// another team reads. Issues only have GitHub's numbers, so the username comes from the account that someone signed in with. Server only.

import type { Db } from "../auth/store";
import { notDroppedFrom } from "../cohorts/dropped";
import type { Holders, Sharing } from "./shared";

/** Takes the numbers of who's assigned. Everyone who isn't on one of these teams now is "someone else". `sharing` is of a public repo only (sharingOf). */
export async function holdersIn(db: Db, { teams }: Pick<Sharing, "teams">): Promise<(assigneeIds: readonly string[]) => Holders> {
  const own = await db.team.findMany({ where: { id: { in: teams.map(({ id }) => id) } }, select: { id: true, cohortId: true } });
  const people = await db.user.findMany({
    where: { status: "ACTIVE", githubLogin: { not: null }, OR: own.map(({ id, cohortId }) => ({ teams: { some: { teamId: id, leftAt: null } }, ...notDroppedFrom(cohortId) })) },
    select: { githubLogin: true, accounts: { where: { providerId: "github" }, select: { accountId: true } } },
  });
  const names = new Map(people.flatMap(({ githubLogin, accounts }) => accounts.map(({ accountId }) => [accountId, githubLogin!] as const)));
  return (assigneeIds) => ({ names: [...new Set(assigneeIds.flatMap((one) => names.get(one) ?? []))].sort(), more: assigneeIds.some((one) => !names.has(one)) });
}
