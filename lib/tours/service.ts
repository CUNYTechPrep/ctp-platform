// A tour is homework that shows a fellow around. Each step is checked here and saved on their own submission, and the last one turns it in. What they
// type in the practice problem never gets here.

import type { Db, Tx } from "../auth/store";
import { LADDER, nowAndNext, usesLadder } from "../badges/ladder";
import { badgesFrom, LEVELS } from "../badges/badges";
import { fileOf } from "../class-docs/files";
import { stillHere } from "../cohorts/dropped";
import type { HomeworkPlace } from "../homework/access";
import { nextUpdate } from "../homework/drafts";
import { settleExcuse } from "../homework/excuses";
import { openTo } from "../homework/fellow";
import { lockFellow } from "../homework/hints";
import { loadOut } from "../homework/out";
import { formatClassTime } from "../homework/weeks";
import { isDone, isStep, STEPS, type StepId, type TourPage } from "./steps";

export type Who = { place: HomeworkPlace; userId: string; itemId: string };
export type StepResult = { ok: true; page: TourPage } | { ok: false; status: 404 | 409 | 422; message: string };

/** What a level asks for with agents. Not in order, so the place in the list doesn't give it away. */
const LEVELS_TO_PICK = [3, 1, 4, 2] as const satisfies typeof LEVELS[number][];

type About = Pick<TourPage, "steps" | "profile" | "classOf" | "levels"> & { /** What's right, for the two steps with an answer. */ right: Partial<Record<StepId, string>> };

async function loadAbout(db: Tx, { place, userId }: Who, week: number): Promise<About> {
  const profile = await db.profile.findUnique({ where: { userId }, select: { avatarKey: true, visibility: true } });
  const badges = await db.badge.findMany({ where: { userId }, select: { kind: true, level: true } });
  const classes = await db.classSession.findMany({ where: { sectionId: place.sectionId, week: { gt: week, lte: week + 4 } }, orderBy: { startsAt: "asc" }, select: { week: true, startsAt: true } });
  const asked = classes.find((one) => one.week === week + 2);
  const steps = STEPS.filter((step) => (step === "syllabus" ? fileOf(place.track) !== null : step === "level" ? usesLadder(place.track) : true));
  return {
    steps,
    profile: { picture: Boolean(profile?.avatarKey), visibility: profile?.visibility ?? "PLATFORM" },
    classOf: asked && classes.length > 2 ? { week: asked.week, choices: classes.map(({ week: id, startsAt }) => ({ id: String(id), text: formatClassTime(startsAt) })) } : null,
    levels: LEVELS_TO_PICK.map((level) => ({ id: String(level), text: LADDER[level].agents })),
    right: { ...(asked && { syllabus: String(asked.week) }), level: String(nowAndNext(badgesFrom(badges).level).at(-1)!.level) },
  };
}

const pageOf = ({ right: _right, ...about }: About, saved: { steps: string[]; submittedAt: Date | null } | null | undefined): TourPage => ({ ...about, done: (saved?.steps ?? []).filter(isStep), turnedIn: saved?.submittedAt ? formatClassTime(saved.submittedAt) : null });
const SAVED = { versionId: true, status: true, steps: true, submittedAt: true, updatedAt: true } as const;

/** `looking` is a TA or an instructor, who has no work of their own. */
export async function loadTour(db: Db, who: Who & { looking: boolean }, week: number): Promise<TourPage> {
  const about = await loadAbout(db as unknown as Tx, who, week);
  return pageOf(about, who.looking ? null : await db.submission.findUnique({ where: { itemId_userId: { itemId: who.itemId, userId: who.userId } }, select: SAVED }));
}

const MISSING = { ok: false, status: 404, message: "There's no homework here." } as const;
const WRONG: Partial<Record<StepId, string>> = {
  syllabus: "That's another class. Open the syllabus and pick the week on the line at the top.",
  level: "That's another level. Your advancement page has your level, and what the next one asks for is right below it.",
};

/** The first time everything is done it's turned in, and later that never changes. */
export async function saveStep(db: Db, who: Who, { step, answer }: { step: StepId; answer?: string }, clock: () => Date): Promise<StepResult> {
  const { place, userId, itemId } = who;
  return db.$transaction(async (tx): Promise<StepResult> => {
    await lockFellow(tx, userId);
    const now = clock();
    // They can have left the section since the request came in.
    if ((await tx.sectionMember.count({ where: { AND: [{ sectionId: place.sectionId, userId, role: "FELLOW", user: { status: "ACTIVE" } }, stillHere(place.cohortId)] } })) === 0) return MISSING;
    const out = await loadOut(tx as unknown as Db, place, now, { id: itemId });
    const item = await tx.homeworkItem.findFirst({ where: { AND: [openTo(place, userId, out), { id: itemId, kind: "TOUR" }] }, select: { week: true, submissions: { where: { userId }, select: SAVED } } });
    const saved = item?.submissions[0];
    const versionId = saved?.versionId ?? out.get(itemId)?.newest.id;
    if (!item || !versionId) return MISSING;
    const about = await loadAbout(tx, who, item.week);
    if (saved?.status === "SUBMITTED" || saved?.steps.includes(step)) return { ok: true, page: pageOf(about, saved) };
    if (!about.steps.includes(step)) return { ok: false, status: 409, message: "This step isn't here anymore. Reload the page." };
    const asks = step === "level" || (step === "syllabus" && about.classOf !== null);
    if (asks && answer !== about.right[step]) return { ok: false, status: 422, message: WRONG[step]! };

    const steps = [...(saved?.steps ?? []), step];
    const finished = isDone(about.steps, steps.filter(isStep));
    const data = { steps, updatedAt: nextUpdate(saved?.updatedAt, now), ...(finished && { status: "SUBMITTED" as const, submittedAt: now }) };
    const next = await tx.submission.upsert({ where: { itemId_userId: { itemId, userId } }, update: data, create: { itemId, userId, versionId, ...data }, select: SAVED });
    if (finished) await settleExcuse(tx, { userId, itemId });
    return { ok: true, page: pageOf(about, next) };
  });
}
