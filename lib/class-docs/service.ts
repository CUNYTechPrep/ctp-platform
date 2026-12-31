// Reading the class docs: the file of a track, with the section's own class dates and homework. A draft only leaves here for an
// instructor of its track, and never for the page that's shown in class. That page has nothing about any one fellow either: it
// doesn't even load what someone turned in.

import type { Db } from "../auth/store";
import type { HomeworkPlace } from "../homework/access";
import { loadWeeks, type HomeworkWeek } from "../homework/fellow";
import { loadOut } from "../homework/out";
import type { HomeworkKindName } from "../homework/problem-files";
import { dueAt } from "../homework/weeks";
import type { DocsPlace } from "./access";
import { lineOf, sprintWords, type ClassLine } from "./line";
import type { ClassPage } from "./parts";
import { partsFor, saidTo, type FileWeek, type SyllabusFile } from "./syllabus-file";

/** One week as a section reads it. */
export type WeekText = Pick<FileWeek, "title" | "body" | "dates" | "links" | "draft"> & { speakers: string[]; notes: string[]; /** What the class is made of, in order. Empty when the file doesn't say. */ parts: string[] };
export type SyllabusWeek = {
  week: number;
  at: Date | null;
  /** Null without a class. */
  inPerson: boolean | null;
  sprint: string | null;
  /** Null when it isn't in the file, or when it's a draft that isn't theirs to see. */
  text: WeekText | null;
};
export type Syllabus = { line: ClassLine; /** The weeks that are drafts, for its instructors. */ drafts: number[]; open: SyllabusWeek | null };

/** The line of a section and one of its weeks: `wanted`, or the one that opens by itself. */
export async function loadSyllabus(db: Db, file: SyllabusFile, place: DocsPlace, now: Date, { wanted = null, drafts, early = 0, more = [] }: { wanted?: number | null; drafts: boolean; early?: number; /** Weeks that have something else to read. */ more?: readonly number[] }): Promise<Syllabus> {
  const classes = await db.classSession.findMany({ where: { sectionId: place.sectionId }, select: { week: true, startsAt: true, inPerson: true } });
  const weeks = file.weeks.filter(({ draft }) => drafts || !draft);
  const line = lineOf(classes, [...weeks.map(({ week }) => week), ...more], now, early);
  const found = weeks.filter(({ draft }) => draft).map(({ week }) => week);
  // Another section may not have the week that was open.
  const stop = line.stops.find(({ week }) => week === wanted) ?? line.stops.find(({ week }) => week === line.opensOn);
  if (!stop) return { line, drafts: found, open: null };
  const text = weeks.find(({ week }) => week === stop.week);
  return {
    line,
    drafts: found,
    open: {
      week: stop.week,
      at: stop.at,
      inPerson: classes.find((one) => one.week === stop.week)?.inPerson ?? null,
      sprint: sprintWords(place.track, stop.week),
      text: text ? { title: text.title, body: text.body, dates: text.dates, links: text.links, draft: text.draft, speakers: saidTo(text.speakers, place.sectionName), notes: saidTo(text.notes, place.sectionName), parts: partsFor(text, place.sectionName) } : null,
    },
  };
}

const homeworkPlace = ({ sectionId, sectionName, sectionSlug, cohortId, semesterId, track }: DocsPlace): HomeworkPlace => ({ sectionId, sectionName, sectionSlug, cohortId, semesterId, track });

/** The homework that's out in this section: a fellow's with how far they are, and for whoever teaches without anyone's. Null when the homework pages wouldn't open for them. */
export async function loadHomework(db: Db, place: DocsPlace, userId: string, now: Date): Promise<HomeworkWeek[] | null> {
  return place.hasHomework ? loadWeeks(db, homeworkPlace(place), userId, now, place.as !== "FELLOW") : null;
}

export type ClassHomework = { due: Date | null; items: { slug: string; title: string; kind: HomeworkKindName; quiz: boolean }[] };
/**
 * A week's homework for the screen in class: only what everyone in the section has to do. An Interview Prep Task is optional for most, and
 * the name of a Part 2 would say something to fellows who can't open it yet.
 */
export async function loadClassHomework(db: Db, place: DocsPlace, week: number, now: Date): Promise<ClassHomework> {
  const [out, classes] = await Promise.all([
    loadOut(db, homeworkPlace(place), now, { week, interviewPrep: false, opensAfterId: null }),
    db.classSession.findMany({ where: { sectionId: place.sectionId }, select: { week: true, startsAt: true } }),
  ]);
  const items = await db.homeworkItem.findMany({ where: { id: { in: [...out.keys()] } }, orderBy: { position: "asc" }, select: { id: true, slug: true, kind: true, quiz: true } });
  return { due: dueAt(classes, week), items: items.map(({ id, slug, kind, quiz }) => ({ slug, title: out.get(id)!.newest.title, kind, quiz })) };
}

/** One of the other pages. Null when there's nothing for them to read. */
export function pageOf({ pages }: SyllabusFile, slug: ClassPage["slug"], drafts: boolean): { body: string; draft: boolean } | null {
  const page = pages.find((one) => one.slug === slug);
  return page && page.body !== "" && (drafts || !page.draft) ? { body: page.body, draft: page.draft } : null;
}
