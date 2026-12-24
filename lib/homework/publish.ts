import type { Db } from "../auth/store";

/**
 * Shows a draft version to fellows, with its settings. Fellows who already
 * started keep the version they started with. "newer" means that a later version
 * is out, so publishing this one would change nothing but the settings.
 * "opens-after" means that Part 1 isn't out, so nobody could open this one yet.
 * "drawn-differently" means that fellows may already have answers this one can't show.
 */
export async function publishVersion(db: Db, versionId: string, actorId: string | null): Promise<"published" | "already" | "newer" | "drawn-differently" | "opens-after" | "missing"> {
  const version = await db.homeworkVersion.findUnique({ where: { id: versionId }, select: { itemId: true, number: true, diagrams: true, hintsOn: true, interviewerOn: true, item: { select: { cohortId: true } } } });
  if (!version) return "missing";
  return db.$transaction(async (tx) => {
    // The same lock an import takes, so neither one works from what the other is changing.
    await tx.$executeRaw`SELECT 1 FROM "cohorts" WHERE "id" = ${version.item.cohortId} FOR UPDATE`;
    if (await tx.homeworkVersion.findFirst({ where: { id: versionId, publishedAt: { not: null } }, select: { id: true } })) return "already";
    if (await tx.homeworkVersion.findFirst({ where: { itemId: version.itemId, number: { gt: version.number }, publishedAt: { not: null } }, select: { id: true } })) return "newer";
    if (await tx.homeworkVersion.findFirst({ where: { itemId: version.itemId, diagrams: { not: version.diagrams }, publishedAt: { not: null } }, select: { id: true } })) return "drawn-differently";
    const { opensAfterId } = await tx.homeworkItem.findUniqueOrThrow({ where: { id: version.itemId }, select: { opensAfterId: true } });
    if (opensAfterId && !(await tx.homeworkVersion.findFirst({ where: { itemId: opensAfterId, publishedAt: { not: null } }, select: { id: true } }))) return "opens-after";
    await tx.homeworkVersion.update({ where: { id: versionId }, data: { publishedAt: new Date() } });
    await tx.homeworkItem.update({ where: { id: version.itemId }, data: { diagrams: version.diagrams, hintsOn: version.hintsOn, interviewerOn: version.interviewerOn } });
    await tx.auditLog.create({ data: { action: "homework.published", actorId, targetType: "homework_item", targetId: version.itemId, metadata: { version: version.number } } });
    return "published";
  });
}
