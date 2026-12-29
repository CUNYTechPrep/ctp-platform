// When homework goes out, and in which version. This is the only place that decides it.
//
// Every section has its own time: the start of its class that week, unless an instructor picked
// another one for the week or for one item, or holds it back. Nothing has to run at that moment.
// Each page and route asks here, so homework is out from the first request after its time.
//
// - Until then, a newer import takes the place of the one before.
// - What was imported after that time waits until an instructor publishes it.
// - What's out stays out, also when the class moves (keepOut).

import type { Prisma } from "../../generated/prisma/client";
import type { Db } from "../auth/store";
import type { TrackName } from "../permissions";
import type { HomeworkPlace } from "./access";
import type { DiagramPiecesName } from "./problem-files";
import type { ClassDate } from "./weeks";

/** What an instructor set. About a week or about one item. Held when it has no time. */
export type DateSet = { week: number | null; itemId: string | null; goesOutAt: Date | null };
/** `at` is null when it's held, or when that week has no class. `by` says where it comes from. */
export type Plan = { at: Date | null; held: boolean; by: "class" | "week" | "item" };

/** When an item goes out by itself in a section. One set for the item counts more than one for its week. */
export function planOf({ id, week, quiz = false }: { id?: string; week: number; quiz?: boolean }, set: DateSet[], classes: ClassDate[]): Plan {
  // Only an instructor opens a quiz, by publishing it in a section. Nothing they set for its week counts.
  if (quiz) return { at: null, held: true, by: "item" };
  const own = set.find(({ itemId }) => itemId !== null && itemId === id);
  const picked = own ?? set.find((one) => one.week === week);
  if (picked) return { at: picked.goesOutAt, held: picked.goesOutAt === null, by: own ? "item" : "week" };
  return { at: classes.find((date) => date.week === week)?.startsAt ?? null, held: false, by: "class" };
}

type Times = { id: string; number: number; createdAt: Date; /** Every time it was published by hand, for this section or for all of them. */ published: Date[] };

/** The versions that are out in a section, the newest first, and since when anything is. */
export function versionsOut(versions: Times[], { at }: Plan, now: Date): { ids: string[]; byItself: string | null; since: Date | null } {
  const byHand = versions.filter(({ published }) => published.length > 0);
  const first = byHand.flatMap(({ published }) => published).sort((a, b) => a.getTime() - b.getTime())[0] ?? null;
  // With something out before that time, a newer draft waits to be published.
  const byItself = at !== null && at <= now && !(first && first < at) ? (versions.filter(({ createdAt }) => createdAt <= at).sort((a, b) => b.number - a.number)[0] ?? null) : null;
  const out = versions.filter((version) => version === byItself || byHand.includes(version)).sort((a, b) => b.number - a.number);
  return { ids: out.map(({ id }) => id), byItself: byItself?.id ?? null, since: byItself ? at : first };
}

export type OutVersion = { id: string; number: number; title: string; hintsOn: boolean; interviewerOn: boolean; diagrams: DiagramPiecesName };
/** One item in one section. `newest` is what someone who starts now gets. */
export type OutItem = { itemId: string; newest: OutVersion; /** Every version that's out, so a page that was opened before the newest came out can still save. */ versionIds: string[]; /** The one that went out at its time, without anyone publishing it. */ byItself: string | null; since: Date; plan: Plan };

const DATE_SET = { week: true, itemId: true, goesOutAt: true } as const;
export const itemsOf = ({ semesterId, track, sectionId }: Pick<HomeworkPlace, "semesterId" | "track" | "sectionId">) => ({ semesterId, track, OR: [{ sectionId: null }, { sectionId }] }) satisfies Prisma.HomeworkItemWhereInput;

export type SectionItem = { itemId: string; week: number; quiz: boolean; plan: Plan; versions: (OutVersion & { createdAt: Date })[]; out: OutItem | null };

/** Every item a section has, with what's out of it and when the rest goes out. Drafts are in here, so it's for instructors and this folder only. */
export async function loadSectionItems(db: Pick<Db, "homeworkItem" | "homeworkDate" | "classSession">, place: { semesterId: string; track: TrackName; sectionId: string }, now: Date, only: Prisma.HomeworkItemWhereInput = {}): Promise<SectionItem[]> {
  const { sectionId } = place;
  const [items, set, classes] = await Promise.all([
    db.homeworkItem.findMany({
      where: { AND: [itemsOf(place), only] },
      orderBy: [{ week: "asc" }, { position: "asc" }],
      select: { id: true, week: true, quiz: true, versions: { orderBy: { number: "desc" }, select: { id: true, number: true, title: true, hintsOn: true, interviewerOn: true, diagrams: true, createdAt: true, publishedAt: true, publications: { where: { sectionId }, select: { publishedAt: true } } } } },
    }),
    db.homeworkDate.findMany({ where: { sectionId }, select: DATE_SET }),
    db.classSession.findMany({ where: { sectionId }, select: { week: true, startsAt: true } }),
  ]);
  return items.map(({ id, week, quiz, versions }) => {
    const plan = planOf({ id, week, quiz }, set, classes);
    const { ids, byItself, since } = versionsOut(versions.map(({ publishedAt, publications, ...version }) => ({ ...version, published: [...(publishedAt ? [publishedAt] : []), ...publications.map((row) => row.publishedAt)] })), plan, now);
    const texts = versions.map(({ publishedAt: _all, publications: _here, ...version }) => version);
    const newest = texts.find((version) => version.id === ids[0]);
    return { itemId: id, week, quiz, plan, versions: texts, out: newest && since ? { itemId: id, newest, versionIds: ids, byItself, since, plan } : null };
  });
}

/** What's out in a section. */
export type Out = ReadonlyMap<string, OutItem>;
export async function loadOut(db: Parameters<typeof loadSectionItems>[0], place: Parameters<typeof loadSectionItems>[1], now: Date, only?: Prisma.HomeworkItemWhereInput): Promise<Out> {
  return new Map((await loadSectionItems(db, place, now, only)).flatMap(({ itemId, out }) => (out ? [[itemId, out] as const] : [])));
}

type Sections = { id: string; semesterId: string; track: TrackName }[];
/** The sections that can have an item: its own, or all of its track. */
export const sectionsOf = (db: Pick<Db, "section">, item: { semesterId: string; track: TrackName; sectionId: string | null }): Promise<Sections> =>
  db.section.findMany({ where: { semesterId: item.semesterId, track: item.track, ...(item.sectionId !== null && { id: item.sectionId }) }, orderBy: { slug: "asc" }, select: { id: true, semesterId: true, track: true } });

/** One item in each section that has it. Null where it isn't out yet. A cohort without sections still has what was published for all. */
export async function loadOutPerSection(db: Pick<Db, "section" | "homeworkItem" | "homeworkDate" | "classSession">, itemId: string, now: Date): Promise<{ sectionId: string; out: OutItem | null }[]> {
  const item = await db.homeworkItem.findUnique({ where: { id: itemId }, select: { semesterId: true, track: true, sectionId: true } });
  if (!item) return [];
  const sections = await sectionsOf(db, item);
  return Promise.all(sections.map(async (section) => ({ sectionId: section.id, out: (await loadOut(db, { ...section, sectionId: section.id }, now, { id: itemId })).get(itemId) ?? null })));
}

/**
 * The titles of homework that a person used: the version they work on, or else the one that's out in their
 * section, or in another one if they moved. Null for one that isn't out anywhere.
 */
export async function titlesFor(db: Pick<Db, "section" | "submission" | "homeworkItem" | "homeworkDate" | "classSession">, userId: string, itemIds: string[], now: Date): Promise<(itemId: string) => string | null> {
  const [own, all] = await Promise.all([
    db.submission.findMany({ where: { userId, itemId: { in: itemIds } }, select: { itemId: true, version: { select: { title: true } } } }),
    db.section.findMany({ where: { semester: { homeworkItems: { some: { id: { in: itemIds } } } } }, select: { id: true, semesterId: true, track: true, members: { where: { userId, role: "FELLOW" }, select: { id: true } } } }),
  ]);
  const sections = [...all.filter(({ members }) => members.length > 0), ...all.filter(({ members }) => members.length === 0)];
  const outs = await Promise.all(sections.map((section) => loadOut(db, { ...section, sectionId: section.id }, now, { id: { in: itemIds } })));
  return (itemId) => own.find((row) => row.itemId === itemId)?.version.title ?? outs.flatMap((out) => out.get(itemId) ?? [])[0]?.newest.title ?? null;
}

/**
 * Writes down what went out by itself in a section, before its dates change. Without this, moving a class to a
 * later day would take homework away that fellows already have. Whoever calls it has the lock on the cohort.
 */
export async function keepOut(tx: Pick<Db, "homeworkItem" | "homeworkDate" | "classSession" | "homeworkPublication">, place: { semesterId: string; track: TrackName; sectionId: string }, now: Date, only?: Prisma.HomeworkItemWhereInput): Promise<void> {
  const out = [...(await loadOut(tx, place, now, only)).values()];
  // One that someone published here as well keeps the time it has.
  await tx.homeworkPublication.createMany({ data: out.flatMap(({ byItself, plan }) => (byItself && plan.at ? [{ versionId: byItself, sectionId: place.sectionId, publishedAt: plan.at }] : [])), skipDuplicates: true });
}
