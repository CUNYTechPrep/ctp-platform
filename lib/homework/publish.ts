import type { Db } from "../auth/store";

/**
 * Shows a draft version to fellows, with its settings. Fellows who already
 * started keep the version they started with. "newer" means that a later version
 * is out, so publishing this one would change nothing but the settings.
 */
export async function publishVersion(db: Db, versionId: string, actorId: string | null): Promise<"published" | "already" | "newer" | "missing"> {
  const version = await db.homeworkVersion.findUnique({ where: { id: versionId }, select: { itemId: true, number: true, diagrams: true, hintsOn: true } });
  if (!version) return "missing";
  return db.$transaction(async (tx) => {
    // One at a time for an item, so two versions can't both think they're the newest.
    await tx.$executeRaw`SELECT 1 FROM "homework_items" WHERE "id" = ${version.itemId} FOR UPDATE`;
    if (await tx.homeworkVersion.findFirst({ where: { itemId: version.itemId, number: { gt: version.number }, publishedAt: { not: null } }, select: { id: true } })) return "newer";
    const { count } = await tx.homeworkVersion.updateMany({ where: { id: versionId, publishedAt: null }, data: { publishedAt: new Date() } });
    if (count === 0) return "already";
    await tx.homeworkItem.update({ where: { id: version.itemId }, data: { diagrams: version.diagrams, hintsOn: version.hintsOn } });
    await tx.auditLog.create({ data: { action: "homework.published", actorId, targetType: "homework_item", targetId: version.itemId, metadata: { version: version.number } } });
    return "published";
  });
}
