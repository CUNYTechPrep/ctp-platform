// Reading and saving the class docs. A draft only leaves here for an instructor of its track, and never for the page that's
// shown in class. That page has nothing about any one fellow either: it doesn't even load what someone turned in.

import type { Prisma } from "../../generated/prisma/client";
import { writeAudit } from "../admin/write-audit";
import type { Db, Tx } from "../auth/store";
import { canPublish, type HomeworkPlace, type HomeworkViewer } from "../homework/access";
import { loadWeeks, type HomeworkWeek } from "../homework/fellow";
import { loadOut } from "../homework/out";
import type { HomeworkKindName } from "../homework/problem-files";
import { dueAt } from "../homework/weeks";
import { NO_NAME } from "../profiles/name";
import type { DocsPlace } from "./access";
import { lineOf, sprintWords, type ClassLine } from "./line";
import { NOTHING, sameWords, type ClassPage, type Part, type SavedText, type SaveInput, type Words } from "./parts";

/** One week as a section reads it. */
export type WeekText = { title: string; body: string; speaker: string; note: string; draft: boolean };
export type SyllabusWeek = {
  week: number;
  at: Date | null;
  /** Null without a class. */
  inPerson: boolean | null;
  sprint: string | null;
  /** Null when nobody wrote it, or when it's a draft that isn't theirs to see. */
  text: WeekText | null;
};
export type Syllabus = { line: ClassLine; /** The weeks with a draft, for its instructors. */ drafts: number[]; open: SyllabusWeek | null };

type Of = Pick<DocsPlace, "semesterId" | "track">;
const weeksOf = ({ semesterId, track }: Of, drafts: boolean) => ({ semesterId, track, kind: "WEEK", ...(drafts ? {} : { published: true }) }) satisfies Prisma.ClassTextWhereInput;

/** The line of a section and one of its weeks: `wanted`, or the one that opens by itself. */
export async function loadSyllabus(db: Db, place: DocsPlace, now: Date, { wanted = null, drafts, early = 0, more = [] }: { wanted?: number | null; drafts: boolean; early?: number; /** Weeks that have something else to read. */ more?: readonly number[] }): Promise<Syllabus> {
  const [classes, texts] = await Promise.all([
    db.classSession.findMany({ where: { sectionId: place.sectionId }, select: { week: true, startsAt: true, inPerson: true } }),
    db.classText.findMany({ where: weeksOf(place, drafts), select: { week: true, published: true } }),
  ]);
  const line = lineOf(classes, [...texts.map(({ week }) => week), ...more], now, early);
  // Another section may not have the week that was open.
  const stop = line.stops.find(({ week }) => week === wanted) ?? line.stops.find(({ week }) => week === line.opensOn);
  const found = texts.filter(({ published }) => !published).map((text) => text.week);
  if (!stop) return { line, drafts: found, open: null };
  const text = await db.classText.findFirst({
    where: { ...weeksOf(place, drafts), week: stop.week },
    select: { title: true, body: true, speaker: true, published: true, sections: { where: { sectionId: place.sectionId }, select: { speaker: true, note: true } } },
  });
  const own = text?.sections[0];
  return {
    line,
    drafts: found,
    open: {
      week: stop.week,
      at: stop.at,
      inPerson: classes.find((one) => one.week === stop.week)?.inPerson ?? null,
      sprint: sprintWords(place.track, stop.week),
      text: text && { title: text.title, body: text.body, speaker: own?.speaker || text.speaker, note: own?.note ?? "", draft: !text.published },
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
 * A week's homework for the screen in class: only what everyone in the section has. Interview prep and a Part 2 stay out, because their
 * names would say something to fellows who don't have them.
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
export async function loadPage(db: Pick<Db, "classText">, { semesterId, track }: Of, kind: ClassPage["kind"], drafts: boolean): Promise<{ body: string; draft: boolean } | null> {
  const row = await db.classText.findUnique({ where: { semesterId_track_kind_week: { semesterId, track, kind, week: 0 } }, select: { body: true, published: true } });
  return row && (row.published || drafts) ? { body: row.body, draft: !row.published } : null;
}

const SAVED = {
  id: true, title: true, body: true, speaker: true, published: true, version: true, updatedAt: true,
  savedBy: { select: { name: true, githubLogin: true } },
  sections: { select: { sectionId: true, speaker: true, note: true } },
} satisfies Prisma.ClassTextSelect;

export type SectionName = { id: string; name: string };
const sectionsOf = (db: Pick<Db | Tx, "section">, { semesterId, track }: Of): Promise<SectionName[]> => db.section.findMany({ where: { semesterId, track }, orderBy: { slug: "asc" }, select: { id: true, name: true } });

async function readSaved(db: Pick<Db | Tx, "classText">, { semesterId, track }: Of, { kind, week }: Part): Promise<(SavedText & { id: string }) | null> {
  const row = await db.classText.findUnique({ where: { semesterId_track_kind_week: { semesterId, track, kind, week } }, select: SAVED });
  if (!row) return null;
  const { id, title, body, speaker, published, version, updatedAt, savedBy, sections } = row;
  return { id, version, savedBy: savedBy && (savedBy.name.trim() || savedBy.githubLogin || NO_NAME), savedAt: updatedAt.toISOString(), words: { title, body, speaker, published, sections: sections.map(({ sectionId, ...own }) => ({ id: sectionId, ...own })) } };
}
const without = ({ id: _id, ...saved }: SavedText & { id: string }): SavedText => saved;
const NOTHING_SAVED: SavedText = { version: 0, savedBy: null, savedAt: null, words: { ...NOTHING, sections: [] } };

/** What the editor starts with. Null for everyone who doesn't write these docs. */
export async function loadForEditor(db: Db, viewer: HomeworkViewer, of: Of, part: Part): Promise<{ saved: SavedText; sections: SectionName[] } | null> {
  if (!canPublish(viewer, of)) return null;
  const [saved, sections] = await Promise.all([readSaved(db, of, part), part.kind === "WEEK" ? sectionsOf(db, of) : []]);
  return { saved: saved ? without(saved) : NOTHING_SAVED, sections };
}

export type SaveResult = { ok: true; saved: SavedText } | { ok: false; status: 404 } | { ok: false; status: 409; /** What somebody else saved in the meantime. */ saved: SavedText };

/** Saves a text, unless somebody else saved it since the page was opened. */
export async function saveText(db: Db, viewer: HomeworkViewer, { semesterId, track, part, expected, words }: SaveInput): Promise<SaveResult> {
  const of: Of = { semesterId, track };
  if (!canPublish(viewer, of)) return { ok: false, status: 404 };
  return db.$transaction(async (tx): Promise<SaveResult> => {
    // Two people can save the first version at the same moment, and then there's no row of it to lock yet.
    await tx.$queryRaw`SELECT id FROM semesters WHERE id = ${semesterId} FOR NO KEY UPDATE`;
    const before = await readSaved(tx, of, part);
    const here = part.kind === "WEEK" ? await sectionsOf(tx, of) : [];
    // A section that's gone has nobody to read its note.
    const mine: Words = { ...words, ...(part.kind === "WEEK" ? {} : { title: "", speaker: "" }), sections: words.sections.filter(({ id }) => here.some((one) => one.id === id)) };
    // Also when an answer got lost and the page sends the same again.
    if (before && sameWords(before.words, mine)) return { ok: true, saved: without(before) };
    if ((before?.version ?? 0) !== expected) return { ok: false, status: 409, saved: before ? without(before) : NOTHING_SAVED };
    const { sections, ...text } = mine;
    const { id } = await tx.classText.upsert({
      where: { semesterId_track_kind_week: { semesterId, track, kind: part.kind, week: part.week } },
      update: { ...text, version: expected + 1, savedById: viewer.userId },
      create: { ...text, ...of, ...part, savedById: viewer.userId },
      select: { id: true },
    });
    await tx.classTextSection.deleteMany({ where: { textId: id } });
    await tx.classTextSection.createMany({ data: sections.filter(({ speaker, note }) => speaker !== "" || note !== "").map(({ id: sectionId, speaker, note }) => ({ textId: id, sectionId, speaker, note })) });
    const was = before?.words.published ?? false;
    const action = was === words.published ? "class_docs.saved" : words.published ? "class_docs.published" : "class_docs.hidden";
    // Which text it was, and never what it says.
    await writeAudit(tx, { actorId: viewer.userId, action, targetType: "class_text", targetId: id, metadata: { track, kind: part.kind, ...(part.kind === "WEEK" ? { week: part.week } : {}), term: await termOf(tx, semesterId), version: expected + 1 } });
    return { ok: true, saved: without((await readSaved(tx, of, part))!) };
  });
}
const termOf = async (tx: Tx, semesterId: string) => (await tx.semester.findUniqueOrThrow({ where: { id: semesterId }, select: { term: true } })).term;

