// A fellow's own side of project pitches and votes: what they see, and saving it. A pitch or a vote turns the homework
// in, and each person has one of the two, never both. Nothing in here tells one fellow how another one voted, not even how many did.

import type { Db, Tx } from "../auth/store";
import { stillHere } from "../cohorts/dropped";
import type { HomeworkPlace } from "../homework/access";
import { nextUpdate } from "../homework/drafts";
import { settleExcuse } from "../homework/excuses";
import { openTo } from "../homework/fellow";
import { lockFellow } from "../homework/hints";
import { loadOut } from "../homework/out";
import { loadDates, lockSection, onTheList, picksOf, PITCH, type Reads } from "./on-the-list";
import { asksForProject, fromColumns, isOpen, startWith, toColumns, voteProblem, type Field, type PitchInput, type PitchPage, type VoteInput } from "./rules";

const VOTE = { firstPitchId: true, firstChoiceId: true, secondPitchId: true, secondChoiceId: true, firstPrep: true, secondPrep: true, reason: true, teammates: true, work: true, credit: true, updatedAt: true } as const;

/** What's on the page of someone in this section. `looking` is for a TA or an instructor, who has nothing of their own there. */
export async function loadPitchPage(db: Reads, { place, userId, itemId, looking = false }: { place: HomeworkPlace; userId: string; itemId: string; looking?: boolean }, now: Date): Promise<PitchPage> {
  const reads = db as Db;
  const item = await reads.homeworkItem.findUniqueOrThrow({ where: { id: itemId }, select: { id: true, week: true, startsFromId: true } });
  const { dates } = await loadDates(db, place.sectionId, item);
  const { pitches, lines, prepAbout } = await onTheList(db, place, itemId);
  const own = looking ? null : await reads.projectPitch.findFirst({ where: { itemId, userId, live: true }, select: PITCH });
  // Someone who did both before that wasn't possible has their pitch.
  const vote = looking || own ? null : await reads.projectVote.findUnique({ where: { itemId_userId: { itemId, userId } }, select: VOTE });
  const start = looking || own || !item.startsFromId ? null : await reads.submission.findUnique({ where: { itemId_userId: { itemId: item.startsFromId, userId } }, select: { body: true, version: { select: { title: true } } } });
  return {
    pitches: { until: dates.pitches?.toISOString() ?? null, open: isOpen(dates.pitches, now) },
    votes: { until: dates.votes?.toISOString() ?? null, open: isOpen(dates.votes, now) },
    own: own && { ...own, updatedAt: own.updatedAt.toISOString() },
    vote: vote && { first: fromColumns(vote.firstPitchId, vote.firstChoiceId, vote.firstPrep), second: fromColumns(vote.secondPitchId, vote.secondChoiceId, vote.secondPrep), reason: vote.reason, teammates: vote.teammates, work: vote.work, credit: vote.credit, updatedAt: vote.updatedAt.toISOString() },
    others: pitches.filter((pitch) => looking || pitch.userId !== userId).map(({ userId: _writer, updatedAt, ...pitch }) => ({ ...pitch, changed: vote !== null && [vote.firstPitchId, vote.secondPitchId].includes(pitch.id) && updatedAt > vote.updatedAt })),
    lines,
    prepAbout,
    start: start && start.body.trim() !== "" ? { title: start.version.title, body: startWith(start.body) } : null,
  };
}

export type Who = { place: HomeworkPlace; userId: string; itemId: string };
/** `page` is what's true now, so theirs can show it. */
export type SaveResult = { ok: true; page: PitchPage } | { ok: false; status: 404 | 409 | 422; message: string; field?: Field; page?: PitchPage };
type Refused = Omit<Extract<SaveResult, { ok: false }>, "ok" | "page">;

const MISSING: Refused = { status: 404, message: "There's no homework here." };
const STALE: Refused = { status: 409, message: "You changed this in another tab or on another device. Copy what you wrote here, and reload the page to see the newest." };
const VOTED: Refused = { status: 409, message: "You voted in another tab or on another device, so your pitch isn't turned in. Copy what you wrote here, and reload the page to see your vote." };
const PITCHED: Refused = { status: 409, message: "You have a pitch, so you can't vote too. Reload the page to see it. To vote instead, withdraw it while pitches are open." };
const closed = (what: "Pitches" | "Votes"): Refused => ({ status: 409, message: `${what} are closed in your section now, so this wasn't saved.` });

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

/** The first pitch or vote turns the homework in. Later ones keep that date. */
async function turnIn(tx: Tx, { userId, itemId }: Who, versionId: string, now: Date): Promise<void> {
  const where = { itemId_userId: { itemId, userId } };
  const before = await tx.submission.findUnique({ where, select: { status: true, updatedAt: true } });
  if (before?.status === "SUBMITTED") return;
  const data = { status: "SUBMITTED", submittedAt: now, updatedAt: nextUpdate(before?.updatedAt, now) } as const;
  await tx.submission.upsert({ where, update: data, create: { itemId, userId, versionId, ...data }, select: { id: true } });
  await settleExcuse(tx, { userId, itemId });
}

const same = (a: object, b: object) => JSON.stringify(a) === JSON.stringify(b);

/** `expected` is the save this one builds on, or null for a new pitch. A new one takes the place of their vote, so it names the vote they know of. */
export async function savePitch(db: Db, who: Who, { pitch: input, expected, replaces }: { pitch: PitchInput; expected: string | null; replaces: string | null }, when: When): Promise<SaveResult> {
  const { userId, itemId } = who;
  return change(db, who, when, async (tx, { pitches, versionId, now }) => {
    if (!isOpen(pitches, now)) return closed("Pitches");
    const saved = await tx.projectPitch.findFirst({ where: { itemId, userId, live: true }, select: PITCH });
    if ((saved?.updatedAt.toISOString() ?? null) !== expected) {
      // The answer to an earlier try got lost, and this one says the same.
      const { id: _id, updatedAt: _at, ...before } = saved ?? { id: null, updatedAt: null };
      const { title, problem, audience, canDo, solo, lookingFor } = input;
      return same(before, { title, problem, audience, canDo, solo, lookingFor }) ? null : STALE;
    }
    const data = { ...input, updatedAt: nextUpdate(saved?.updatedAt, now) };
    const vote = saved ? null : await tx.projectVote.findUnique({ where: { itemId_userId: { itemId, userId } }, select: { updatedAt: true } });
    if (vote && vote.updatedAt.toISOString() !== replaces) return VOTED;
    await tx.projectVote.deleteMany({ where: { itemId, userId } });
    if (saved) await tx.projectPitch.update({ where: { id: saved.id }, data, select: { id: true } });
    else await tx.projectPitch.create({ data: { itemId, userId, ...data }, select: { id: true } });
    await turnIn(tx, who, versionId, now);
    return null;
  });
}

/** Its words go, and votes for it stay as they are. The homework isn't turned in anymore, until they pitch again or vote. */
export async function withdrawPitch(db: Db, who: Who, expected: string, when: When): Promise<SaveResult> {
  const { userId, itemId } = who;
  return change(db, who, when, async (tx, { pitches, now }) => {
    const saved = await tx.projectPitch.findFirst({ where: { itemId, userId, live: true }, select: { id: true, updatedAt: true } });
    if (!saved) return null;
    if (!isOpen(pitches, now)) return closed("Pitches");
    if (saved.updatedAt.toISOString() !== expected) return STALE;
    await tx.projectPitch.update({ where: { id: saved.id }, data: { live: null, title: "", problem: "", audience: "", canDo: [], solo: false, lookingFor: "" }, select: { id: true } });
    await tx.projectVote.deleteMany({ where: { itemId, userId } });
    await tx.submission.updateMany({ where: { itemId, userId }, data: { status: "DRAFT", submittedAt: null } });
    return null;
  });
}

/** Refused while they have a pitch. They withdraw that first, because it deletes what they wrote. */
export async function saveVote(db: Db, who: Who, input: VoteInput, expected: string | null, when: When): Promise<SaveResult> {
  const { place, userId, itemId } = who;
  const where = { itemId_userId: { itemId, userId } };
  return change(db, who, when, async (tx, { votes, versionId, now }) => {
    if (!isOpen(votes, now)) return closed("Votes");
    if ((await tx.projectPitch.count({ where: { itemId, userId, live: true } })) > 0) return PITCHED;
    const problem = voteProblem(input, picksOf(await onTheList(tx, place, itemId)));
    if (problem) return { status: 422, ...problem };
    const [first, second] = [toColumns(input.first), toColumns(input.second)];
    const { reason, credit } = input;
    // Someone who wants interview prep most isn't asked about these, so they aren't kept either.
    const { teammates, work } = asksForProject(input.first) ? input : { teammates: "", work: [] };
    const data = { firstPitchId: first.pitchId, firstChoiceId: first.choiceId, secondPitchId: second.pitchId, secondChoiceId: second.choiceId, firstPrep: first.prep, secondPrep: second.prep, reason, teammates, work, credit };
    const saved = await tx.projectVote.findUnique({ where, select: VOTE });
    if ((saved?.updatedAt.toISOString() ?? null) !== expected) {
      const { updatedAt: _at, ...before } = saved ?? { updatedAt: null };
      return same(before, data) ? null : STALE;
    }
    const updatedAt = nextUpdate(saved?.updatedAt, now);
    await tx.projectVote.upsert({ where, update: { ...data, updatedAt }, create: { itemId, userId, ...data, updatedAt }, select: { itemId: true } });
    await turnIn(tx, who, versionId, now);
    return null;
  });
}
