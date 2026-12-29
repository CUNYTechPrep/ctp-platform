// Saying that a part of a weekly entry counts as evidence, and what to do better. Whoever decides about the
// fellow's level does that, and so does a TA of their section. The fellow reads it on their advancement page.

import { createHash } from "node:crypto";

import { writeAudit } from "../admin/write-audit";
import { lockManager, managesFellow, managesTeams } from "../admin/managers";
import { fellowPlaces } from "../admin/scope";
import type { Db, Tx } from "../auth/store";
import { canAnswerFor, type HomeworkViewer } from "../homework/access";
import { toClaims, DIMENSIONS, type Claims, type Dimension } from "../homework/entry";
import type { TrackName } from "../permissions";
import { LEVELS, levelLabel } from "./badges";
import type { EntryFeedback, FeedbackChange } from "./evidence";

/** Stands for the words, the link and the turns of one part. */
export const wordsOf = (claims: Claims, part: Dimension) => createHash("sha256").update(JSON.stringify(claims[part], ["text", "link", "turns", "picked", "from", "who", "gap"])).digest("hex");

type Row = { part: string; accepted: boolean; level: number | null; note: string; words: string; at: Date };

export function feedbackOn(claims: Claims, rows: readonly Row[]): EntryFeedback {
  const on = (part: Dimension) => {
    const words = wordsOf(claims, part);
    const row = rows.find((one) => one.part === part);
    const changed = row !== undefined && row.words !== words;
    return { words, feedback: row ? { accepted: row.accepted && !changed, level: row.accepted && !changed ? (LEVELS.find((level) => level === row.level) ?? null) : null, note: row.note, at: row.at.toISOString(), changed } : null };
  };
  return Object.fromEntries(DIMENSIONS.map(({ id }) => [id, on(id)])) as EntryFeedback;
}

/** For the fellow who wrote it. Which level each part shows is for whoever decides, and the fellow hears that from them. */
export const forTheFellow = (feedback: EntryFeedback) =>
  Object.fromEntries(Object.entries(feedback).map(([part, one]) => [part, one.feedback ? { ...one, feedback: { ...one.feedback, level: null } } : one])) as EntryFeedback;

export type FeedbackResult = { ok: true } | { ok: false; status: 404 | 409; message: string };

const NOT_THERE = { ok: false, status: 404, message: "That entry isn't there, or it isn't yours to answer." } as const;
const CHANGED = { ok: false, status: 409, message: "This part changed since you opened the page. It shows the latest now, so look again." } as const;

const ENTRY = { status: true, claims: true, userId: true, item: { select: { kind: true, week: true, semesterId: true, track: true, sectionId: true } } } as const;
const isTurnedIn = (entry: { status: string; item: { kind: string } } | null) => entry?.status === "SUBMITTED" && entry.item.kind === "ENTRY";
/** The fellow can save at the same moment, and two people can answer. The second one waits here, and then sees what the first did. */
const lockEntry = (tx: Tx, id: string) => tx.$queryRaw`SELECT "id" FROM "submissions" WHERE "id" = ${id} FOR UPDATE`;

/** From the staff of the fellow's track, or an instructor. Saves it and writes it to the audit log, or does neither. */
export async function giveFeedback(db: Db, { actorId, ...change }: FeedbackChange & { actorId: string }, now = new Date()): Promise<FeedbackResult> {
  const { submissionId } = change;
  return db.$transaction(async (tx): Promise<FeedbackResult> => {
    const whose = await tx.submission.findUnique({ where: { id: submissionId }, select: { userId: true } });
    if (!whose || whose.userId === actorId) return NOT_THERE;
    const { userId } = whose;
    const manager = await lockManager(tx, actorId, [userId], now);
    if (!manager) return NOT_THERE;
    await lockEntry(tx, submissionId);
    const places = fellowPlaces(now);
    const [entry, person] = [
      await tx.submission.findUnique({ where: { id: submissionId }, select: ENTRY }),
      await tx.user.findUnique({ where: { id: userId }, select: { status: true, cohortMemberships: { ...places, select: { ...places.select, cohortId: true } } } }),
    ];
    if (!entry || !isTurnedIn(entry) || !person || person.status === "CLOSED") return NOT_THERE;
    if (!managesFellow(manager, person.cohortMemberships, now) || !managesTeams(manager, entry.item)) return NOT_THERE;
    return save(tx, actorId, entry, change, now);
  });
}

/** From a TA of the fellow's section, or an instructor, where they read the homework. Whoever may answer for an excuse there may answer this. */
export async function giveFeedbackAsReviewer(db: Db, viewer: HomeworkViewer, change: FeedbackChange, now = new Date()): Promise<FeedbackResult> {
  return db.$transaction(async (tx): Promise<FeedbackResult> => {
    await lockEntry(tx, change.submissionId);
    const entry = await tx.submission.findUnique({
      where: { id: change.submissionId },
      select: { ...ENTRY, user: { select: { status: true, sectionMemberships: { where: { role: "FELLOW" }, select: { section: { select: { id: true, semesterId: true, track: true } } } } } } },
    });
    if (!entry || !isTurnedIn(entry)) return NOT_THERE;
    const { semesterId, track, sectionId } = entry.item;
    if (!canAnswerFor(viewer, { userId: entry.userId, authorClosed: entry.user.status === "CLOSED", semesterId, track, sectionId, authorSections: entry.user.sectionMemberships.map(({ section }) => section) })) return NOT_THERE;
    return save(tx, viewer.userId, entry, change, now);
  });
}

type EntryToAnswer = { userId: string; claims: unknown; item: { week: number; track: TrackName } };

async function save(tx: Tx, actorId: string, entry: EntryToAnswer, { submissionId, part, accepted, level = null, note = "", seen }: FeedbackChange, now: Date): Promise<FeedbackResult> {
  const claims = toClaims(entry.claims);
  const words = wordsOf(claims, part);
  const before = await tx.evidenceFeedback.findUnique({ where: { submissionId_part: { submissionId, part } } });
  if (words !== seen.words || (before?.at.toISOString() ?? null) !== seen.at) return CHANGED;
  if (accepted && claims[part].text.trim() === "") return { ok: false, status: 409, message: "There's nothing written in this part." };
  const was = before?.accepted === true && before.words === words;
  // Only a note on something that was accepted before there were levels goes without one.
  if (accepted && level === null && !(was && before.level === null)) return { ok: false, status: 409, message: "Pick the level it shows." };
  const shows = accepted ? level : null;

  const where = { submissionId_part: { submissionId, part } };
  if (accepted || note) await tx.evidenceFeedback.upsert({ where, update: { accepted, level: shows, note, words, at: now }, create: { submissionId, part, accepted, level: shows, note, words, at: now } });
  else if (before) await tx.evidenceFeedback.delete({ where });
  else return { ok: true };

  await writeAudit(tx, { actorId, action: accepted === was && shows === (was ? before.level : null) ? "evidence.note_changed" : accepted ? "evidence.accepted" : "evidence.taken_back", targetType: "user", targetId: entry.userId, metadata: { part, week: entry.item.week, track: entry.item.track, ...(shows ? { level: levelLabel(shows) } : {}) } });
  return { ok: true };
}
