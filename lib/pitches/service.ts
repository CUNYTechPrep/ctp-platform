// A fellow's own side of project pitches and rankings: what they see, and saving it. A vote turns the homework in, and so
// does a pitch for class credit, because then that's their project. Nothing in here tells one fellow how another one voted, not even how many did.

import type { Db, Tx } from "../auth/store";
import { stillHere } from "../cohorts/dropped";
import type { HomeworkPlace } from "../homework/access";
import { nextUpdate } from "../homework/drafts";
import { settleExcuse } from "../homework/excuses";
import { openTo } from "../homework/fellow";
import { lockFellow } from "../homework/hints";
import { loadOut } from "../homework/out";
import { isOnTeam, loadDates, lockSection, onTheList, OWN_PITCH, picksOf, PITCH, RANKS, toOwnPitch, toPicks, type Reads } from "./on-the-list";
import { asksForProject, isOpen, isTheirProject, startWith, toColumns, voteProblem, type Field, type PitchInput, type PitchPage, type VoteInput } from "./rules";

const OWN = { ...PITCH, ...OWN_PITCH, offChangedAt: true } as const;
const toRead = <Row extends { offAt: Date | null; offChangedAt: Date | null; updatedAt: Date }>({ offAt, offChangedAt, updatedAt, ...pitch }: Row) => ({ ...pitch, off: offAt !== null, offChangedAt: offChangedAt?.toISOString() ?? null, updatedAt: updatedAt.toISOString() });
const VOTE = { ranks: RANKS, reason: true, teammates: true, work: true, credit: true, updatedAt: true } as const;

/** What's on the page of someone in this section. `looking` is for a TA or an instructor, who has nothing of their own there. */
export async function loadPitchPage(db: Reads, { place, userId, itemId, looking = false }: { place: HomeworkPlace; userId: string; itemId: string; looking?: boolean }, now: Date): Promise<PitchPage> {
  const reads = db as Db;
  const item = await reads.homeworkItem.findUniqueOrThrow({ where: { id: itemId }, select: { id: true, week: true, startsFromId: true } });
  const { dates } = await loadDates(db, place.sectionId, item);
  const { pitches, lines, prepAbout } = await onTheList(db, place, itemId);
  const own = looking ? null : await reads.projectPitch.findFirst({ where: { itemId, userId, live: true }, select: OWN });
  const vote = looking ? null : await reads.projectVote.findUnique({ where: { itemId_userId: { itemId, userId } }, select: VOTE });
  const start = looking || own || !item.startsFromId ? null : await reads.submission.findUnique({ where: { itemId_userId: { itemId: item.startsFromId, userId } }, select: { body: true, version: { select: { title: true } } } });
  return {
    pitches: { until: dates.pitches?.toISOString() ?? null, open: isOpen(dates.pitches, now) },
    votes: { until: dates.votes?.toISOString() ?? null, open: isOpen(dates.votes, now) },
    own: own && toRead(own),
    vote: vote && { picks: toPicks(vote.ranks), reason: vote.reason, teammates: vote.teammates, work: vote.work, credit: vote.credit, updatedAt: vote.updatedAt.toISOString() },
    others: pitches.filter((pitch) => looking || pitch.userId !== userId).map(({ userId: _writer, updatedAt, ...pitch }) => ({ ...pitch, changed: vote !== null && vote.ranks.some(({ pitchId }) => pitchId === pitch.id) && updatedAt > vote.updatedAt })),
    lines,
    prepAbout,
    onTeam: !looking && (await isOnTeam(db, place, userId)),
    start: start && start.body.trim() !== "" ? { title: start.version.title, body: startWith(start.body) } : null,
  };
}

export type Who = { place: HomeworkPlace; userId: string; itemId: string };
/** `page` is what's true now, so theirs can show it. */
export type SaveResult = { ok: true; page: PitchPage } | { ok: false; status: 404 | 409 | 422; message: string; field?: Field; page?: PitchPage };
type Refused = Omit<Extract<SaveResult, { ok: false }>, "ok" | "page">;

const MISSING: Refused = { status: 404, message: "There's no homework here." };
const STALE: Refused = { status: 409, message: "You changed this in another tab or on another device. Copy what you wrote here, and reload the page to see the newest." };
const closed = (what: "Pitches" | "Rankings"): Refused => ({ status: 409, message: `${what} are closed in your section now, so this wasn't saved.` });

/** A clock is read once it's their turn, so nobody saves something after it closed because they waited. */
export type When = Date | (() => Date);

/** Two saves of the same fellow, a change to the list and a new date all wait for each other. */
async function change(db: Db, who: Who, when: When, save: (tx: Tx, about: { pitches: Date | null; votes: Date | null; versionId: string; now: Date }) => Promise<Refused | null>): Promise<SaveResult> {
  const { place, userId, itemId } = who;
  let now = new Date();
  const refused = await db.$transaction(async (tx) => {
    await lockSection(tx, place.sectionId);
    await lockFellow(tx, userId);
    now = typeof when === "function" ? when() : when;
    // They can have left the section, or their account can be gone, since the request came in.
    const here = await tx.sectionMember.count({ where: { AND: [{ sectionId: place.sectionId, userId, role: "FELLOW", user: { status: "ACTIVE" } }, stillHere(place.cohortId)] } });
    if (here === 0) return MISSING;
    const out = await loadOut(tx as unknown as Db, place, now, { id: itemId });
    const item = await tx.homeworkItem.findFirst({ where: { AND: [openTo(place, userId, out), { id: itemId, kind: "PITCH" }] }, select: { id: true, week: true, submissions: { where: { userId }, select: { versionId: true } } } });
    const versionId = item?.submissions[0]?.versionId ?? out.get(itemId)?.newest.id;
    if (!item || !versionId) return MISSING;
    return save(tx, { ...(await loadDates(tx, place.sectionId, item)).dates, versionId, now });
  });
  if (refused?.status === 404) return { ok: false, ...refused };
  const page = await loadPitchPage(db, who, now);
  return refused ? { ok: false, ...refused, page } : { ok: true, page };
}

/**
 * Whether it's turned in goes by what they have now. The first time it is keeps its date, until it isn't anymore. A pitch for class credit
 * counts also while it's off the list: that was an instructor, so it takes back nothing that they turned in, and putting it back changes
 * nothing here either. The homework list asks them to rank meanwhile.
 */
async function settle(tx: Tx, who: Who, versionId: string, now: Date): Promise<void> {
  const { userId, itemId } = who;
  const pitch = await tx.projectPitch.findFirst({ where: { itemId, userId, live: true }, select: { credit: true } });
  if (pitch?.credit === "YES" || (await tx.projectVote.count({ where: { itemId, userId } })) > 0) return turnIn(tx, who, versionId, now);
  await tx.submission.updateMany({ where: { itemId, userId, status: "SUBMITTED" }, data: { status: "DRAFT", submittedAt: null } });
}

/** Later ones keep the first date. */
async function turnIn(tx: Tx, { userId, itemId }: Who, versionId: string, now: Date): Promise<void> {
  const where = { itemId_userId: { itemId, userId } };
  const before = await tx.submission.findUnique({ where, select: { status: true, updatedAt: true } });
  if (before?.status === "SUBMITTED") return;
  const data = { status: "SUBMITTED", submittedAt: now, updatedAt: nextUpdate(before?.updatedAt, now) } as const;
  await tx.submission.upsert({ where, update: data, create: { itemId, userId, versionId, ...data }, select: { id: true } });
  await settleExcuse(tx, { userId, itemId });
}

/** The two choices from before. Empty, so a line that nobody ranks anymore can be deleted. */
const BEFORE_RANKS = { firstPitchId: null, firstChoiceId: null, secondPitchId: null, secondChoiceId: null, firstPrep: false, secondPrep: false };
const same = (a: object, b: object) => JSON.stringify(a) === JSON.stringify(b);

/** `expected` is the save this one builds on, or null for a new pitch. */
export async function savePitch(db: Db, who: Who, input: PitchInput, expected: string | null, when: When): Promise<SaveResult> {
  const { userId, itemId } = who;
  return change(db, who, when, async (tx, { pitches, versionId, now }) => {
    if (!isOpen(pitches, now)) return closed("Pitches");
    const saved = await tx.projectPitch.findFirst({ where: { itemId, userId, live: true }, select: OWN });
    if ((saved?.updatedAt.toISOString() ?? null) !== expected) {
      // The answer to an earlier try got lost, and this one says the same.
      const { id: _id, updatedAt: _at, offAt: _off, offChangedAt: _changed, ...before } = saved ?? { id: null, updatedAt: null, offAt: null, offChangedAt: null };
      const { title, problem, audience, canDo, solo, lookingFor, credit } = input;
      return same(before, { title, problem, audience, canDo, solo, lookingFor, credit }) ? null : STALE;
    }
    const data = { ...input, updatedAt: nextUpdate(saved?.updatedAt, now) };
    if (saved) await tx.projectPitch.update({ where: { id: saved.id }, data, select: { id: true } });
    else await tx.projectPitch.create({ data: { itemId, userId, ...data }, select: { id: true } });
    await settle(tx, who, versionId, now);
    return null;
  });
}

/** Its words go, and rankings with it stay as they are, their own too. Without a ranking the homework isn't turned in anymore. */
export async function withdrawPitch(db: Db, who: Who, expected: string, when: When): Promise<SaveResult> {
  const { userId, itemId } = who;
  return change(db, who, when, async (tx, { pitches, versionId, now }) => {
    const saved = await tx.projectPitch.findFirst({ where: { itemId, userId, live: true }, select: { id: true, updatedAt: true } });
    if (!saved) return null;
    if (!isOpen(pitches, now)) return closed("Pitches");
    if (saved.updatedAt.toISOString() !== expected) return STALE;
    await tx.projectPitch.update({ where: { id: saved.id }, data: { live: null, title: "", problem: "", audience: "", canDo: [], solo: false, lookingFor: "", credit: null, minPeople: null, maxPeople: null }, select: { id: true } });
    await settle(tx, who, versionId, now);
    return null;
  });
}

export async function saveVote(db: Db, who: Who, input: VoteInput, expected: string | null, when: When): Promise<SaveResult> {
  const { place, userId, itemId } = who;
  const where = { itemId_userId: { itemId, userId } };
  return change(db, who, when, async (tx, { votes, versionId, now }) => {
    if (!isOpen(votes, now)) return closed("Rankings");
    if (isTheirProject(toOwnPitch(await tx.projectPitch.findFirst({ where: { itemId, userId, live: true }, select: OWN_PITCH })))) return { status: 409, message: "You pitched a project for class credit, so that's your project and there's nothing to rank." };
    const problem = voteProblem(input, picksOf(await onTheList(tx, place, itemId)));
    if (problem) return { status: 422, ...problem };
    const { picks, reason, credit } = input;
    // Someone who wants interview prep most isn't asked about these, so they aren't kept either.
    const { teammates, work } = asksForProject(picks[0]) ? input : { teammates: "", work: [] };
    const data = { reason, teammates, work, credit };
    const saved = await tx.projectVote.findUnique({ where, select: VOTE });
    if ((saved?.updatedAt.toISOString() ?? null) !== expected) {
      const { updatedAt: _at, ranks, ...before } = saved ?? { updatedAt: null, ranks: [] };
      return same(before, data) && same(toPicks(ranks), picks) ? null : STALE;
    }
    const all = { ...data, updatedAt: nextUpdate(saved?.updatedAt, now), ...BEFORE_RANKS };
    await tx.projectVote.upsert({ where, update: all, create: { itemId, userId, ...all }, select: { itemId: true } });
    await tx.projectRank.deleteMany({ where: { itemId, userId } });
    await tx.projectRank.createMany({ data: picks.map((key, index) => ({ itemId, userId, place: index + 1, ...toColumns(key) })) });
    await settle(tx, who, versionId, now);
    return null;
  });
}
