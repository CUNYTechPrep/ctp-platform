// What a fellow's pages read: the weeks, and one problem with their own work.
// Only published text comes out of here, and nothing from the staff-only tables.

import type { Prisma } from "../../generated/prisma/client";
import type { ExcuseStatus, SubmissionStatus } from "../../generated/prisma/enums";
import type { Db } from "../auth/store";
import type { RunnerLanguage, RunnerTests } from "../runner/protocol";
import type { HomeworkPlace } from "./access";
import type { DesignAnswer } from "./design-answers";
import type { Diagram } from "./diagram";
import { toClaims, type Claims, type Entry } from "./entry";
import type { Excuse } from "./excuse-state";
import { toRunner } from "./languages";
import type { DiagramPiecesName, HomeworkKindName } from "./problem-files";
import { reviewOf, type SharedAnswer } from "./share-state";
import { currentWeek, dueAt, type ClassDate } from "./weeks";
import { toWork, workSelect } from "./work";

/** "past-due" is not turned in and not excused. Excused work is never "turned-in-late". */
export type Progress = "not-started" | "started" | "turned-in" | "turned-in-late" | "excuse-asked" | "excused" | "past-due";
export type WeekItem = { slug: string; title: string; kind: HomeworkKindName; progress: Progress; /** Flagged to share in class. */ shared: boolean };
export type HomeworkWeek = { week: number; due: Date | null; current: boolean; items: WeekItem[] };

type Standing = { submission: { status: SubmissionStatus; submittedAt: Date | null } | null | undefined; excuse: { status: ExcuseStatus } | null | undefined; due: Date | null; now: Date };

export function progressOf({ submission, excuse, due, now }: Standing): Progress {
  if (submission?.status === "SUBMITTED" && submission.submittedAt) return due && submission.submittedAt >= due && excuse?.status !== "APPROVED" ? "turned-in-late" : "turned-in";
  if (excuse?.status === "APPROVED") return "excused";
  if (excuse?.status === "ASKED") return "excuse-asked";
  if (due && now >= due) return "past-due";
  return submission ? "started" : "not-started";
}

/** Late work counts, and so does being excused. */
export const isSettled = (progress: Progress) => progress === "turned-in" || progress === "turned-in-late" || progress === "excused";

/** Work can change until it's due. Work that isn't turned in yet can still change after that. */
export function canStillChange(status: SubmissionStatus | null, due: Date | null, now: Date): boolean {
  return status !== "SUBMITTED" || due === null || now < due;
}

/** What this section can see. */
export const visibleTo = (place: HomeworkPlace) => ({
  cohortId: place.cohortId,
  OR: [{ sectionId: null }, { sectionId: place.sectionId }],
  versions: { some: { publishedAt: { not: null } } },
});

const newestPublished = { where: { publishedAt: { not: null } }, orderBy: { number: "desc" }, take: 1 } as const;

const pickWork = (row: Parameters<typeof toWork>[0]) => {
  const { body, claims, drafts, answers } = toWork(row);
  return { body, claims, drafts, answers };
};

async function classDates(db: Db, place: HomeworkPlace): Promise<ClassDate[]> {
  return db.classSession.findMany({ where: { sectionId: place.sectionId }, select: { week: true, startsAt: true } });
}

/** Every week that has something published, in order. */
export async function loadWeeks(db: Db, place: HomeworkPlace, userId: string, now: Date): Promise<HomeworkWeek[]> {
  const [items, classes] = await Promise.all([
    db.homeworkItem.findMany({
      where: visibleTo(place),
      orderBy: [{ week: "asc" }, { position: "asc" }],
      select: {
        slug: true,
        week: true,
        kind: true,
        versions: { ...newestPublished, select: { title: true } },
        submissions: { where: { userId }, select: { status: true, submittedAt: true, version: { select: { title: true } }, shareFlag: { select: { id: true } } } },
        excuses: { where: { userId }, select: { status: true } },
      },
    }),
    classDates(db, place),
  ]);
  const current = currentWeek(classes, now);
  const weeks = new Map<number, HomeworkWeek>();
  for (const item of items) {
    const due = dueAt(classes, item.week);
    const week = weeks.get(item.week) ?? { week: item.week, due, current: item.week === current, items: [] };
    weeks.set(item.week, week);
    const submission = item.submissions[0];
    week.items.push({ slug: item.slug, title: submission?.version.title ?? item.versions[0]!.title, kind: item.kind, progress: progressOf({ submission, excuse: item.excuses[0], due, now }), shared: Boolean(submission?.shareFlag) });
  }
  return [...weeks.values()];
}

export type ProblemWork = {
  status: SubmissionStatus;
  submittedAt: Date | null;
  updatedAt: Date;
  body: string;
  claims: Claims;
  drafts: Partial<Record<RunnerLanguage, string>>;
  answers: DesignAnswer[];
};

export type Problem = {
  itemId: string;
  versionId: string;
  week: number;
  slug: string;
  kind: HomeworkKindName;
  title: string;
  prompt: string;
  appMap: Diagram | null;
  hintsOn: boolean;
  /** What they draw their answer with. */
  diagrams: DiagramPiecesName;
  due: Date | null;
  /** Null for writing. */
  code: { starters: Record<RunnerLanguage, string>; tests: RunnerTests; language: RunnerLanguage } | null;
  work: ProblemWork | null;
  excuse: Excuse | null;
  /** Set when their answer was flagged to share in class. */
  shared: SharedAnswer | null;
  /** For the weekly entry, the ones from other weeks. */
  entries: Entry[];
};

/** What a page shows of a version. Used by the fellow's page and the instructor's preview, so the two can't differ. */
export const versionSelect = {
  id: true,
  title: true,
  prompt: true,
  appMap: true,
  testParams: true,
  starters: { select: { language: true, functionName: true, code: true } },
  testCases: { orderBy: { position: "asc" }, select: { name: true, note: true, input: true, expected: true } },
} as const satisfies Prisma.HomeworkVersionSelect;

type VersionRow = Prisma.HomeworkVersionGetPayload<{ select: typeof versionSelect }>;

export function toProblemCode(version: VersionRow, language: RunnerLanguage): Problem["code"] {
  const starter = (wanted: RunnerLanguage) => version.starters.find((row) => toRunner(row.language) === wanted);
  const [typescript, python] = [starter("typescript"), starter("python")];
  if (!typescript || !python) return null;
  type Test = RunnerTests["tests"][number];
  return {
    starters: { typescript: typescript.code, python: python.code },
    tests: {
      function: { typescript: typescript.functionName, python: python.functionName },
      params: version.testParams,
      tests: version.testCases.map((test) => ({ name: test.name, note: test.note || undefined, input: test.input as Test["input"], expected: (test.expected as { value: Test["expected"] }).value })),
    },
    language,
  };
}

/** The weekly entries someone turned in, newest first. When somebody else reads them, `mayRead` is asked about each one, by the section its item is for. */
export async function loadEntries(db: Db, cohortId: string, userId: string, mayRead: (sectionId: string | null) => boolean = () => true): Promise<Entry[]> {
  const rows = await db.submission.findMany({
    where: { userId, status: "SUBMITTED", item: { cohortId, kind: "ENTRY" } },
    orderBy: { item: { week: "desc" } },
    select: { id: true, claims: true, item: { select: { week: true, sectionId: true } } },
  });
  return rows.filter(({ item }) => mayRead(item.sectionId)).map(({ id, claims, item }) => ({ submissionId: id, week: item.week, claims: toClaims(claims) }));
}

/** One problem, in the version this fellow started with, or the newest published one. Null when there is nothing they may see. */
export async function loadProblem(db: Db, place: HomeworkPlace, userId: string, week: number, slug: string): Promise<Problem | null> {
  const item = await db.homeworkItem.findFirst({
    where: { ...visibleTo(place), week, slug },
    select: {
      id: true,
      week: true,
      slug: true,
      kind: true,
      hintsOn: true,
      diagrams: true,
      versions: { ...newestPublished, select: { id: true } },
      submissions: { where: { userId }, select: { versionId: true, status: true, submittedAt: true, updatedAt: true, ...workSelect, shareFlag: { select: { note: true } } } },
      excuses: { where: { userId }, select: { status: true, reason: true } },
    },
  });
  if (!item) return null;
  const submission = item.submissions[0] ?? null;
  const [version, classes, lastUsed] = await Promise.all([
    db.homeworkVersion.findUniqueOrThrow({
      where: { id: submission?.versionId ?? item.versions[0]!.id },
      select: versionSelect,
    }),
    classDates(db, place),
    submission?.language ? null : db.submission.findFirst({ where: { userId, language: { not: null } }, orderBy: { updatedAt: "desc" }, select: { language: true } }),
  ]);

  const language = submission?.language ?? lastUsed?.language;
  const review = reviewOf(item.kind, item.week);
  return {
    itemId: item.id,
    versionId: version.id,
    week: item.week,
    slug: item.slug,
    kind: item.kind,
    title: version.title,
    prompt: version.prompt,
    appMap: version.appMap as Diagram | null,
    hintsOn: item.hintsOn,
    diagrams: item.diagrams,
    due: dueAt(classes, item.week),
    code: toProblemCode(version, language ? toRunner(language) : "typescript"),
    excuse: item.excuses[0] ?? null,
    shared: submission?.shareFlag ? { note: submission.shareFlag.note, review: review && { week: review.week, at: classes.find(({ week }) => week === review.week)?.startsAt ?? null } } : null,
    entries: item.kind === "ENTRY" ? (await loadEntries(db, place.cohortId, userId)).filter((entry) => entry.week !== item.week) : [],
    work: submission && {
      status: submission.status,
      submittedAt: submission.submittedAt,
      updatedAt: submission.updatedAt,
      ...pickWork(submission),
    },
  };
}
