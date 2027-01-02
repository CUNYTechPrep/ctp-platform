// Saving and reading the notes after a promotion call. Whoever decides about a fellow's level sends them, and the fellow reads them on their
// advancement page. Nothing is emailed.

import { loadOwnClasses } from "../attendance/service";
import { lockManager, managesFellow, managesTeams } from "../admin/managers";
import { fellowPlaces } from "../admin/scope";
import { writeAudit } from "../admin/write-audit";
import type { Db } from "../auth/store";
import type { TrackName } from "../permissions";
import { sprintWeeks } from "../team-badges/board";
import { TEAM_BADGES } from "../team-badges/sets";
import type { PromotionNote, PromotionNoteChange } from "./promotion-note";
import { sprintsOver } from "./ready";

/** `sentAt` is when the note that's there now was sent, or null without one. */
export type NoteResult = { ok: true; sentAt: string | null } | { ok: false; status: 404 | 409; message: string };
const NOT_THERE = { ok: false, status: 404, message: "That fellow isn't there, or they aren't yours to write to." } as const;

/** Sends a note, changes the one that was sent, or takes it back. It's written to the audit log without its words. */
export async function sendNote(db: Db, { actorId, userId, semesterId, sprint, text, northStar, seen }: PromotionNoteChange & { actorId: string }, now = new Date()): Promise<NoteResult> {
  return db.$transaction(async (tx): Promise<NoteResult> => {
    if (userId === actorId) return NOT_THERE;
    // Two people can send at once. The second waits here, and then sees what the first did.
    const manager = await lockManager(tx, actorId, [userId], now);
    if (!manager) return NOT_THERE;
    const places = fellowPlaces(now);
    const person = await tx.user.findUnique({ where: { id: userId }, select: { status: true, cohortMemberships: { ...places, select: { ...places.select, cohortId: true } } } });
    if (!person || person.status === "CLOSED" || !managesFellow(manager, person.cohortMemberships, now)) return NOT_THERE;
    const section = await tx.section.findFirst({ where: { semesterId, members: { some: { userId, role: "FELLOW" } } }, select: { id: true, track: true } });
    const sprints = section && TEAM_BADGES[section.track]?.sprints;
    if (!section || !sprints || !managesTeams(manager, { semesterId, track: section.track })) return NOT_THERE;
    const last = sprintWeeks(sprints, sprint).at(-1);
    // The classes they went to, as on the page that offers the note. Someone who changed sections can have had their last one in the other section.
    const classes = await loadOwnClasses(tx, userId, { semesterId, track: section.track, sectionId: section.id });
    if (sprint > sprints.count || !sprintsOver(section.track, classes, now).some(({ weeks }) => weeks.at(-1) === last)) return { ok: false, status: 409, message: "That sprint isn't over yet." };

    const where = { userId_semesterId_sprint: { userId, semesterId, sprint } };
    const before = await tx.promotionNote.findUnique({ where, select: { sentAt: true, text: true, northStar: true } });
    if ((before?.sentAt.toISOString() ?? null) !== seen) return { ok: false, status: 409, message: "Someone else changed this note since you opened the page. It shows the latest now." };
    const star = northStar || null;
    // Without words there's no note, so nothing of it stays.
    if (text === (before?.text ?? "") && (!text || star === before?.northStar)) return { ok: true, sentAt: seen };
    if (text) await tx.promotionNote.upsert({ where, update: { text, northStar: star, sentAt: now }, create: { userId, semesterId, sprint, track: section.track, text, northStar: star, sentAt: now } });
    else await tx.promotionNote.delete({ where });
    await writeAudit(tx, { actorId, action: !text ? "evidence.summary_taken_back" : before ? "evidence.summary_changed" : "evidence.summary_sent", targetType: "user", targetId: userId, metadata: { sprint, track: section.track } });
    return { ok: true, sentAt: text ? now.toISOString() : null };
  });
}

/** The notes that were sent to a fellow, the newest first. `reads` leaves out the tracks that aren't the reader's. */
export async function loadNotes(db: Db, userId: string, semesterIds: string[], reads: (place: { semesterId: string; track: TrackName }) => boolean = () => true): Promise<PromotionNote[]> {
  const rows = await db.promotionNote.findMany({ where: { userId, semesterId: { in: semesterIds } }, orderBy: [{ sentAt: "desc" }], select: { semesterId: true, sprint: true, track: true, text: true, northStar: true, sentAt: true } });
  return rows.filter(reads).flatMap(({ semesterId, sprint, track, text, northStar, sentAt }) => {
    const sprints = TEAM_BADGES[track]?.sprints;
    return sprints ? [{ semesterId, sprint, weeks: sprintWeeks(sprints, sprint), text, northStar, sentAt: sentAt.toISOString() }] : [];
  });
}
