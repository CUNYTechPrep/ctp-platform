// What an instructor sees before anything reaches a fellow: every item with its
// newest version, a preview, and how many hints were asked for.

import type { Db } from "../auth/store";
import { canPublish, newestPlaces, type HomeworkViewer } from "./access";
import type { Diagram } from "./diagram";
import { toProblemCode, versionSelect, type Problem } from "./fellow";
import type { TrackName } from "../permissions";
import type { HomeworkKindName } from "./problem-files";
import { readStaffNotes, type StaffNotes } from "./staff-notes";

export type ManagedItem = {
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
  newest: { versionId: string; number: number; published: boolean };
  /** The version fellows see now, when it isn't the newest. */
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

export async function loadManagedItems(db: Db, publishes: Publishes[]): Promise<ManagedItem[]> {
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
    const live = versions.find(({ publishedAt }) => publishedAt !== null);
    return {
      ...item,
      itemId: id,
      title: newest.title,
      section: section?.name ?? null,
      opensAfter: titleOf(opensAfter),
      newest: { versionId: newest.id, number: newest.number, published: newest.publishedAt !== null },
      live: live && live !== newest ? live.number : null,
      turnedIn: submissions.filter(({ status }) => status === "SUBMITTED").length,
      hintsGiven: submissions.reduce((sum, { _count }) => sum + _count.hints, 0),
      chat: chats.get(id) ?? null,
    };
  });
}

export type VersionPreview = Pick<ManagedItem, "interviewPrep" | "opensAfter"> & Pick<Problem, "title" | "prompt" | "appMap" | "code" | "kind" | "week" | "diagrams"> & {
  versionId: string;
  number: number;
  published: boolean;
  /** A newer version is out, so this draft can't go out anymore. */
  replaced: boolean;
  sheetHeading: string;
  staffNotes: StaffNotes | null;
};

/** One version the way a fellow would see it, with its hints beside it. Null for anyone who can't publish it. */
export async function loadVersionPreview(db: Db, viewer: HomeworkViewer, versionId: string): Promise<VersionPreview | null> {
  const version = await db.homeworkVersion.findUnique({
    where: { id: versionId },
    select: { ...versionSelect, number: true, publishedAt: true, diagrams: true, item: { select: { semesterId: true, track: true, week: true, kind: true, sheetHeading: true, interviewPrep: true, opensAfter: openerSelect, versions: { where: { publishedAt: { not: null } }, orderBy: { number: "desc" }, take: 1, select: { number: true } } } } },
  });
  if (!version || !canPublish(viewer, version.item)) return null;
  return {
    versionId: version.id,
    number: version.number,
    published: version.publishedAt !== null,
    replaced: version.publishedAt === null && (version.item.versions[0]?.number ?? 0) > version.number,
    week: version.item.week,
    kind: version.item.kind,
    diagrams: version.diagrams,
    sheetHeading: version.item.sheetHeading,
    interviewPrep: version.item.interviewPrep,
    opensAfter: titleOf(version.item.opensAfter),
    title: version.title,
    prompt: version.prompt,
    appMap: version.appMap as Diagram | null,
    code: toProblemCode(version, "typescript"),
    staffNotes: await readStaffNotes(db, version.id),
  };
}
