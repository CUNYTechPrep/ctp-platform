// Flagging a fellow's answer to share in a homework review class, with a note
// for them. Whoever may read the work may flag it. The fellow sees the flag and
// the note, and other fellows see neither.

import type { Db } from "../auth/store";
import { notDroppedFrom } from "../cohorts/dropped";
import { canReadSubmission, type HomeworkViewer, type ReviewSection } from "./access";
import type { HomeworkKindName } from "./problem-files";
import { canBeShared, hasItem, type HomeworkReview } from "./share-state";
import { writeAudit } from "../admin/write-audit";

/** Flags an answer, or changes the note on it. With null the flag goes away, and its note with it. */
export async function flagToShare(db: Db, viewer: HomeworkViewer, submissionId: string, note: string | null): Promise<"saved" | "missing" | "not-turned-in"> {
  const submission = await db.submission.findUnique({
    where: { id: submissionId },
    select: { userId: true, itemId: true, status: true, item: { select: { kind: true, semesterId: true, sectionId: true } }, user: { select: { status: true, sectionMemberships: { where: { role: "FELLOW" }, select: { section: { select: { id: true, semesterId: true } } } } } } },
  });
  if (!submission || submission.userId === viewer.userId || submission.user.status === "CLOSED") return "missing";
  const { userId, itemId, status, item, user } = submission;
  if (!canBeShared(item.kind) || !canReadSubmission(viewer, { userId, authorClosed: false, semesterId: item.semesterId, sectionId: item.sectionId, authorSections: user.sectionMemberships.map(({ section }) => section) })) return "missing";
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

/** What's flagged in a section, for one review class or all of it, in the order of the homework. */
export async function loadFlagged(db: Db, section: ReviewSection, review: HomeworkReview | null): Promise<FlaggedAnswer[]> {
  const rows = await db.shareFlag.findMany({
    where: {
      submission: {
        user: { status: { not: "CLOSED" }, ...notDroppedFrom(section.cohortId) },
        // Homework for this section only stays on its list when its fellow moves.
        OR: [{ item: { sectionId: section.id } }, { item: { sectionId: null }, user: { sectionMemberships: { some: { sectionId: section.id, role: "FELLOW" } } } }],
        item: { semesterId: section.semesterId, ...(review && { kind: review.kind, week: { gte: review.from, lte: review.to } }) },
      },
    },
    orderBy: [{ submission: { item: { week: "asc" } } }, { submission: { item: { position: "asc" } } }, { submission: { user: { name: "asc" } } }],
    select: { note: true, submission: { select: { id: true, user: { select: { name: true, sectionMemberships: { where: { role: "FELLOW" }, select: { section: { select: { id: true } } } } } }, version: { select: { title: true } }, item: { select: { week: true, kind: true, sectionId: true } } } } },
  });
  return rows.map(({ note, submission: { id, user, version, item } }) => ({ submissionId: id, fellow: user.name.trim() || "No name", left: !hasItem(item.sectionId, user.sectionMemberships.map((membership) => membership.section)), week: item.week, title: version.title, kind: item.kind, note }));
}
