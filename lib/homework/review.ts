// What a TA or an instructor reads: a section's grid, and one fellow's work.

import type { Db } from "../auth/store";
import type { RunnerLanguage } from "../runner/protocol";
import { canReadSubmission, canReviewSection, type HomeworkViewer, type ReviewSection } from "./access";
import type { DesignAnswer } from "./design-answers";
import type { Diagram } from "./diagram";
import { progressOf, type Progress } from "./fellow";
import type { HomeworkKindName } from "./problem-files";
import { dueAt } from "./weeks";
import { toWork, workSelect } from "./work";

export type GridColumn = { itemId: string; week: number; title: string; /** The heading in the backup sheet. */ sheetHeading: string; due: Date | null };
export type GridCell = { progress: Progress; submissionId: string | null; submittedAt: Date | null };
export type GridRow = { memberId: string; name: string; signedIn: boolean; cells: GridCell[]; turnedIn: number };
export type SectionGrid = { section: ReviewSection; weeks: number[]; columns: GridColumn[]; rows: GridRow[] };

/**
 * One row per fellow and one column per published item, in the order fellows
 * see them. `cells` lines up with `columns`. With `week`, only that week's items.
 */
export async function loadSectionGrid(db: Db, section: ReviewSection, week: number | null): Promise<SectionGrid> {
  const [items, classes, members] = await Promise.all([
    db.homeworkItem.findMany({
      where: { cohort: { sections: { some: { id: section.id } } }, OR: [{ sectionId: null }, { sectionId: section.id }], versions: { some: { publishedAt: { not: null } } } },
      orderBy: [{ week: "asc" }, { position: "asc" }],
      select: { id: true, week: true, sheetHeading: true, versions: { where: { publishedAt: { not: null } }, orderBy: { number: "desc" }, take: 1, select: { title: true } } },
    }),
    db.classSession.findMany({ where: { sectionId: section.id }, select: { week: true, startsAt: true } }),
    db.sectionMember.findMany({ where: { sectionId: section.id, role: "FELLOW" }, select: { id: true, githubLogin: true, userId: true, user: { select: { name: true } } } }),
  ]);
  const columns = items
    .filter((item) => week === null || item.week === week)
    .map((item) => ({ itemId: item.id, week: item.week, title: item.versions[0]!.title, sheetHeading: item.sheetHeading, due: dueAt(classes, item.week) }));

  const userIds = members.flatMap(({ userId }) => (userId ? [userId] : []));
  const submissions = await db.submission.findMany({
    where: { itemId: { in: columns.map(({ itemId }) => itemId) }, userId: { in: userIds } },
    select: { id: true, itemId: true, userId: true, status: true, submittedAt: true },
  });
  const byCell = new Map(submissions.map((submission) => [`${submission.userId} ${submission.itemId}`, submission]));

  const rows = members.map(({ id, githubLogin, userId, user }) => {
    const cells = columns.map(({ itemId, due }): GridCell => {
      const submission = byCell.get(`${userId} ${itemId}`);
      return { progress: progressOf(submission, due), submissionId: submission?.id ?? null, submittedAt: submission?.submittedAt ?? null };
    });
    return { memberId: id, name: user?.name.trim() || githubLogin, signedIn: userId !== null, cells, turnedIn: cells.filter(({ progress }) => progress.startsWith("turned-in")).length };
  });
  rows.sort((a, b) => a.name.localeCompare(b.name, "en"));
  return { section, weeks: [...new Set(items.map((item) => item.week))], columns, rows };
}

export type ReviewedWork = {
  /** Whether the reader wrote it. */
  own: boolean;
  fellow: string;
  week: number;
  title: string;
  prompt: string;
  kind: HomeworkKindName;
  appMap: Diagram | null;
  progress: Progress;
  submittedAt: Date | null;
  due: Date | null;
  /** The grid it can be found in. Null when its author isn't in a section anymore. */
  sectionSlug: string | null;
  /** Whether it's from the cohort the other pages show this reader. */
  current: boolean;
  /** Whether this one is answered with drawings. */
  drawn: boolean;
  body: string;
  answers: DesignAnswer[];
  /** The language they turn in first. */
  code: { language: RunnerLanguage; code: string }[];
  /** Only for the fellow who got them. Asking for a hint costs nobody anything. */
  hints: { tier: number; text: string }[];
};

/** One fellow's work, or null when it isn't there or isn't this person's to read. */
export async function loadReviewedWork(db: Db, viewer: HomeworkViewer, submissionId: string): Promise<ReviewedWork | null> {
  const submission = await db.submission.findUnique({
    where: { id: submissionId },
    select: {
      userId: true,
      status: true,
      submittedAt: true,
      ...workSelect,
      hints: { orderBy: { tier: "asc" }, select: { tier: true, text: true } },
      version: { select: { title: true, prompt: true, appMap: true } },
      item: { select: { week: true, kind: true, diagrams: true, cohortId: true, sectionId: true } },
      user: { select: { name: true, sectionMemberships: { where: { role: "FELLOW" }, select: { section: { select: { id: true, slug: true, cohortId: true, classSessions: { select: { week: true, startsAt: true } } } } } } } },
    },
  });
  if (!submission) return null;
  const { item, user, version } = submission;
  const sections = user.sectionMemberships.map(({ section }) => section).filter(({ cohortId }) => cohortId === item.cohortId);
  if (!canReadSubmission(viewer, { userId: submission.userId, cohortId: item.cohortId, sectionId: item.sectionId, authorSections: sections })) return null;

  const work = toWork(submission);
  const section = sections.find((candidate) => canReviewSection(viewer, candidate)) ?? sections[0];
  const due = section ? dueAt(section.classSessions, item.week) : null;
  const own = viewer.userId === submission.userId;
  return {
    own,
    fellow: user.name.trim() || "No name",
    week: item.week,
    title: version.title,
    prompt: version.prompt,
    kind: item.kind,
    appMap: version.appMap as Diagram | null,
    progress: progressOf(submission, due),
    submittedAt: submission.submittedAt,
    due,
    sectionSlug: section?.slug ?? null,
    current: item.cohortId === viewer.places[0]?.cohortId,
    drawn: item.diagrams !== "NONE",
    body: work.body,
    answers: work.answers,
    code: (["typescript", "python"] as const)
      .flatMap((language) => (work.drafts[language] === undefined ? [] : [{ language, code: work.drafts[language] }]))
      .sort((a, b) => Number(b.language === work.language) - Number(a.language === work.language)),
    hints: own ? submission.hints : [],
  };
}
