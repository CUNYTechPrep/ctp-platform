import { getRouter } from "@/lib/ai/classroom-router";
import type { Db } from "@/lib/auth/store";
import { canBrainstorm, loadBrainstorm, loadPick } from "@/lib/brainstorm/service";
import { isFlagEnabled } from "@/lib/experiments/flags";
import { getPublisher } from "@/lib/github/write";
import type { Role } from "@/lib/roles";
import type { OwnSprint } from "@/lib/team-plan/sprints";

/** What a team works out its sprint with: the board when its staff turned that on, and otherwise the list to pick from. Null where the work is only there to read. */
export async function loadWork(db: Db, { userId, roles, now, sprint: { id: teamId, sprint, open, coming } }: { userId: string; roles: readonly Role[]; now: Date; sprint: OwnSprint }) {
  if (!open.plan || coming) return null;
  // Without the app's key nothing can be written.
  const canPublish = (await getPublisher()) !== null;
  if (await canBrainstorm(db, { userId, roles, teamId }, now)) {
    const { page } = await loadBrainstorm(db, userId, { team: teamId, sprint }, (await getRouter()) !== null, now);
    if (page?.teamId === teamId && page.sprint === sprint) return { is: "board" as const, page, canPublish };
  }
  const pick = canPublish && (await isFlagEnabled(db, "pick_work", { personId: userId, roles })) ? await loadPick(db, userId, { teamId, sprint }, now) : null;
  return pick && { is: "pick" as const, page: pick };
}
export type Work = Awaited<ReturnType<typeof loadWork>>;

/** How many issues have something here that isn't on GitHub yet. */
export const unsentIn = (work: Work) => (work === null ? 0 : work.is === "board" ? work.page.cards.filter(({ url, changes }) => url === null || changes.length > 0).length : work.page.cards.filter(({ changed }) => changed).length);
