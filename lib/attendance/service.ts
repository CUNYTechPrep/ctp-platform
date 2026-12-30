// Who was in class. A section's own TA and the instructors of its track mark it and read it (canReviewSection), and a
// fellow reads their own. Nobody else does: another section's TA can't, and staff only see how it counts for a level,
// without a reason. Speaking is only for whoever teaches the class.

import type { Prisma } from "../../generated/prisma/client";
import { writeAudit } from "../admin/write-audit";
import type { Db, Tx } from "../auth/store";
import { notDroppedFrom, stillHere } from "../cohorts/dropped";
import { canPublish, canReviewSection, reviewSections, type HomeworkPlace, type HomeworkViewer, type ReviewSection } from "../homework/access";
import { NO_NAME } from "../profiles/name";
import { byHand, EARLY, fromMeeting, isFlag, isInClass, NO_MARK, onePerWeek, openInWords, outcomeOf, OVER, type ClassChange, type ClassPerson, type ClassSheet, weeksAfter, withoutMeeting, type ClassRules, type Mark, type OwnClass } from "./marks";

const MARK = { userId: true, state: true, excused: true, reason: true, cameraOff: true, cameraExcused: true, tookPart: true, cameraShare: true, stateBy: true, cameraBy: true, partBy: true, ask: true, askReason: true, askedAt: true } satisfies Prisma.AttendanceMarkSelect;
type MarkRow = Prisma.AttendanceMarkGetPayload<{ select: typeof MARK }>;

const toMark = (row: MarkRow | undefined): Mark =>
  row
    ? { state: row.state, excused: row.excused, reason: row.reason, cameraOff: row.cameraOff, cameraExcused: row.cameraExcused, tookPart: row.tookPart, cameraShare: row.cameraShare, stateBy: row.stateBy, cameraBy: row.cameraBy, partBy: row.partBy, ask: row.ask && row.askedAt ? { status: row.ask, reason: row.askReason, at: row.askedAt.toISOString() } : null }
    : NO_MARK;

const CLASS = { id: true, week: true, startsAt: true, inPerson: true, confirmedAt: true, confirmedBy: { select: { name: true, githubLogin: true } }, section: { select: { id: true, name: true, slug: true, cohortId: true, semesterId: true, track: true, lateAfter: true, cameraShare: true } } } satisfies Prisma.ClassSessionSelect;
type ClassRow = Prisma.ClassSessionGetPayload<{ select: typeof CLASS }>;

const nameOf = (person: { name: string; githubLogin: string | null }) => person.name.trim() || person.githubLogin || NO_NAME;

/** The class, when whoever looks may mark it. */
async function classFor(db: Pick<Db, "classSession">, viewer: HomeworkViewer, id: string): Promise<ClassRow | null> {
  const row = await db.classSession.findUnique({ where: { id }, select: CLASS });
  return row && canReviewSection(viewer, row.section) ? row : null;
}

/** The fellows of a section now. Nobody marks themselves. */
const fellowsIn = (db: Pick<Tx, "sectionMember">, { id, cohortId }: Pick<ClassRow["section"], "id" | "cohortId">, viewer: HomeworkViewer) =>
  db.sectionMember.findMany({ where: { AND: [{ sectionId: id, role: "FELLOW", OR: [{ userId: null }, { userId: { not: viewer.userId }, user: { status: { not: "CLOSED" } } }] }, stillHere(cohortId)] }, select: { userId: true, githubLogin: true, user: { select: { name: true, githubLogin: true } } } });

/** Who waits for an answer about a class of this section: its fellows, and the ones who are in another section of the track by now. */
const waitsIn = ({ id, cohortId, semesterId, track }: Pick<ReviewSection, "id" | "cohortId" | "semesterId" | "track">, viewer: HomeworkViewer) =>
  ({
    ask: "ASKED",
    classSession: { sectionId: id },
    AND: [{ userId: { not: viewer.userId } }, { user: { status: { not: "CLOSED" }, sectionMemberships: { some: { role: "FELLOW", section: { semesterId, track } } }, ...notDroppedFrom(cohortId) } }],
  }) satisfies Prisma.AttendanceMarkWhereInput;

const covers = (exception: { fromWeek: number; untilWeek: number | null } | undefined, week: number) => exception !== undefined && exception.fromWeek <= week && (exception.untilWeek === null || week <= exception.untilWeek);

async function sheetOf(db: Db, viewer: HomeworkViewer, row: ClassRow, now: Date): Promise<ClassSheet> {
  const { section, week } = row;
  const [members, marks, exceptions, parts, last, waiting] = await Promise.all([
    fellowsIn(db, section, viewer),
    db.attendanceMark.findMany({ where: { classSessionId: row.id }, select: MARK }),
    db.attendanceException.findMany({ where: { sectionId: section.id }, select: { userId: true, kind: true, fromWeek: true, untilWeek: true } }),
    db.attendanceMark.findMany({ where: { tookPart: true, classSession: { sectionId: section.id, week: { lt: week } } }, select: { userId: true, classSession: { select: { week: true } } } }),
    db.classSession.aggregate({ where: { sectionId: section.id }, _max: { week: true } }),
    db.attendanceMark.findMany({ where: { ...waitsIn(section, viewer), classSessionId: row.id }, select: { ...MARK, user: { select: { name: true, githubLogin: true } } } }),
  ]);
  const people = members.flatMap(({ userId, user }): ClassPerson[] => {
    if (userId === null || !user) return [];
    const exception = (kind: "CAMERA" | "SPEAKING") => exceptions.find((one) => one.userId === userId && one.kind === kind);
    const [camera, speaking] = [exception("CAMERA"), exception("SPEAKING")];
    const before = parts.filter((part) => part.userId === userId).map(({ classSession }) => classSession.week);
    return [{ userId, name: nameOf(user), mark: toMark(marks.find((mark) => mark.userId === userId)), cameraFree: covers(camera, week), cameraFrom: camera?.fromWeek ?? null, cameraUntil: camera?.untilWeek ?? null, quiet: covers(speaking, week), quietFrom: speaking?.fromWeek ?? null, quietUntil: speaking?.untilWeek ?? null, lastPart: before.length > 0 ? Math.max(...before) : null }];
  });
  return {
    id: row.id,
    week,
    startsAt: row.startsAt.toISOString(),
    section: { name: section.name, slug: section.slug },
    inPerson: row.inPerson,
    rules: { lateAfter: section.lateAfter, cameraShare: section.cameraShare },
    confirmed: row.confirmedAt && { at: row.confirmedAt.toISOString(), by: row.confirmedBy && nameOf(row.confirmedBy) },
    open: row.startsAt.getTime() - EARLY <= now.getTime(),
    started: row.startsAt <= now,
    people: people.sort((a, b) => a.name.localeCompare(b.name)),
    moved: waiting
      .filter(({ userId }) => !members.some((member) => member.userId === userId))
      .map(({ user, ...mark }) => ({ userId: mark.userId, name: nameOf(user), mark: toMark(mark) }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    notHereYet: members.filter(({ userId }) => userId === null).map(({ githubLogin }) => githubLogin).sort(),
    lastWeek: last._max.week ?? week,
  };
}

export async function loadClass(db: Db, viewer: HomeworkViewer, id: string, now: Date): Promise<ClassSheet | null> {
  const row = await classFor(db, viewer, id);
  return row && sheetOf(db, viewer, row, now);
}

export type ClassInList = { id: string; week: number; startsAt: Date; inPerson: boolean; confirmed: boolean; marked: boolean; /** How many have no mark, and no excuse from before the class. */ unmarked: number; /** How many wait for an answer. */ asked: number; excusedAhead: number };

/** The classes of a section, in order. Whoever calls it has checked canReviewSection(). */
export async function listClasses(db: Db, section: Omit<ReviewSection, "mayAnswer">, viewer: HomeworkViewer): Promise<ClassInList[]> {
  const [rows, fellows, waiting] = await Promise.all([
    db.classSession.findMany({ where: { sectionId: section.id }, orderBy: { week: "asc" }, select: { id: true, week: true, startsAt: true, inPerson: true, confirmedAt: true, marks: { select: { userId: true, state: true, excused: true } } } }),
    fellowsIn(db, section, viewer),
    db.attendanceMark.findMany({ where: waitsIn(section, viewer), select: { classSessionId: true } }),
  ]);
  const here = new Set(fellows.map(({ userId }) => userId));
  return rows.map(({ id, week, startsAt, inPerson, confirmedAt, marks: all }) => {
    const marks = all.filter(({ userId }) => here.has(userId));
    return { id, week, startsAt, inPerson, confirmed: confirmedAt !== null, marked: marks.some(({ state }) => state !== null), unmarked: [...here].filter((userId) => userId !== null && !marks.some((mark) => mark.userId === userId && (mark.state !== null || mark.excused === true))).length, asked: waiting.filter(({ classSessionId }) => classSessionId === id).length, excusedAhead: marks.filter(({ state, excused }) => state === null && excused === true).length };
  });
}

/** A class that needs something, with its section when someone looks after more than one. */
export type ClassNeeds = { id: string; week: number; section: string | null; /** Only for the ones someone asked about. */ count: number };
/** The sections someone answers in. The attendance page lists the same ones. */
const answersIn = async (db: Db, viewer: HomeworkViewer) => (await reviewSections(db, viewer)).filter(({ mayAnswer }) => mayAnswer);
const NEEDS = { id: true, week: true, sectionId: true } as const;
const named = (sections: ReviewSection[], { id, week, sectionId }: { id: string; week: number; sectionId: string }, count: number): ClassNeeds => ({ id, week, section: sections.length > 1 ? sections.find((one) => one.id === sectionId)!.name : null, count });

/** The classes that fellows asked to be excused from, with how many wait for an answer in each. */
export async function askedIn(db: Db, viewer: HomeworkViewer): Promise<ClassNeeds[]> {
  const sections = await answersIn(db, viewer);
  const found = await Promise.all(sections.map((section) => db.classSession.findMany({ where: { sectionId: section.id, marks: { some: waitsIn(section, viewer) } }, orderBy: { startsAt: "asc" }, select: { ...NEEDS, _count: { select: { marks: { where: waitsIn(section, viewer) } } } } })));
  return found.flat().map((row) => named(sections, row, row._count.marks));
}

/** The classes that someone marked and nobody confirmed. One without any mark may not have happened. */
export async function unconfirmedIn(db: Db, viewer: HomeworkViewer, now: Date): Promise<ClassNeeds[]> {
  const sections = await answersIn(db, viewer);
  if (sections.length === 0) return [];
  const where = { sectionId: { in: sections.map(({ id }) => id) }, confirmedAt: null, startsAt: { lte: new Date(now.getTime() - OVER) }, marks: { some: { state: { not: null } } } } satisfies Prisma.ClassSessionWhereInput;
  return (await db.classSession.findMany({ where, orderBy: { startsAt: "asc" }, select: NEEDS })).map((row) => named(sections, row, 0));
}

/** What a section says about late and cameras, and whether whoever looks can change it: an instructor of its track. */
export async function loadRules(db: Pick<Db, "section">, viewer: HomeworkViewer, section: Omit<ReviewSection, "mayAnswer">): Promise<ClassRules & { mayChange: boolean }> {
  const rules = await db.section.findUniqueOrThrow({ where: { id: section.id }, select: { lateAfter: true, cameraShare: true } });
  return { ...rules, mayChange: canPublish(viewer, section) };
}

/** Marks that are there already stay, until the meeting says something new. */
export async function saveRules(db: Db, viewer: HomeworkViewer, sectionId: string, rules: ClassRules): Promise<boolean> {
  return db.$transaction(async (tx) => {
    const section = await tx.section.findUnique({ where: { id: sectionId }, select: { semesterId: true, track: true, lateAfter: true, cameraShare: true } });
    if (!section || !canPublish(viewer, section)) return false;
    const { lateAfter, cameraShare } = section;
    if (lateAfter === rules.lateAfter && cameraShare === rules.cameraShare) return true;
    await tx.section.update({ where: { id: sectionId }, data: rules, select: { id: true } });
    await writeAudit(tx, { actorId: viewer.userId, action: "attendance.rules_changed", targetType: "section", targetId: sectionId, metadata: { sectionId, from: { lateAfter, cameraShare }, to: rules } });
    return true;
  });
}

export type ChangeResult = { ok: true; sheet: ClassSheet } | { ok: false; status: 404 | 409; message: string; /** The class as it is now, when it's still theirs to mark. */ sheet?: ClassSheet };
const no = (message: string, status: 404 | 409 = 409) => ({ ok: false, status, message }) as const;
const CONFIRMED = "This class is confirmed. Press Change the marks first.";

/** Saves one thing that a TA or an instructor did. Two of them can mark a class at the same time. */
export async function changeClass(db: Db, viewer: HomeworkViewer, id: string, change: ClassChange, now: Date): Promise<ChangeResult> {
  if (!(await classFor(db, viewer, id))) return no("There's no such class.", 404);
  const wrong = await db.$transaction(async (tx) => {
    // One change of a class at a time, so nobody confirms it between two marks.
    await tx.$queryRaw`SELECT id FROM class_sessions WHERE id = ${id} FOR UPDATE`;
    const row = await classFor(tx, viewer, id);
    return row ? save(tx, viewer, row, change, now) : no("There's no such class.", 404);
  });
  const sheet = await loadClass(db, viewer, id, now);
  if (wrong) return sheet ? { ...wrong, sheet } : wrong;
  return sheet ? { ok: true, sheet } : no("There's no such class.", 404);
}

async function save(tx: Tx, viewer: HomeworkViewer, row: ClassRow, change: ClassChange, now: Date) {
  const { section, week } = row;
  const confirmed = row.confirmedAt !== null;
  // Removing an account locks the same row (lib/admin/remove-account.ts). So nobody gets a mark after their marks were deleted, and nobody saves one with
  // an account that's gone. Confirming can change every mark.
  const everyone = async () => (await fellowsIn(tx, section, viewer)).flatMap(({ userId }) => userId ?? []);
  const marked = async () => (await tx.attendanceMark.findMany({ where: { classSessionId: row.id }, select: { userId: true } })).map(({ userId }) => userId);
  const about = change.do === "everyone-here" ? await everyone() : change.do === "confirm" ? await marked() : change.do === "meeting" ? change.people.map(({ userId }) => userId) : "userIds" in change ? change.userIds : "userId" in change ? [change.userId] : [];
  const accounts = await tx.$queryRaw<{ id: string; status: string }[]>`SELECT id, status::text AS status FROM users WHERE id = ANY(${[...new Set([viewer.userId, ...about])]}) ORDER BY id FOR SHARE`;
  if (!accounts.some(({ id, status }) => id === viewer.userId && status !== "CLOSED")) return no("There's no such class.", 404);
  const here = await everyone();
  const audit = (action: string, about: { userId: string } | null, more: Prisma.InputJsonObject = {}) =>
    writeAudit(tx, { actorId: viewer.userId, action, targetType: about ? "user" : "section", targetId: about?.userId ?? section.id, metadata: { sectionId: section.id, week, ...more } });
  const put = (userId: string, data: Omit<Prisma.AttendanceMarkUncheckedCreateInput, "classSessionId" | "userId">) =>
    tx.attendanceMark.upsert({ where: { classSessionId_userId: { classSessionId: row.id, userId } }, update: data, create: { classSessionId: row.id, userId, ...data }, select: { userId: true } });

  switch (change.do) {
    case "in-person":
      if (confirmed) return no(CONFIRMED);
      await tx.classSession.update({ where: { id: row.id }, data: { inPerson: change.inPerson } });
      return null;
    case "open-again":
      if (!confirmed) return null;
      await tx.classSession.update({ where: { id: row.id }, data: { confirmedAt: null, confirmedById: null } });
      await audit("attendance.opened_again", null);
      return null;
    case "confirm": {
      if (confirmed) return null;
      if (row.startsAt > now) return no("This class hasn't started yet.");
      const marks = await tx.attendanceMark.findMany({ where: { classSessionId: row.id }, select: MARK });
      const open = openInWords(here.map((userId) => toMark(marks.find((mark) => mark.userId === userId))), row.inPerson);
      if (open) return no(open);
      // Whoever said ahead that they can't come, and didn't.
      await tx.attendanceMark.updateMany({ where: { classSessionId: row.id, userId: { in: here }, state: null, excused: true }, data: { state: "ABSENT" } });
      for (const one of marks) {
        const mark = toMark(one);
        const data = {
          // Nobody has to answer for what doesn't count against them, or keep what they wrote about it.
          ...(mark.ask && mark.ask.status !== "APPROVED" && !isFlag(outcomeOf(mark, row.inPerson)) ? { ask: null, askReason: "", askedAt: null } : {}),
          // They came after all.
          ...(isInClass(mark) ? { excused: null, reason: "" } : {}),
        };
        if (Object.keys(data).length > 0) await put(one.userId, data);
      }
      await tx.classSession.update({ where: { id: row.id }, data: { confirmedAt: now, confirmedById: viewer.userId } });
      await audit("attendance.confirmed", null, { inPerson: row.inPerson });
      return null;
    }
    case "meeting": {
      // Someone confirmed it, or said that it's in a room, while the page still followed the meeting.
      if (confirmed || row.inPerson) return null;
      if (row.startsAt > now) return no("This class hasn't started yet.");
      const [marks, free] = await Promise.all([tx.attendanceMark.findMany({ where: { classSessionId: row.id }, select: MARK }), tx.attendanceException.findMany({ where: { sectionId: section.id, kind: "CAMERA" }, select: { userId: true, fromWeek: true, untilWeek: true } })]);
      for (const { userId, ...seen } of change.people) {
        if (!here.includes(userId)) continue;
        const { ask: _ask, ...data } = fromMeeting(toMark(marks.find((mark) => mark.userId === userId)), seen, { cameraFree: covers(free.find((one) => one.userId === userId), week), inPerson: false });
        if (Object.keys(data).length > 0) await put(userId, data);
      }
      return null;
    }
    case "everyone-here":
    case "undo-here": {
      if (confirmed) return no(CONFIRMED);
      if (row.startsAt.getTime() - EARLY > now.getTime()) return no("This class hasn't started yet.");
      if (change.do === "undo-here") {
        await tx.attendanceMark.updateMany({ where: { classSessionId: row.id, userId: { in: change.userIds.filter((userId) => here.includes(userId)) }, state: "HERE" }, data: byHand.state(null) });
        return null;
      }
      const there = await tx.attendanceMark.findMany({ where: { classSessionId: row.id }, select: { userId: true, state: true, excused: true } });
      // Someone with an excuse isn't "unmarked": they said they won't be here.
      const unmarked = here.filter((userId) => !there.some((mark) => mark.userId === userId && (mark.state !== null || mark.excused === true)));
      for (const userId of unmarked) await put(userId, byHand.state("HERE"));
      return null;
    }
    default:
  }

  const { userId } = change;
  const moved = change.do === "answer" && !here.includes(userId) && (await tx.attendanceMark.count({ where: { ...waitsIn(section, viewer), classSessionId: row.id, userId } })) > 0;
  if (!here.includes(userId) && !moved) return no("They aren't in this class anymore.");
  const mark = toMark((await tx.attendanceMark.findUnique({ where: { classSessionId_userId: { classSessionId: row.id, userId } }, select: MARK })) ?? undefined);
  switch (change.do) {
    case "mark":
    case "camera": {
      if (confirmed) return no(CONFIRMED);
      if (row.startsAt.getTime() - EARLY > now.getTime()) return no("This class hasn't started yet.");
      if (change.do === "mark") {
        await put(userId, byHand.state(change.state));
        return null;
      }
      if (row.inPerson) return no("Cameras are only for remote classes.");
      const free = await tx.attendanceException.findUnique({ where: { sectionId_userId_kind: { sectionId: section.id, userId, kind: "CAMERA" } }, select: { fromWeek: true, untilWeek: true } });
      // Whoever said that their camera can be off picked "Excused" for this class then.
      await put(userId, { cameraOff: change.off, cameraExcused: change.off && covers(free ?? undefined, week) ? true : null, cameraBy: "HAND" });
      return null;
    }
    case "excuse": {
      if (confirmed && (mark.state !== "ABSENT" || change.excused === null)) return no(CONFIRMED);
      // Before the class it's only there or not. "Unexcused" is for someone who wasn't here.
      if (mark.state !== "ABSENT" && change.excused === false) return no("Mark them absent first.");
      // From a page that still has them absent. A request can be about their camera now, and this would answer it.
      if (isInClass(mark) && change.excused) return no("They're marked as in class now. Look again first.");
      await put(userId, { excused: change.excused, reason: change.excused ? (change.reason ?? mark.reason) : "", ...settled(mark, change.excused) });
      // A new reason isn't a new answer. Picking the same one again is, for a request that waits.
      if (confirmed && (change.excused !== mark.excused || answers(mark, change.excused))) await audit(change.excused ? "attendance.excused" : "attendance.unexcused", { userId }, { about: "class", ...(answers(mark, change.excused) && { asked: true }) });
      return null;
    }
    case "camera-excuse":
      // Like someone who was marked absent since: then a request is about the absence, and not about the camera.
      if (confirmed && change.excused === null) return no(CONFIRMED);
      if (row.inPerson || !isInClass(mark) || !mark.cameraOff) return no("Their camera isn't marked as off in this class. Look again first.");
      await put(userId, { cameraExcused: change.excused, ...settled(mark, change.excused) });
      if (confirmed && (change.excused !== mark.cameraExcused || answers(mark, change.excused))) await audit(change.excused ? "attendance.excused" : "attendance.unexcused", { userId }, { about: "camera", ...(answers(mark, change.excused) && { asked: true }) });
      return null;
    case "took-part":
      await put(userId, { tookPart: change.tookPart, partBy: "HAND" });
      return null;
    case "forget-meeting": {
      if (confirmed) return no(CONFIRMED);
      const { ask: _ask, ...data } = withoutMeeting(mark);
      await put(userId, data);
      return null;
    }
    case "exception": {
      const where = { sectionId: section.id, userId, kind: change.kind };
      // It's for more classes than this one, and each of them has a lock of its own.
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${`attendance-exception:${section.id}:${userId}`}))::text`;
      if (change.off) {
        await tx.attendanceException.deleteMany({ where });
        return null;
      }
      if (change.untilWeek !== null && change.untilWeek < week) return no("Pick a week from this one on.");
      const there = await tx.attendanceException.findUnique({ where: { sectionId_userId_kind: where }, select: { fromWeek: true, untilWeek: true } });
      const data = weeksAfter(there, week, change.untilWeek);
      await tx.attendanceException.upsert({ where: { sectionId_userId_kind: where }, update: data, create: { ...where, ...data } });
      // Nobody needs to know how often their camera was on then, in this class and in the later ones that it's for.
      if (change.kind === "CAMERA") await tx.attendanceMark.updateMany({ where: { userId, cameraShare: { not: null }, classSession: { sectionId: section.id, week: { gte: week, ...(data.untilWeek !== null && { lte: data.untilWeek }) } } }, data: { cameraShare: null } });
      if (change.kind === "CAMERA" && mark.cameraOff && mark.cameraExcused === null) await put(userId, { cameraExcused: true });
      return null;
    }
    case "answer": {
      if (mark.ask?.status !== "ASKED" || mark.ask.at !== change.askedAt) return no("Someone answered it, or they asked again or took it back since you opened this. Look again first.");
      const outcome = outcomeOf(mark, row.inPerson);
      if (!isFlag(outcome)) return no("This doesn't count against them anymore, so there's nothing to answer.");
      const camera = outcome === "camera-unexcused";
      const excused = camera ? { cameraExcused: change.approve } : { excused: change.approve };
      await put(userId, { ...excused, ask: change.approve ? "APPROVED" : "DECLINED", ...(change.approve ? { askReason: "" } : {}) });
      await audit(change.approve ? "attendance.excused" : "attendance.unexcused", { userId }, { about: camera ? "camera" : "class", asked: true });
      return null;
    }
  }
}

/** Whether picking "Excused" or "Unexcused" by hand answers a request that waits. */
const answers = ({ ask }: Mark, excused: boolean | null) => ask?.status === "ASKED" && excused !== null;

/** What picking "Excused" or "Unexcused" by hand does to a request. */
const settled = ({ ask }: Mark, excused: boolean | null) => (ask === null || excused === null ? {} : excused ? ({ ask: "APPROVED", askReason: "" } as const) : ask.status === "ASKED" ? ({ ask: "DECLINED" } as const) : {});

/** The classes of a fellow's section, and the ones they were marked in before they moved here. */
export async function loadOwnClasses(db: Pick<Db | Tx, "classSession">, userId: string, place: Pick<HomeworkPlace, "semesterId" | "track" | "sectionId">): Promise<OwnClass[]> {
  const rows = await db.classSession.findMany({
    where: { section: { semesterId: place.semesterId, track: place.track }, OR: [{ sectionId: place.sectionId }, { confirmedAt: { not: null }, marks: { some: { userId } } }] },
    orderBy: [{ week: "asc" }, { startsAt: "asc" }],
    select: { id: true, week: true, startsAt: true, inPerson: true, confirmedAt: true, sectionId: true, marks: { where: { userId }, select: MARK } },
  });
  const all = rows.map(({ marks, ...row }) => {
    const mark = toMark(marks[0]);
    return { ...row, mark, outcome: row.confirmedAt ? outcomeOf(mark, row.inPerson) : null };
  });
  return onePerWeek(all, place.sectionId).map(({ id, week, startsAt, inPerson, confirmedAt, mark, outcome }) => ({
    id,
    week,
    startsAt,
    inPerson,
    outcome,
    excusedAhead: !confirmedAt && mark.state !== "HERE" && mark.state !== "LATE" && mark.excused === true,
    reason: mark.excused ? mark.reason : "",
    ask: mark.ask,
    confirmed: confirmedAt !== null,
    cameraShare: confirmedAt && !inPerson && isInClass(mark) ? mark.cameraShare : null,
  }));
}

/** A fellow asks afterwards, or takes it back with null. Only about something that counts against them, in a class that's confirmed. */
export async function askAboutClass(db: Db, { userId, place }: { userId: string; place: HomeworkPlace }, id: string, reason: string | null, now: Date): Promise<"asked" | "taken-back" | "missing" | "settled"> {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM class_sessions WHERE id = ${id} FOR UPDATE`;
    const row = await tx.classSession.findFirst({ where: { id, section: { semesterId: place.semesterId, track: place.track } }, select: { inPerson: true, confirmedAt: true, marks: { where: { userId }, select: MARK } } });
    // What they wrote is theirs to take back, also while someone changes the marks.
    if (!row?.marks[0] || (row.confirmedAt === null && reason !== null)) return "missing";
    const mark = toMark(row.marks[0]);
    const where = { classSessionId_userId: { classSessionId: id, userId } };
    if (reason === null) {
      if (mark.ask?.status === "ASKED") await tx.attendanceMark.update({ where, data: { ask: null, askReason: "", askedAt: null }, select: { userId: true } });
      return "taken-back";
    }
    // The same class that their page has for the week. After a move, one of the section they were in can count for nothing.
    if (!(await loadOwnClasses(tx, userId, place)).some((one) => one.id === id && isFlag(one.outcome))) return "settled";
    await tx.attendanceMark.update({ where, data: { ask: "ASKED", askReason: reason, askedAt: now }, select: { userId: true } });
    return "asked";
  });
}

export type ClassOutcome = { week: number; outcome: NonNullable<ReturnType<typeof outcomeOf>> };

/** How the confirmed classes of a semester went for these fellows of a section, for whoever decides about their level: the same ones that they see themselves. It has no reasons and nothing about speaking. */
export async function loadOutcomes(db: Db, userIds: readonly string[], { semesterId, track, sectionId }: Pick<HomeworkPlace, "semesterId" | "track" | "sectionId">): Promise<Map<string, ClassOutcome[]>> {
  if (userIds.length === 0) return new Map();
  const rows = await db.attendanceMark.findMany({
    where: { userId: { in: [...userIds] }, classSession: { confirmedAt: { not: null }, section: { semesterId, track } } },
    orderBy: [{ classSession: { week: "asc" } }, { classSession: { startsAt: "asc" } }],
    select: { userId: true, state: true, excused: true, cameraOff: true, cameraExcused: true, classSession: { select: { week: true, inPerson: true, sectionId: true } } },
  });
  const found = new Map<string, (ClassOutcome & { sectionId: string })[]>();
  for (const { userId, classSession, ...row } of rows) {
    const outcome = outcomeOf({ ...NO_MARK, ...row }, classSession.inPerson);
    if (outcome) found.set(userId, [...(found.get(userId) ?? []), { week: classSession.week, outcome, sectionId: classSession.sectionId }]);
  }
  return new Map([...found].map(([userId, classes]) => [userId, onePerWeek(classes, sectionId).map(({ week, outcome }) => ({ week, outcome }))]));
}
