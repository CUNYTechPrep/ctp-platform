import type { Db } from "../auth/store";
import { lockCohort, LONG_WRITE } from "./long-write";
import { writeAudit } from "../admin/write-audit";

/**
 * Shows a draft version to fellows, with its settings. Fellows who already
 * started keep the version they started with. "newer" means that a later version
 * is out, so publishing this one would change nothing but the settings.
 * "newer-draft" means that nothing is out yet and a later import may have changed
 * who gets it or what it opens after, so this isn't what the instructor looked at.
 * "opens-after" means that Part 1 isn't out, so nobody could open this one yet.
 * "drawn-differently" means that fellows may already have answers this one can't show.
 */
export async function publishVersion(db: Db, versionId: string, actorId: string | null): Promise<"published" | "already" | "newer" | "newer-draft" | "drawn-differently" | "opens-after" | "missing"> {
  const version = await db.homeworkVersion.findUnique({ where: { id: versionId }, select: { itemId: true, number: true, diagrams: true, hintsOn: true, interviewerOn: true, item: { select: { cohortId: true } } } });
  if (!version) return "missing";
  return db.$transaction(async (tx) => {
    // The same lock an import takes, so neither one works from what the other is changing.
    await lockCohort(tx, version.item.cohortId);
    if (await tx.homeworkVersion.findFirst({ where: { id: versionId, publishedAt: { not: null } }, select: { id: true } })) return "already";
    if (await tx.homeworkVersion.findFirst({ where: { itemId: version.itemId, number: { gt: version.number }, publishedAt: { not: null } }, select: { id: true } })) return "newer";
    // Once something is out, an import can't change those settings, so an older draft is safe then.
    const isFirst = !(await tx.homeworkVersion.findFirst({ where: { itemId: version.itemId, publishedAt: { not: null } }, select: { id: true } }));
    if (isFirst && (await tx.homeworkVersion.findFirst({ where: { itemId: version.itemId, number: { gt: version.number } }, select: { id: true } }))) return "newer-draft";
    if (await tx.homeworkVersion.findFirst({ where: { itemId: version.itemId, diagrams: { not: version.diagrams }, publishedAt: { not: null } }, select: { id: true } })) return "drawn-differently";
    const { opensAfterId } = await tx.homeworkItem.findUniqueOrThrow({ where: { id: version.itemId }, select: { opensAfterId: true } });
    if (opensAfterId && !(await tx.homeworkVersion.findFirst({ where: { itemId: opensAfterId, publishedAt: { not: null } }, select: { id: true } }))) return "opens-after";
    await tx.homeworkVersion.update({ where: { id: versionId }, data: { publishedAt: new Date() } });
    await tx.homeworkItem.update({ where: { id: version.itemId }, data: { diagrams: version.diagrams, hintsOn: version.hintsOn, interviewerOn: version.interviewerOn } });
    await writeAudit(tx, { action: "homework.published", actorId, targetType: "homework_item", targetId: version.itemId, metadata: { version: version.number } });
    return "published";
    // It can have a long import to wait for.
  }, LONG_WRITE);
}
