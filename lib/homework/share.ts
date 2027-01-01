// Flagging a fellow's answer to share in class, with a note for them. Whoever may read the work may flag it. The fellow sees the flag and
// the note, and other fellows see neither.

import type { Db } from "../auth/store";
import { closedByMoving } from "../badges/evidence";
import { notDroppedFrom } from "../cohorts/dropped";
import { canAnswerFor, reviewSections, type HomeworkViewer, type ReviewSection } from "./access";
import type { HomeworkKindName } from "./problem-files";
import { canBeShared, hasItem } from "./share-state";
import { writeAudit } from "../admin/write-audit";

/** Flags an answer, or changes the note on it. With null the flag goes away, and its note with it. */
export async function flagToShare(db: Db, viewer: HomeworkViewer, submissionId: string, note: string | null): Promise<"saved" | "missing" | "not-turned-in"> {
  const submission = await db.submission.findUnique({
    where: { id: submissionId },
    select: { userId: true, itemId: true, status: true, item: { select: { kind: true, semesterId: true, track: true, sectionId: true } }, user: { select: { status: true, sectionMemberships: { where: { role: "FELLOW" }, select: { section: { select: { id: true, semesterId: true, track: true } } } } } } },
  });
  if (!submission || submission.userId === viewer.userId || submission.user.status === "CLOSED") return "missing";
  const { userId, itemId, status, item, user } = submission;
  if (!canBeShared(item.kind) || !canAnswerFor(viewer, { userId, authorClosed: false, semesterId: item.semesterId, track: item.track, sectionId: item.sectionId, authorSections: user.sectionMemberships.map(({ section }) => section) })) return "missing";
  if (note !== null && status !== "SUBMITTED") return "not-turned-in";
  await db.$transaction(async (tx) => {
    // Two people can press the button at once. The second waits here, and then sees what the first did.
    await tx.$queryRaw`SELECT id FROM submissions WHERE id = ${submissionId} FOR NO KEY UPDATE`;
    const before = await tx.shareFlag.findUnique({ where: { submissionId }, select: { note: true } });
    if ((before?.note ?? null) === note) return;
    if (note === null) await tx.shareFlag.delete({ where: { submissionId } });
    else {
      const flag = { note, flaggedById: viewer.userId };
      await tx.shareFlag.upsert({ where: { submissionId }, update: flag, create: { submissionId, ...flag } });
    }
    // Only that there's a note or another one, never what it says.
    const action = note === null ? "share_flag.removed" : before ? "share_flag.note_changed" : "share_flag.added";
    await writeAudit(tx, { actorId: viewer.userId, action, targetType: "user", targetId: userId, metadata: { itemId, submissionId } });
  });
  return "saved";
}

export type FlaggedAnswer = { submissionId: string; fellow: string; /** Moved to another section since, so they aren't in this class. */ left: boolean; week: number; title: string; kind: HomeworkKindName; note: string };

/** Homework for this section only stays on its list when its fellow moves. */
const flaggedIn = (section: ReviewSection, kind: HomeworkKindName | null) => ({
  submission: {
    user: { status: { not: "CLOSED" as const }, ...notDroppedFrom(section.cohortId) },
    OR: [{ item: { sectionId: section.id } }, { item: { sectionId: null }, user: { sectionMemberships: { some: { sectionId: section.id, role: "FELLOW" as const } } } }],
    item: { semesterId: section.semesterId, ...(kind && { kind }) },
  },
});

/** How many are flagged in a section. */
export const countFlagged = (db: Db, section: ReviewSection): Promise<number> => db.shareFlag.count({ where: flaggedIn(section, null) });

/** The sections this person teaches that have something flagged. */
export async function flaggedSections(db: Db, viewer: HomeworkViewer): Promise<{ slug: string; name: string; count: number }[]> {
  if (!viewer.places.some(({ role }) => role !== "FELLOW")) return [];
  const sections = await reviewSections(db, viewer);
  const counted = await Promise.all(sections.map(async (section) => ({ slug: section.slug, name: section.name, count: await countFlagged(db, section) })));
  return counted.filter(({ count }) => count > 0);
}

/** The sections they answer for with claims that got "not yet" and came again. Those can be from any week, and the list of a section opens on the newest one. */
export async function sentAgainSections(db: Db, viewer: HomeworkViewer): Promise<{ slug: string; name: string; count: number }[]> {
  if (!viewer.places.some(({ role }) => role !== "FELLOW")) return [];
  const sections = (await reviewSections(db, viewer)).filter(({ mayAnswer }) => mayAnswer);
  const counted = await Promise.all(
    sections.map(async (section) => {
      const { user, OR, item } = flaggedIn(section, "ENTRY").submission;
      // Someone who changed tracks has entries that only the other track answers.
      const about = { user, OR, item: { ...item, track: section.track }, userId: { not: viewer.userId } };
      const entries = await db.submission.findMany({
        where: { ...about, status: "SUBMITTED", feedback: { some: { notYet: true, resentAt: { not: null } } } },
        select: { feedback: { orderBy: { at: "asc" }, select: { part: true, at: true, notYet: true, resentAt: true } }, user: { select: { badges: { where: { kind: "LEVEL" }, select: { levelAt: true } } } } },
      });
      const open = entries.flatMap(({ feedback, user: { badges } }) => {
        // Only the newest answer to a part counts.
        const newest = [...new Map(feedback.map((answer) => [answer.part, answer])).values()];
        return newest.filter(({ notYet, resentAt, at }) => notYet && resentAt !== null && !closedByMoving({ notYet, at: at.toISOString() }, badges[0]?.levelAt ?? null));
      });
      return { slug: section.slug, name: section.name, count: open.length };
    }),
  );
  return counted.filter(({ count }) => count > 0);
}

/** What's flagged in a section, of one kind or all of it. The one flagged last comes first. */
export async function loadFlagged(db: Db, section: ReviewSection, kind: HomeworkKindName | null): Promise<FlaggedAnswer[]> {
  const rows = await db.shareFlag.findMany({
    where: flaggedIn(section, kind),
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    select: { note: true, submission: { select: { id: true, user: { select: { name: true, sectionMemberships: { where: { role: "FELLOW" }, select: { section: { select: { id: true } } } } } }, version: { select: { title: true } }, item: { select: { week: true, kind: true, sectionId: true } } } } },
  });
  return rows.map(({ note, submission: { id, user, version, item } }) => ({ submissionId: id, fellow: user.name.trim() || "No name", left: !hasItem(item.sectionId, user.sectionMemberships.map((membership) => membership.section)), week: item.week, title: version.title, kind: item.kind, note }));
}
