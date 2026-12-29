import type { Db } from "../auth/store";
import { lockCohort, LONG_WRITE } from "./long-write";
import { loadOutPerSection } from "./out";
import { writeAudit } from "../admin/write-audit";

/**
 * Shows a version to fellows now, in every section or in the ones asked for. Fellows
 * who already started keep the version they started with. "newer" means that a later version
 * is out, so publishing this one would change nothing.
 * "newer-draft" means that nothing is out yet and a later import may have changed
 * who gets it or what it opens after, so this isn't what the instructor looked at.
 * "opens-after" means that Part 1 isn't out there, so nobody could open this one yet.
 * "pick-sections" and "quiz-closed" are for a quiz: it opens section by section, and only once in each.
 * "drawn-differently" means that fellows may already have answers this one can't show.
 */
export async function publishVersion(db: Db, versionId: string, actorId: string | null, { sectionIds, now = new Date() }: { /** All of them when it's left out. */ sectionIds?: string[]; now?: Date } = {}): Promise<"published" | "already" | "newer" | "newer-draft" | "drawn-differently" | "opens-after" | "pick-sections" | "quiz-closed" | "missing"> {
  const version = await db.homeworkVersion.findUnique({ where: { id: versionId }, select: { itemId: true, number: true, diagrams: true, hintsOn: true, interviewerOn: true, item: { select: { cohortId: true, quiz: true } } } });
  if (!version) return "missing";
  const { itemId, number } = version;
  return db.$transaction(async (tx) => {
    // The same lock an import takes, so neither one works from what the other is changing.
    await lockCohort(tx, version.item.cohortId);
    const [{ versions, opensAfterId }, everywhere] = await Promise.all([
      tx.homeworkItem.findUniqueOrThrow({ where: { id: itemId }, select: { opensAfterId: true, versions: { select: { id: true, number: true, diagrams: true, publishedAt: true } } } }),
      loadOutPerSection(tx, itemId, now),
    ]);
    const sections = sectionIds ? everywhere.filter(({ sectionId }) => sectionIds.includes(sectionId)) : everywhere;
    if (sectionIds && (sections.length === 0 || sections.length !== new Set(sectionIds).size)) return "missing";
    // A quiz opens in the sections someone picked, and never in one that's added later.
    const { quiz } = version.item;
    if (quiz && !sectionIds) return "pick-sections";
    if (quiz && (await tx.quizClosing.count({ where: { itemId, sectionId: { in: sections.map(({ sectionId }) => sectionId) } } })) > 0) return "quiz-closed";
    const forAll = !quiz && sections.length === everywhere.length;
    /** Every version that's out anywhere. */
    const out = versions.filter(({ id, publishedAt }) => publishedAt !== null || everywhere.some((section) => section.out?.versionIds.includes(id)));
    if (forAll ? versions.some(({ id, publishedAt }) => id === versionId && publishedAt !== null) : sections.every((section) => section.out?.versionIds.includes(versionId))) return "already";
    if (sections.length > 0 ? sections.every((section) => section.out !== null && section.out.newest.number > number) : out.some((other) => other.number > number)) return "newer";
    // Once something is out, an import can't change those settings, so an older draft is safe then.
    if (out.length === 0 && versions.some((other) => other.number > number)) return "newer-draft";
    if (out.some(({ diagrams }) => diagrams !== version.diagrams)) return "drawn-differently";
    if (opensAfterId) {
      const first = await loadOutPerSection(tx, opensAfterId, now);
      if (sections.length > 0 ? sections.some(({ sectionId }) => !first.find((one) => one.sectionId === sectionId)?.out) : !(await tx.homeworkVersion.findFirst({ where: { itemId: opensAfterId, publishedAt: { not: null } }, select: { id: true } }))) return "opens-after";
    }
    // For all of them it also counts for a section that's added later.
    if (forAll) await tx.homeworkVersion.update({ where: { id: versionId }, data: { publishedAt: now } });
    else await tx.homeworkPublication.createMany({ data: sections.map(({ sectionId }) => ({ versionId, sectionId, publishedAt: now })), skipDuplicates: true });
    await tx.homeworkItem.update({ where: { id: itemId }, data: { diagrams: version.diagrams, hintsOn: version.hintsOn, interviewerOn: version.interviewerOn } });
    await writeAudit(tx, { action: "homework.published", actorId, targetType: "homework_item", targetId: itemId, metadata: { version: number, ...(forAll ? {} : { sections: sections.map(({ sectionId }) => sectionId) }) } });
    return "published";
    // It can have a long import to wait for.
  }, LONG_WRITE);
}
