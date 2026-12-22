// What an instructor sees before anything reaches a fellow: every item with its
// newest version, a preview, and how many hints were asked for.

import type { Db } from "../auth/store";
import { canPublish, newestPlaces, type HomeworkViewer } from "./access";
import type { Diagram } from "./diagram";
import { toProblemCode, versionSelect, type Problem } from "./fellow";
import type { HomeworkKindName } from "./problem-files";
import { readStaffNotes, type StaffNotes } from "./staff-notes";

export type ManagedItem = {
  itemId: string;
  week: number;
  position: number;
  title: string;
  kind: HomeworkKindName;
  section: string | null;
  sheetHeading: string;
  newest: { versionId: string; number: number; published: boolean };
  /** The version fellows see now, when it isn't the newest. */
  live: number | null;
  turnedIn: number;
  hintsGiven: number;
};

export const cohortsToPublish = (viewer: HomeworkViewer) => [...new Set(newestPlaces(viewer).filter((place) => canPublish(viewer, place.cohortId)).map(({ cohortId }) => cohortId))];

export async function loadManagedItems(db: Db, cohortIds: string[]): Promise<ManagedItem[]> {
  const items = await db.homeworkItem.findMany({
    where: { cohortId: { in: cohortIds } },
    orderBy: [{ week: "asc" }, { position: "asc" }],
    select: {
      id: true,
      week: true,
      position: true,
      kind: true,
      sheetHeading: true,
      section: { select: { name: true } },
      versions: { orderBy: { number: "desc" }, select: { id: true, number: true, title: true, publishedAt: true } },
      submissions: { select: { status: true, _count: { select: { hints: true } } } },
    },
  });
  return items.flatMap(({ versions, submissions, section, id, ...item }) => {
    const newest = versions[0];
    if (!newest) return [];
    const live = versions.find(({ publishedAt }) => publishedAt !== null);
    return {
      ...item,
      itemId: id,
      title: newest.title,
      section: section?.name ?? null,
      newest: { versionId: newest.id, number: newest.number, published: newest.publishedAt !== null },
      live: live && live !== newest ? live.number : null,
      turnedIn: submissions.filter(({ status }) => status === "SUBMITTED").length,
      hintsGiven: submissions.reduce((sum, { _count }) => sum + _count.hints, 0),
    };
  });
}

export type VersionPreview = Pick<Problem, "title" | "prompt" | "appMap" | "code" | "kind" | "week" | "diagrams"> & {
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
    select: { ...versionSelect, number: true, publishedAt: true, diagrams: true, item: { select: { cohortId: true, week: true, kind: true, sheetHeading: true, versions: { where: { publishedAt: { not: null } }, orderBy: { number: "desc" }, take: 1, select: { number: true } } } } },
  });
  if (!version || !canPublish(viewer, version.item.cohortId)) return null;
  return {
    versionId: version.id,
    number: version.number,
    published: version.publishedAt !== null,
    replaced: version.publishedAt === null && (version.item.versions[0]?.number ?? 0) > version.number,
    week: version.item.week,
    kind: version.item.kind,
    diagrams: version.diagrams,
    sheetHeading: version.item.sheetHeading,
    title: version.title,
    prompt: version.prompt,
    appMap: version.appMap as Diagram | null,
    code: toProblemCode(version, "typescript"),
    staffNotes: await readStaffNotes(db, version.id),
  };
}
