// Saying that a part of a weekly entry counts as evidence, and what to do better. Whoever decides about the
// fellow's level does that, and so does a TA of their section. The fellow reads it on their advancement page.

import { createHash } from "node:crypto";

import { writeAudit } from "../admin/write-audit";
import { lockManager, managesFellow, managesTeams } from "../admin/managers";
import { fellowPlaces } from "../admin/scope";
import type { Db, Tx } from "../auth/store";
import { canAnswerFor, type HomeworkViewer } from "../homework/access";
import { toClaims, DIMENSIONS, type Claim, type Claims, type Dimension } from "../homework/entry";
import type { TrackName } from "../permissions";
import { isRunning } from "../semesters";
import { badgesFrom, goesFor, LEVELS, levelLabel } from "./badges";
import type { EntryFeedback, FeedbackChange, Rounds } from "./evidence";

/** Stands for the words, the link and the turns of one part. */
export const wordsOf = (claims: Claims, part: Dimension) => createHash("sha256").update(JSON.stringify(claims[part], ["text", "link", "turns", "picked", "from", "who", "gap"])).digest("hex");

/** What the pages need to know how far an entry is. What each part said at an answer is more to read, so only a page with one fellow asks for it. */
export const FEEDBACK = { part: true, accepted: true, notYet: true, level: true, note: true, words: true, at: true } as const;
export const FEEDBACK_AND_ROUNDS = { ...FEEDBACK, claim: true, resentAt: true } as const;
type Row = { part: string; accepted: boolean; notYet: boolean; level: number | null; note: string; words: string; at: Date };
type RoundRow = Row & { claim: unknown; resentAt: Date | null };

/** The answers to one part, the first one first. */
const inOrder = <R extends Row>(rows: readonly R[], part: Dimension) => rows.filter((row) => row.part === part).sort((a, b) => a.at.getTime() - b.at.getTime());
const levelOf = ({ accepted, level }: Row) => (accepted ? (LEVELS.find((one) => one === level) ?? null) : null);

/** What the newest answer to each part says now. */
export function feedbackOn(claims: Claims, rows: readonly Row[]): EntryFeedback {
  const on = (part: Dimension) => {
    const words = wordsOf(claims, part);
    const row = inOrder(rows, part).at(-1);
    const changed = row !== undefined && row.words !== words;
    return { words, feedback: row ? { accepted: row.accepted && !changed, notYet: row.notYet, level: changed ? null : levelOf(row), note: row.note, at: row.at.toISOString(), changed } : null };
  };
  return Object.fromEntries(DIMENSIONS.map(({ id }) => [id, on(id)])) as EntryFeedback;
}

/** Every answer to each part, with what the part said then. For the same people as the feedback, and nobody else. The fellow is one of them, and reads the level too. */
export function roundsOn(claims: Claims, rows: readonly RoundRow[]): Rounds {
  const claimAt = (part: Dimension, { claim, words }: RoundRow): Claim | null => (claim !== null ? toClaims({ [part]: claim })[part] : words === wordsOf(claims, part) ? claims[part] : null);
  const on = (part: Dimension) => inOrder(rows, part).map((row) => ({ claim: claimAt(part, row), accepted: row.accepted, notYet: row.notYet, level: levelOf(row), note: row.note, at: row.at.toISOString(), resentAt: row.resentAt?.toISOString() ?? null }));
  return Object.fromEntries(DIMENSIONS.map(({ id }) => [id, on(id)])) as Rounds;
}

export type FeedbackResult = { ok: true } | { ok: false; status: 404 | 409; message: string };

const NOT_THERE = { ok: false, status: 404, message: "That entry isn't there, or it isn't yours to answer." } as const;
const CHANGED = { ok: false, status: 409, message: "This part changed since you opened the page. It shows the latest now, so look again." } as const;

const MOVED = { ok: false, status: 409, message: "Their level changed since you opened the page, so this would count for another one. It shows the latest now, so look again." } as const;

const ENTRY = { status: true, claims: true, userId: true, item: { select: { kind: true, week: true, semesterId: true, track: true, sectionId: true } } } as const;
const isTurnedIn = (entry: { status: string; item: { kind: string } } | null) => entry?.status === "SUBMITTED" && entry.item.kind === "ENTRY";
/** Since when someone is at their level. Null when they never moved up. */
export const levelAtOf = async (db: Pick<Db | Tx, "badge">, userId: string): Promise<Date | null> => (await db.badge.findUnique({ where: { userId_kind: { userId, kind: "LEVEL" } }, select: { levelAt: true } }))?.levelAt ?? null;
/** The fellow can save at the same moment, and two people can answer. The second one waits here, and then sees what the first did. */
export const lockEntry = (tx: Tx, id: string) => tx.$queryRaw`SELECT "id" FROM "submissions" WHERE "id" = ${id} FOR UPDATE`;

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
    const whose = await tx.submission.findUnique({ where: { id: change.submissionId }, select: { userId: true } });
    if (!whose) return NOT_THERE;
    // Removing an account locks the same row and deletes its feedback (lib/admin/remove-account.ts). So nobody gets an answer after that, and nobody
    // gives one with an account that's gone. Before the lock on the entry, as in giveFeedback.
    const accounts = await tx.$queryRaw<{ status: string }[]>`SELECT status::text AS status FROM users WHERE id = ANY(${[...new Set([viewer.userId, whose.userId])]}) ORDER BY id FOR SHARE`;
    if (accounts.some(({ status }) => status === "CLOSED")) return NOT_THERE;
    await lockEntry(tx, change.submissionId);
    const entry = await tx.submission.findUnique({
      where: { id: change.submissionId },
      select: { ...ENTRY, user: { select: { status: true, sectionMemberships: { where: { role: "FELLOW" }, select: { section: { select: { id: true, semesterId: true, track: true } } } } } } },
    });
    if (!entry || !isTurnedIn(entry)) return NOT_THERE;
    const { semesterId, track, sectionId } = entry.item;
    if (!canAnswerFor(viewer, { userId: entry.userId, authorClosed: entry.user.status === "CLOSED", semesterId, track, sectionId, authorSections: entry.user.sectionMemberships.map(({ section }) => section) }) || !(await isRunning(tx, semesterId, now))) return NOT_THERE;
    return save(tx, viewer.userId, entry, change, now);
  });
}

type EntryToAnswer = { userId: string; claims: unknown; item: { week: number; track: TrackName } };

const no = (message: string) => ({ ok: false, status: 409, message }) as const;

async function save(tx: Tx, actorId: string, entry: EntryToAnswer, { submissionId, part, says, note = "", seen }: FeedbackChange, now: Date): Promise<FeedbackResult> {
  const claims = toClaims(entry.claims);
  const words = wordsOf(claims, part);
  const before = await tx.evidenceFeedback.findFirst({ where: { submissionId, part }, orderBy: { at: "desc" }, select: FEEDBACK });
  if (words !== seen.words || (before?.at.toISOString() ?? null) !== seen.at) return CHANGED;
  const next = goesFor(badgesFrom(await tx.badge.findMany({ where: { userId: entry.userId, kind: "LEVEL" }, select: { kind: true, level: true } })).level);
  if (next !== seen.goesFor) return MOVED;
  /** The last answer is about what the part says now. */
  const same = before !== null && before.words === words;
  const was = same && before.accepted;
  const [accepted, notYet] = [says === "accepted", says === "not-yet"];
  if (accepted && claims[part].text.trim() === "") return no("There's nothing written in this part.");
  if (notYet && !note) return no("Say what's missing, so they know what to change.");
  if (says === "note" && !note) return no("Write a note first.");
  // It stays open until it's accepted, so a note alone can't close it.
  if (says === "note" && before?.notYet) return no("They're still working on this part. Accept it, or say what's still missing.");
  if (says === "taken-back" && before && !same) return no("They changed this part since that answer. Say what you think of it now.");
  // One that stands keeps the level it was accepted for, also after they moved up.
  const shows = !accepted ? null : ((was ? levelOf(before) : null) ?? next);

  // Always later than the last answer, because the newest one counts.
  const at = before && now <= before.at ? new Date(before.at.getTime() + 1) : now;
  const last = before && { submissionId_part_at: { submissionId, part, at: before.at } };
  if (says === "taken-back") {
    if (!last) return { ok: true };
    await tx.evidenceFeedback.delete({ where: last });
  } else if (last && same && before.accepted === accepted && before.notYet === notYet) {
    // The same answer to the same words, with another note or level, is that answer put right.
    await tx.evidenceFeedback.update({ where: last, data: { level: shows, note, at, resentAt: null } });
  } else await tx.evidenceFeedback.create({ data: { submissionId, part, accepted, notYet, level: shows, note, words, claim: claims[part], at } });

  const [isNew, named] = accepted ? [!(was && before.level === shows), "evidence.accepted"] : notYet ? [!(same && before.notYet), "evidence.not_yet"] : [was, "evidence.taken_back"];
  const action = isNew ? named : "evidence.note_changed";
  await writeAudit(tx, { actorId, action, targetType: "user", targetId: entry.userId, metadata: { part, week: entry.item.week, track: entry.item.track, ...(shows ? { level: levelLabel(shows) } : {}) } });
  return { ok: true };
}
