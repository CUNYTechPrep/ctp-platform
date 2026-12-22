import type { Db } from "../auth/store";

/** Shows a draft version to fellows. Fellows who already started keep the version they started with. */
export async function publishVersion(db: Db, versionId: string, actorId: string | null): Promise<"published" | "already" | "missing"> {
  const version = await db.homeworkVersion.findUnique({ where: { id: versionId }, select: { itemId: true, number: true } });
  if (!version) return "missing";
  return db.$transaction(async (tx) => {
    const { count } = await tx.homeworkVersion.updateMany({ where: { id: versionId, publishedAt: null }, data: { publishedAt: new Date() } });
    if (count === 0) return "already";
    await tx.auditLog.create({ data: { action: "homework.published", actorId, targetType: "homework_item", targetId: version.itemId, metadata: { version: version.number } } });
    return "published";
  });
}
