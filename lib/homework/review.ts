// What a TA or an instructor reads: a section's grid, and one fellow's work.

import type { Db } from "../auth/store";
import type { RunnerLanguage } from "../runner/protocol";
import { canReadSubmission, canReviewSection, type HomeworkViewer } from "./access";
import type { Diagram } from "./diagram";
import { progressOf, type Progress } from "./fellow";
import { toRunner } from "./languages";
import type { HomeworkKindName } from "./problem-files";
import { dueAt } from "./weeks";

export type ReviewSection = { id: string; name: string; slug: string };

/** The sections someone looks after: a TA's own, or every section of an instructor's cohort. */
export async function reviewSections(db: Db, viewer: HomeworkViewer): Promise<ReviewSection[]> {
  const sections = await db.section.findMany({
    where: {
      OR: [
        { id: { in: viewer.places.filter(({ role }) => role === "TA").map(({ sectionId }) => sectionId) } },
        { cohortId: { in: viewer.places.filter(({ role }) => role === "INSTRUCTOR").map(({ cohortId }) => cohortId) } },
      ],
    },
    select: { id: true, name: true, slug: true, cohortId: true },
    orderBy: { slug: "asc" },
  });
  return sections.filter((section) => canReviewSection(viewer, section)).map(({ id, name, slug }) => ({ id, name, slug }));
}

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
  fellow: string;
  week: number;
  title: string;
  prompt: string;
  kind: HomeworkKindName;
  appMap: Diagram | null;
  progress: Progress;
  submittedAt: Date | null;
  due: Date | null;
  sectionSlug: string;
  body: string;
  /** The language they turn in first. */
  code: { language: RunnerLanguage; code: string }[];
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
      body: true,
      language: true,
      codeDrafts: { select: { language: true, code: true } },
      hints: { orderBy: { tier: "asc" }, select: { tier: true, text: true } },
      version: { select: { title: true, prompt: true, appMap: true } },
      item: { select: { week: true, kind: true, cohortId: true } },
      user: { select: { name: true, sectionMemberships: { where: { role: "FELLOW" }, select: { section: { select: { id: true, slug: true, cohortId: true, classSessions: { select: { week: true, startsAt: true } } } } } } } },
    },
  });
  if (!submission) return null;
  const { item, user, version } = submission;
  const sections = user.sectionMemberships.map(({ section }) => section).filter(({ cohortId }) => cohortId === item.cohortId);
  if (!canReadSubmission(viewer, { userId: submission.userId, authorSections: sections })) return null;

  const due = sections[0] ? dueAt(sections[0].classSessions, item.week) : null;
  return {
    fellow: user.name.trim() || "No name",
    week: item.week,
    title: version.title,
    prompt: version.prompt,
    kind: item.kind,
    appMap: version.appMap as Diagram | null,
    progress: progressOf(submission, due),
    submittedAt: submission.submittedAt,
    due,
    sectionSlug: sections[0]?.slug ?? "",
    body: submission.body,
    code: submission.codeDrafts
      .map((draft) => ({ language: toRunner(draft.language), code: draft.code, first: draft.language === submission.language }))
      .sort((a, b) => Number(b.first) - Number(a.first))
      .map(({ language, code }) => ({ language, code })),
    hints: submission.hints,
  };
}
