// The schedule an instructor sees: weeks down, sections across, and when each piece of homework
// goes out. And changing that, for a week or for one item (out.ts has the rule).

import { z } from "zod";

import { writeAudits } from "../admin/write-audit";
import type { Db } from "../auth/store";
import { TRACK_LABELS, type TrackName } from "../permissions";
import { isPast, runningTerm, TERM_LABELS } from "../semesters";
import { canPublish, type HomeworkViewer } from "./access";
import { lockCohort, LONG_WRITE } from "./long-write";
import { keepOut, loadSectionItems, planOf, type Plan, type SectionItem } from "./out";
import { loadManagedItems, loadPlans, type ManagedItem, type Publishes, type SectionPlan } from "./publishing";
import { dueAt, formatClassTime, fromNewYorkClock, toNewYorkClock, type ClassDate } from "./weeks";

/**
 * "out" since `at`, "date" goes out at `at`, "held" waits for the instructor, "none" has no class date yet.
 * "late" was imported after its time, so nothing sends it out.
 */
export type When = { state: "out" | "date" | "held" | "none" | "late"; at: Date | null };
export type Cell = When & {
  sectionId: string;
  /** Where the time comes from. */
  by: Plan["by"];
  /** The class it goes by when nobody picks a time, or for one item the time of its week. `text` is that time in words. */
  usual: { at: string; text: string } | null;
  /** Nothing in here can change anymore. */
  fixed: boolean;
  /** What the window starts with, on the clock in New York. */
  clock: string | null;
};
export type ScheduleItem = { itemId: string; versionId: string; title: string; /** Someone opens it in class, so it has no time. */ quiz: boolean; /** One for each section. Null where the section doesn't have it. */ cells: (Cell | null)[]; warnings: string[] };
export type ScheduleWeek = { week: number; cells: Cell[]; items: ScheduleItem[] };
export type Schedule = { semesterId: string; track: TrackName; title: string; sections: { id: string; name: string }[]; weeks: ScheduleWeek[]; items: ManagedItem[] };

const whenOf = ({ out, plan }: Pick<SectionItem, "out" | "plan">, now: Date): When =>
  out ? { state: "out", at: out.since } : plan.held ? { state: "held", at: null } : plan.at === null ? { state: "none", at: null } : plan.at <= now ? { state: "late", at: plan.at } : { state: "date", at: plan.at };

const usualOf = (at: Date | null) => at && { at: at.toISOString(), text: formatClassTime(at) };

/** What an instructor should look at. */
function warningsOf(item: SectionItem, when: When, { name, classes, first }: { name: string; classes: ClassDate[]; first: SectionItem | undefined }, now: Date): string[] {
  const due = dueAt(classes, item.week);
  const opens = first && whenOf(first, now);
  return [
    ...(when.state === "late" ? [`${name}: it was imported after its time, so it waits. Pick a time or publish it.`] : []),
    ...(when.state === "none" ? [`${name}: week ${item.week} has no class date yet, so it doesn't go out.`] : []),
    ...(when.state === "date" && due && when.at! >= due ? [`${name}: it goes out after it's due, on ${formatClassTime(due)}.`] : []),
    ...(when.state === "date" && opens && opens.state !== "out" && (opens.state !== "date" || opens.at! > when.at!) ? [`${name}: the part before it isn't out by then, so nobody can open this one.`] : []),
  ];
}

/** Every semester of their newest cohort that isn't over, the one that's running first. So spring can be planned in the fall. */
export async function semestersToPlan(db: Db, viewer: HomeworkViewer, now: Date): Promise<(Publishes & { title: string })[]> {
  const mine = viewer.places.filter((place) => place.cohortId === viewer.places[0]!.cohortId && canPublish(viewer, place));
  const groups = mine.filter(({ semesterId, track }, index) => mine.findIndex((other) => other.semesterId === semesterId && other.track === track) === index);
  const semesters = await db.semester.findMany({ where: { id: { in: groups.map(({ semesterId }) => semesterId) } }, select: { id: true, term: true, cohort: { select: { semesters: { select: { term: true, startsOn: true } } } } } });
  const all = groups.flatMap(({ semesterId, track }) => {
    const semester = semesters.find(({ id }) => id === semesterId);
    if (!semester) return [];
    const { term, cohort } = semester;
    return [{ semesterId, track, title: `${TERM_LABELS[term]}, ${TRACK_LABELS[track].toLowerCase()}`, past: isPast(term, cohort.semesters, now), running: runningTerm(cohort.semesters, now) === term }];
  });
  const open = all.filter(({ past }) => !past);
  return (open.length > 0 ? open : all).sort((a, b) => Number(b.running) - Number(a.running)).map(({ past: _past, running: _running, ...group }) => group);
}

export async function loadSchedules(db: Db, publishes: (Publishes & { title: string })[], now: Date): Promise<Schedule[]> {
  const plans = await loadPlans(db, publishes, now);
  const [items, sessions, set] = await Promise.all([
    Promise.all(publishes.map((one) => loadManagedItems(db, [one], plans.filter(({ semesterId, track }) => semesterId === one.semesterId && track === one.track), now))),
    db.classSession.findMany({ where: { sectionId: { in: plans.map(({ id }) => id) } }, orderBy: { week: "asc" }, select: { sectionId: true, week: true, startsAt: true } }),
    db.homeworkDate.findMany({ where: { sectionId: { in: plans.map(({ id }) => id) } }, select: { sectionId: true, week: true, itemId: true, goesOutAt: true } }),
  ]);
  const opensAfter = new Map((await db.homeworkItem.findMany({ where: { opensAfterId: { not: null }, OR: publishes.map(({ semesterId, track }) => ({ semesterId, track })) }, select: { id: true, opensAfterId: true } })).map(({ id, opensAfterId }) => [id, opensAfterId]));
  return publishes.map(({ semesterId, track, title }, index): Schedule => {
    const sections = plans.filter((plan) => plan.semesterId === semesterId && plan.track === track);
    const about = (plan: SectionPlan) => ({ classes: sessions.filter(({ sectionId }) => sectionId === plan.id), set: set.filter(({ sectionId }) => sectionId === plan.id) });
    const managed = items[index]!;
    const weeks = [...new Set(managed.map(({ week }) => week))].map((week): ScheduleWeek => ({
      week,
      cells: sections.map((section) => {
        const { classes, set: own } = about(section);
        const plan = planOf({ week }, own, classes);
        const there = section.items.filter((item) => item.week === week && !item.quiz);
        const when = whenOf({ out: null, plan }, now);
        const fixed = there.every(({ out }) => out !== null);
        // The time of a week that has begun is when it went out, as long as something did.
        const state = when.state === "late" ? "out" : when.state;
        return { sectionId: section.id, state, at: when.at, by: plan.by, usual: usualOf(planOf({ week }, [], classes).at), fixed, clock: plan.at && toNewYorkClock(plan.at) };
      }),
      items: managed.filter((item) => item.week === week).map((item): ScheduleItem => {
        const cells = sections.map((section): (Cell & { warnings: string[] }) | null => {
          const there = section.items.find(({ itemId }) => itemId === item.itemId);
          if (!there) return null;
          const { classes, set: own } = about(section);
          const when = whenOf(there, now);
          const first = section.items.find(({ itemId }) => itemId === opensAfter.get(item.itemId));
          return { sectionId: section.id, ...when, by: there.plan.by, usual: usualOf(planOf({ week }, own, classes).at), fixed: there.quiz || there.out !== null, clock: there.plan.at && toNewYorkClock(there.plan.at), warnings: there.quiz ? [] : warningsOf(there, when, { name: section.name, classes, first }, now) };
        });
        return { itemId: item.itemId, versionId: item.newest.versionId, title: item.title, quiz: item.quiz, warnings: cells.flatMap((cell) => cell?.warnings ?? []), cells: cells.map((cell) => { if (!cell) return null; const { warnings: _warnings, ...rest } = cell; return rest; }) };
      }),
    }));
    return { semesterId, track, title, sections: sections.map(({ id, name }) => ({ id, name })), weeks, items: managed };
  });
}

const id = z.string().min(1).max(100);
export const dateSchema = z
  .object({
    sectionIds: z.array(id).min(1).max(20),
    week: z.number().int().min(1).max(20).optional(),
    itemId: id.optional(),
    /** A time on the clock in New York, "hold" to keep it back, or "usual" for the class or the time of its week. */
    when: z.union([z.literal("hold"), z.literal("usual"), z.object({ clock: z.string().max(20) }).strict()]),
  })
  .strict()
  .refine(({ week, itemId }) => (week === undefined) !== (itemId === undefined), "Send a week or an item, and not both.");
export type DateChange = z.infer<typeof dateSchema>;

const YEAR = 366 * 24 * 60 * 60 * 1000;

/** Sets when homework goes out in some sections. All of them or none. What's out already stays out, whatever the new time is. */
export async function setDates(db: Db, viewer: HomeworkViewer, { sectionIds, week, itemId, when }: DateChange, now = new Date()): Promise<{ ok: true } | { ok: false; status: 404 | 409 | 422; message: string }> {
  const missing = { ok: false, status: 404, message: "There's nothing here." } as const;
  const no = (message: string) => ({ ok: false, status: 409, message }) as const;
  const ids = [...new Set(sectionIds)];
  const [sections, item] = await Promise.all([
    db.section.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, cohortId: true, semesterId: true, track: true } }),
    itemId === undefined ? null : db.homeworkItem.findUnique({ where: { id: itemId }, select: { semesterId: true, track: true, sectionId: true, quiz: true } }),
  ]);
  if (sections.length !== ids.length || sections.some((section) => !canPublish(viewer, section))) return missing;
  const { semesterId, track, cohortId } = sections[0]!;
  if (sections.some((section) => section.semesterId !== semesterId || section.track !== track)) return missing;
  if (itemId !== undefined && (!item || (item.sectionId !== null && ids.some((one) => one !== item.sectionId)) || item.semesterId !== semesterId || item.track !== track)) return missing;
  if (item?.quiz) return no("A quiz has no date. Open it from its own page when class starts.");
  const goesOutAt = typeof when === "object" ? fromNewYorkClock(when.clock) : null;
  if (typeof when === "object" && !goesOutAt) return { ok: false, status: 422, message: "Pick a date and a time." };
  if (goesOutAt && goesOutAt <= now) return { ok: false, status: 422, message: "That time has passed. Pick a later one, or publish it now." };
  if (goesOutAt && goesOutAt.getTime() > now.getTime() + YEAR) return { ok: false, status: 422, message: "That's more than a year from now. Check the date." };

  return db.$transaction(async (tx) => {
    // The same lock an import and publishing take.
    await lockCohort(tx, cohortId);
    const only = itemId === undefined ? { week } : { id: itemId };
    // Every section is checked before anything is written, because a refusal here takes nothing back.
    for (const { id: sectionId, name } of sections) {
      const place = { semesterId, track, sectionId };
      // A quiz doesn't go out with its week.
      const there = (await loadSectionItems(tx, place, now, only)).filter(({ quiz }) => !quiz);
      if (there.length > 0 && there.every(({ out }) => out !== null)) return no(`${itemId === undefined ? `Week ${week}` : "This one"} is out already in ${name}. What's out stays out.`);
      if (when === "usual") {
        const [set, classes] = await Promise.all([tx.homeworkDate.findMany({ where: { sectionId }, select: { week: true, itemId: true, goesOutAt: true } }), tx.classSession.findMany({ where: { sectionId }, select: { week: true, startsAt: true } })]);
        const { at } = planOf({ week: week ?? there[0]!.week }, itemId === undefined ? [] : set.filter((one) => one.itemId === null), classes);
        // Otherwise it would go out this moment, without anyone saying so.
        if (at && at <= now) return no(`The usual time in ${name} has passed. Pick another time, or publish it now.`);
      }
    }
    for (const { id: sectionId } of sections) {
      await keepOut(tx, { semesterId, track, sectionId }, now, only);
      const key = itemId === undefined ? { sectionId_week: { sectionId, week: week! } } : { sectionId_itemId: { sectionId, itemId } };
      if (when === "usual") await tx.homeworkDate.deleteMany({ where: { sectionId, ...(itemId === undefined ? { week } : { itemId }) } });
      else await tx.homeworkDate.upsert({ where: key, update: { goesOutAt, held: goesOutAt === null }, create: { sectionId, ...(itemId === undefined ? { week } : { itemId }), goesOutAt, held: goesOutAt === null } });
    }
    const about = { ...(itemId === undefined ? { week } : { itemId }), when: typeof when === "object" ? goesOutAt!.toISOString() : when };
    await writeAudits(tx, sections.map(({ id: sectionId }) => ({ action: "homework.date_set", actorId: viewer.userId, targetType: "section", targetId: sectionId, metadata: about })));
    return { ok: true } as const;
  }, LONG_WRITE);
}
