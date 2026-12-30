// What an instructor sees before anything reaches a fellow: every item with its
// newest version, a preview, and how many hints were asked for.

import { toQuestions, type Question } from "./questions";
import { loadQuizSections, type QuizSection } from "./quiz";
import type { Db } from "../auth/store";
import { canPublish, newestPlaces, type HomeworkViewer } from "./access";
import type { Diagram } from "./diagram";
import { loadStart, toProblemCode, versionSelect, type Problem } from "./fellow";
import type { TrackName } from "../permissions";
import { loadOutPerSection, loadSectionItems, sectionsOf, type SectionItem } from "./out";
import type { HomeworkKindName } from "./problem-files";
import { readStaffNotes, type StaffNotes } from "./staff-notes";

export type ManagedItem = {
  quiz: boolean;
  itemId: string;
  week: number;
  position: number;
  title: string;
  kind: HomeworkKindName;
  section: string | null;
  interviewPrep: boolean;
  /** The title of the item that has to be turned in first. */
  opensAfter: string | null;
  sheetHeading: string;
  newest: { versionId: string; number: number; /** Out in every section that has it. */ published: boolean; /** The names of the sections where it's out, when that isn't all of them. */ outIn: string[] };
  /** The newest version that's out anywhere, when it isn't the newest. */
  live: number | null;
  turnedIn: number;
  hintsGiven: number;
  chat: ChatTotals | null;
};

/** Totals only, and only of the fellows' chats. Nobody but the fellow reads one. */
export type ChatTotals = {
  messages: number;
  /** Questions the facts had no answer to. Many of them means a fact is missing. */
  notCovered: number;
  /** What a reply from Haiku takes, thinking included. Null before the first one. */
  tokens: { averageIn: number; averageOut: number; mostIn: number; mostOut: number } | null;
};

async function loadChatTotals(db: Db, semesterIds: string[]): Promise<Map<string, ChatTotals>> {
  const fellows = { item: { semesterId: { in: semesterIds } }, looking: false };
  const [messages, notCovered, tokens] = await Promise.all([
    db.chatMessage.groupBy({ by: ["itemId"], where: { ...fellows, kind: "MESSAGE" }, _count: { _all: true } }),
    db.chatMessage.groupBy({ by: ["itemId"], where: { ...fellows, notCovered: true }, _count: { _all: true } }),
    db.chatMessage.groupBy({ by: ["itemId"], where: { ...fellows, tokensOut: { gt: 0 } }, _avg: { tokensIn: true, tokensOut: true }, _max: { tokensIn: true, tokensOut: true } }),
  ]);
  const countOf = (rows: { itemId: string; _count: { _all: number } }[], itemId: string) => rows.find((row) => row.itemId === itemId)?._count._all ?? 0;
  return new Map(
    [...new Set([...messages, ...tokens].map(({ itemId }) => itemId))].map((itemId) => {
      const row = tokens.find((candidate) => candidate.itemId === itemId);
      return [
        itemId,
        {
          messages: countOf(messages, itemId),
          notCovered: countOf(notCovered, itemId),
          tokens: row ? { averageIn: Math.round(row._avg.tokensIn ?? 0), averageOut: Math.round(row._avg.tokensOut ?? 0), mostIn: row._max.tokensIn ?? 0, mostOut: row._max.tokensOut ?? 0 } : null,
        },
      ];
    }),
  );
}

const openerSelect = { select: { versions: { orderBy: { number: "desc" }, take: 1, select: { title: true } } } } as const;
const titleOf = (opener: { versions: { title: string }[] } | null) => opener?.versions[0]?.title ?? null;

/** Whose homework someone publishes: a track in a semester. */
export type Publishes = { semesterId: string; track: TrackName };
export const semestersToPublish = (viewer: HomeworkViewer): Publishes[] => {
  const mine = newestPlaces(viewer).filter((place) => canPublish(viewer, place));
  return mine.filter(({ track }, index) => mine.findIndex((other) => other.track === track) === index).map(({ semesterId, track }) => ({ semesterId, track }));
};

/** Every section someone publishes in, with its items. */
export type SectionPlan = { id: string; name: string; slug: string; semesterId: string; track: TrackName; items: SectionItem[] };
export async function loadPlans(db: Db, publishes: Publishes[], now: Date): Promise<SectionPlan[]> {
  if (publishes.length === 0) return [];
  const sections = await db.section.findMany({ where: { OR: publishes.map(({ semesterId, track }) => ({ semesterId, track })) }, orderBy: { slug: "asc" }, select: { id: true, name: true, slug: true, semesterId: true, track: true } });
  return Promise.all(sections.map(async (section) => ({ ...section, items: await loadSectionItems(db, { ...section, sectionId: section.id }, now) })));
}

export async function loadManagedItems(db: Db, publishes: Publishes[], plans?: SectionPlan[], now = new Date()): Promise<ManagedItem[]> {
  const inSections = plans ?? (await loadPlans(db, publishes, now));
  const items = await db.homeworkItem.findMany({
    where: { OR: publishes.map(({ semesterId, track }) => ({ semesterId, track })) },
    orderBy: [{ week: "asc" }, { position: "asc" }],
    select: {
      id: true,
      week: true,
      position: true,
      kind: true,
      sheetHeading: true,
      interviewPrep: true,
      quiz: true,
      section: { select: { name: true } },
      opensAfter: openerSelect,
      versions: { orderBy: { number: "desc" }, select: { id: true, number: true, title: true, publishedAt: true } },
      submissions: { select: { status: true, _count: { select: { hints: true } } } },
    },
  });
  const chats = await loadChatTotals(db, publishes.map(({ semesterId }) => semesterId));
  return items.flatMap(({ versions, submissions, section, id, opensAfter, ...item }) => {
    const newest = versions[0];
    if (!newest) return [];
    const there = inSections.flatMap(({ name, items: its }) => its.filter(({ itemId }) => itemId === id).map(({ out }) => ({ name, out: out?.versionIds ?? [] })));
    const isOut = (version: (typeof versions)[number]) => version.publishedAt !== null || there.some(({ out }) => out.includes(version.id));
    const live = versions.find(isOut);
    const newestIn = there.filter(({ out }) => out.includes(newest.id)).map(({ name }) => name);
    const everywhere = newest.publishedAt !== null || (there.length > 0 && newestIn.length === there.length);
    return {
      ...item,
      itemId: id,
      title: newest.title,
      section: section?.name ?? null,
      opensAfter: titleOf(opensAfter),
      newest: { versionId: newest.id, number: newest.number, published: everywhere, outIn: everywhere ? [] : newestIn },
      live: live && live !== newest ? live.number : null,
      turnedIn: submissions.filter(({ status }) => status === "SUBMITTED").length,
      hintsGiven: submissions.reduce((sum, { _count }) => sum + _count.hints, 0),
      chat: chats.get(id) ?? null,
    };
  });
}

export type VersionPreview = Pick<ManagedItem, "interviewPrep" | "opensAfter"> & Pick<Problem, "title" | "prompt" | "appMap" | "code" | "packages" | "dataFiles" | "starterRepo" | "startsFrom" | "slug" | "kind" | "week" | "diagrams"> & {
  itemId: string;
  versionId: string;
  number: number;
  published: boolean;
  /** The sections it can still be published in. */
  sections: { id: string; name: string; /** It's out there already. */ out: boolean }[];
  /** A newer version is out, so this draft can't go out anymore. */
  replaced: boolean;
  sheetHeading: string;
  /** Null when it isn't a set of questions. */
  questions: Question[] | null;
  /** Where it's open. Null when it isn't a quiz. */
  quiz: { itemId: string; sections: QuizSection[] } | null;
  staffNotes: StaffNotes | null;
};

/** One version the way a fellow would see it, with its hints beside it. Null for anyone who can't publish it. */
export async function loadVersionPreview(db: Db, viewer: HomeworkViewer, versionId: string, now = new Date()): Promise<VersionPreview | null> {
  const version = await db.homeworkVersion.findUnique({
    where: { id: versionId },
    select: { ...versionSelect, number: true, publishedAt: true, diagrams: true, item: { select: { id: true, sectionId: true, semesterId: true, track: true, week: true, kind: true, quiz: true, sheetHeading: true, interviewPrep: true, slug: true, opensAfterId: true, opensAfter: openerSelect } } },
  });
  if (!version || !canPublish(viewer, version.item)) return null;
  const names = await db.section.findMany({ where: { id: { in: (await sectionsOf(db, version.item)).map(({ id }) => id) } }, orderBy: { slug: "asc" }, select: { id: true, name: true } });
  const there = new Map((await loadOutPerSection(db, version.item.id, now)).map(({ sectionId, out }) => [sectionId, out]));
  const sections = names.map(({ id, name }) => ({ id, name, out: there.get(id)?.versionIds.includes(version.id) ?? false }));
  const published = version.publishedAt !== null || (sections.length > 0 && sections.every(({ out }) => out));
  return {
    itemId: version.item.id,
    versionId: version.id,
    number: version.number,
    published,
    sections,
    replaced: !published && sections.length > 0 && sections.every(({ id }) => (there.get(id)?.newest.number ?? 0) > version.number),
    week: version.item.week,
    kind: version.item.kind,
    diagrams: version.diagrams,
    sheetHeading: version.item.sheetHeading,
    interviewPrep: version.item.interviewPrep,
    opensAfter: titleOf(version.item.opensAfter),
    title: version.title,
    prompt: version.prompt,
    appMap: version.appMap as Diagram | null,
    packages: version.packages,
    dataFiles: version.dataFiles,
    slug: version.item.slug,
    starterRepo: version.starterRepo,
    startsFrom: version.item.kind === "REPO" ? await loadStart(db, version.item.opensAfterId, null) : null,
    code: toProblemCode(version, "typescript"),
    questions: version.item.kind === "QUESTIONS" ? toQuestions(version.questions) : null,
    quiz: version.item.quiz ? { itemId: version.item.id, sections: await loadQuizSections(db, version.item.id, new Date()) } : null,
    staffNotes: await readStaffNotes(db, version.id),
  };
}
