// What a TA or an instructor reads: a section's grid, and one fellow's work.

import { loadManager, managesTeams } from "../admin/managers";
import type { Db } from "../auth/store";
import { standingOf, type EntryFeedback, type FeedbackStanding, type Rounds } from "../badges/evidence";
import { noneAccepted, noOneTwice } from "../badges/check-in";
import { sprintsOver } from "../badges/ready";
import { checkPulls, type PullChecks } from "../github/pull-checks";
import { FEEDBACK, FEEDBACK_AND_ROUNDS, feedbackOn, roundsOn } from "../badges/feedback";
import { badgesFrom, type Level } from "../badges/badges";
import { usesLadder } from "../badges/ladder";
import { notDroppedFrom, stillHere } from "../cohorts/dropped";
import type { RunnerLanguage } from "../runner/protocol";
import type { PitchWords } from "../pitches/rules";
import { isRunning } from "../semesters";
import { canAnswerFor, canPublish, canReadSection, canReadSubmission, type HomeworkViewer, type ReviewSection } from "./access";
import type { DesignAnswer } from "./design-answers";
import type { Diagram } from "./diagram";
import type { ExcuseToRead } from "./excuse-state";
import { toClaims, type Claims, type Entry } from "./entry";
import { IN_ORDER, loadEntries, progressOf, type Progress } from "./fellow";
import { isSettled } from "./progress";
import { itemsOf, loadOut } from "./out";
import type { HomeworkKindName } from "./problem-files";
import { whatCounts } from "./required";
import { canBeShared, hasItem } from "./share-state";
import { loadKey, loadScores } from "./question-keys";
import { toQuestions, type KeyPart, type Question, type Replies, type Score } from "./questions";
import { currentWeek, datesIn, dueOf, type ClassDate } from "./weeks";
import { onTeams, whatCountsFor } from "./on-teams";
import { toWork, workSelect } from "./work";

export type GridColumn = { itemId: string; slug: string; week: number; quiz: boolean; title: string; /** An Interview Prep Task: required on a team without a project, and optional for everyone else. */ interviewPrep: boolean; /** The heading in the backup sheet. */ sheetHeading: string; due: Date | null; /** Project votes aren't due with the rest of their week. */ ownDate?: boolean };
export type GridCell = { /** "waiting" until their Part 1 is in, which is never late. Null when it isn't for them. */ progress: Progress | "waiting" | null; /** They don't have to do it, so it isn't in any count (required.ts). */ optional: boolean; submissionId: string | null; submittedAt: Date | null; /** For a set of questions that's turned in. */ score: Score | null; /** A weekly entry that is turned in, with “No one this week” for who helped. Not a mistake, but a reason to check in. */ noOneHelped: boolean; /** Picked to share in class. */ flagged: boolean; /** How far the feedback is on a weekly entry that is turned in. Null for whoever may not give it. */ feedback: FeedbackStanding | null };
export type GridRow = { memberId: string; /** Null until they signed in. It stays on the server. */ userId?: string | null; name: string; signedIn: boolean; /** Not a fellow here anymore. The row has what they did for this section only. */ left: boolean; cells: GridCell[]; /** Turned in or excused, of what they have to do. */ settled: number; /** How many they have by now. */ open: number; pastDue: number; /** They wrote twice running that no one helped. Only for whoever answers for this section. */ noOneTwice: boolean; /** The weeks of the last sprint that's over, when nothing from it was accepted. For the same people. */ noneAccepted: number[] | null };
export type SectionGrid = { section: ReviewSection; weeks: number[]; /** The week that's shown, or null for all of them. */ week: number | null; columns: GridColumn[]; rows: GridRow[]; /** Oldest first. Without the ones for work that's in by now, and none for whoever can't answer them. */ excuses: ExcuseToRead[] };

/** This week, or the last one before it that has homework out. Before that, the first one that has. */
function thisWeek(weeks: number[], classes: ClassDate[], now: Date): number | null {
  const current = currentWeek(classes, now);
  return (current === null ? undefined : weeks.filter((week) => week <= current).at(-1)) ?? weeks[0] ?? null;
}

/**
 * One row per fellow and one column per published item, in the order fellows
 * see them. `cells` lines up with `columns`. With `wanted`, only that week's items,
 * and every request that waits for an answer, from any week. Null is every week.
 * `viewer` is whoever looks, and without one there's no feedback in it.
 */
export async function loadSectionGrid(db: Db, section: ReviewSection, wanted: number | "this" | null, now: Date, viewer: HomeworkViewer | null = null): Promise<SectionGrid> {
  const place = { semesterId: section.semesterId, track: section.track, sectionId: section.id };
  const out = await loadOut(db, place, now);
  const [items, classes, members] = await Promise.all([
    db.homeworkItem.findMany({
      where: { ...itemsOf(place), id: { in: [...out.keys()] } },
      orderBy: [...IN_ORDER],
      select: { id: true, slug: true, sectionId: true, week: true, quiz: true, kind: true, ...datesIn(section.id), sheetHeading: true, interviewPrep: true, tour: true, opensAfterId: true },
    }),
    db.classSession.findMany({ where: { sectionId: section.id }, select: { week: true, startsAt: true } }),
    db.sectionMember.findMany({ where: { sectionId: section.id, role: "FELLOW", ...stillHere(section.cohortId) }, select: { id: true, githubLogin: true, userId: true, user: { select: { name: true } } } }),
  ]);
  const weeks = [...new Set(items.map((item) => item.week))];
  const week = wanted === "this" ? thisWeek(weeks, classes, now) : wanted;
  const shown = items.filter((item) => week === null || item.week === week);
  const columns = shown.map((item) => ({ itemId: item.id, slug: item.slug, week: item.week, quiz: item.quiz, interviewPrep: item.interviewPrep, title: out.get(item.id)!.newest.title, sheetHeading: item.sheetHeading, ownDate: item.kind === "PITCH", due: dueOf(item, classes) }));

  // Homework for this section only stays here when its fellow moves. Their new section doesn't have it.
  const ownItems = new Set(items.filter(({ sectionId }) => sectionId !== null).map(({ id }) => id));
  const hasLeft = { itemId: { in: [...ownItems] }, user: { status: { not: "CLOSED" as const }, sectionMemberships: { none: { sectionId: section.id } } } };
  const who = { userId: true, user: { select: { name: true, githubLogin: true } } } as const;
  const [leftWork, leftAsking] = await Promise.all([
    db.submission.findMany({ where: { ...hasLeft, status: "SUBMITTED" }, select: who }),
    db.excuseRequest.findMany({ where: hasLeft, select: who }),
  ]);
  const left = [...new Map([...leftWork, ...leftAsking].map((row) => [row.userId, row])).values()].map(({ userId, user }) => ({ id: userId, userId, githubLogin: user.githubLogin ?? "No name", user, left: true }));
  const everyone = [...members.map((member) => ({ ...member, left: false })), ...left];

  const userIds = everyone.flatMap(({ userId }) => (userId ? [userId] : []));
  const inGrid = { itemId: { in: columns.map(({ itemId }) => itemId) }, userId: { in: userIds } };
  const firstParts = shown.flatMap(({ opensAfterId }) => (opensAfterId ? [opensAfterId] : []));
  const [submissions, excuses, firsts, teams] = await Promise.all([
    db.submission.findMany({ where: inGrid, select: { id: true, itemId: true, userId: true, status: true, submittedAt: true, claims: true, shareFlag: { select: { id: true } }, feedback: { select: FEEDBACK }, user: { select: { status: true } } } }),
    // Everyone who can open the grid sees that someone asked. Why is for the section's own TA and the instructors.
    db.excuseRequest.findMany({ where: { userId: { in: userIds }, OR: [{ itemId: inGrid.itemId }, { itemId: { in: items.map(({ id }) => id) }, status: "ASKED" }] }, orderBy: { askedAt: "asc" }, select: { id: true, itemId: true, userId: true, status: true, reason: true, askedAt: true } }),
    // Part 1 is often in another week than the one that's shown.
    db.submission.findMany({ where: { itemId: { in: firstParts }, userId: { in: userIds }, status: "SUBMITTED" }, select: { itemId: true, userId: true } }),
    onTeams(db, place, userIds),
  ]);
  // Twice in a row is about all of their entries, also when only one week is shown.
  const lastSprint = section.mayAnswer ? (sprintsOver(section.track, classes, now).at(-1)?.weeks ?? null) : null;
  // A sprint they were excused from the whole time asks for nothing. Neither does one before their section had an entry out.
  const asked = items.filter(({ kind, week }) => kind === "ENTRY" && lastSprint?.includes(week));
  // What they wrote in another section this semester counts too, as it does for their level.
  const [written, excused] = await Promise.all([
    section.mayAnswer ? db.submission.findMany({ where: { userId: { in: userIds }, status: "SUBMITTED", item: { semesterId: section.semesterId, track: section.track, kind: "ENTRY" } }, select: { userId: true, claims: true, item: { select: { week: true } }, feedback: { select: FEEDBACK } } }) : [],
    asked.length > 0 ? db.excuseRequest.findMany({ where: { userId: { in: userIds }, itemId: { in: asked.map(({ id }) => id) }, status: "APPROVED" }, select: { userId: true, itemId: true } }) : [],
  ]);
  const cellOf = ({ userId, itemId }: { userId: string | null; itemId: string }) => `${userId} ${itemId}`;
  const scores = await loadScores(db, submissions.map(({ id }) => id));
  const byCell = new Map(submissions.map((submission) => [cellOf(submission), submission]));
  const firstsIn = new Set(firsts.map(cellOf));
  const excuseByCell = new Map(excuses.map((excuse) => [cellOf(excuse), excuse]));
  const nameOf = ({ user, githubLogin }: (typeof everyone)[number]) => user?.name.trim() || githubLogin;

  const rows = everyone.map((member) => {
    const { id, userId } = member;
    const cells = columns.map((column, index): GridCell => {
      const { itemId } = column;
      const { tour } = shown[index]!;
      const { optional, due } = whatCounts({ ...column, tour, classes }, userId ? teams.get(userId) : undefined);
      const submission = byCell.get(cellOf({ userId, itemId }));
      const excuse = excuseByCell.get(cellOf({ userId, itemId }));
      // What they never turned in or asked about here isn't theirs to do anymore. A no doesn't make it theirs again.
      if (tour === "TEAM" && optional && !submission) return { progress: null, optional, submissionId: null, submittedAt: null, score: null, noOneHelped: false, flagged: false, feedback: null };
      if (member.left && !(ownItems.has(itemId) && (submission?.status === "SUBMITTED" || (excuse && excuse.status !== "DECLINED")))) return { progress: null, optional, submissionId: null, submittedAt: null, score: null, noOneHelped: false, flagged: false, feedback: null };
      const { sectionId, opensAfterId: first, kind } = shown[index]!;
      // The same rule as on the entry's own page.
      const mayGive = kind === "ENTRY" && submission?.status === "SUBMITTED" && viewer !== null && canAnswerFor(viewer, { userId: submission.userId, authorClosed: submission.user.status === "CLOSED", semesterId: section.semesterId, track: section.track, sectionId, authorSections: member.left ? [] : [section] });
      const closed = submission?.status === "SUBMITTED" ? undefined : first && !firstsIn.has(cellOf({ userId, itemId: first })) ? "waiting" : undefined;
      return { progress: closed === undefined ? progressOf({ submission, excuse, due, now }) : closed, optional, submissionId: submission?.id ?? null, submittedAt: submission?.submittedAt ?? null, score: (submission && scores.get(submission.id)) ?? null, noOneHelped: submission?.status === "SUBMITTED" && toClaims(submission.claims).kudos.noOne, flagged: Boolean(submission?.shareFlag), feedback: mayGive ? standingOf(feedbackOn(toClaims(submission.claims), submission.feedback)) : null };
    });
    const counted = cells.flatMap(({ progress, optional }) => (optional || progress === null || progress === "waiting" ? [] : [progress]));
    const theirs = member.left ? [] : written.filter((one) => one.userId === userId).map(({ item, claims, feedback }) => ({ week: item.week, claims: toClaims(claims), feedback: feedbackOn(toClaims(claims), feedback) }));
    const had = asked.some(({ id: itemId }) => !excused.some((one) => one.userId === userId && one.itemId === itemId));
    const none = !member.left && userId !== null && lastSprint !== null && had && noneAccepted(lastSprint, theirs);
    return { memberId: id, userId, noOneTwice: noOneTwice(theirs.map(({ week, claims }) => ({ week, noOne: claims.kudos.noOne }))), noneAccepted: none ? lastSprint : null, name: nameOf(member), signedIn: userId !== null, left: member.left, cells, open: counted.length, settled: counted.filter(isSettled).length, pastDue: counted.filter((progress) => progress === "past-due").length };
  });
  // A request that got a no stays with the answered ones, where the TA can change it, and is all there is of them.
  const withWork = rows.filter(({ left, cells }) => !left || cells.some(({ progress }) => progress !== null));
  const toRead = (section.mayAnswer ? excuses : [])
    // Without a reason nobody asked: staff excused someone who joined late (late-joiner.ts).
    .filter((excuse) => excuse.reason !== "" && byCell.get(cellOf(excuse))?.status !== "SUBMITTED" && (ownItems.has(excuse.itemId) || members.some(({ userId }) => userId === excuse.userId)))
    .map(({ id, itemId, userId, status, reason, askedAt }) => {
      const { week } = items.find((item) => item.id === itemId)!;
      return { id, status, reason, askedAt: askedAt.toISOString(), week, title: out.get(itemId)!.newest.title, fellow: nameOf(everyone.find((member) => member.userId === userId)!) };
    });
  withWork.sort((a, b) => a.name.localeCompare(b.name, "en"));
  return { section, weeks, week, columns, rows: withWork, excuses: toRead };
}

export type ReviewedWork = {
  /** Whether the reader wrote it. */
  own: boolean;
  /** The version it was written for. */
  versionId: string;
  /** The account that wrote it, when staff closed it. The page then goes back to what's kept of it. */
  closedId: string | null;
  fellow: string;
  week: number;
  title: string;
  prompt: string;
  kind: HomeworkKindName;
  appMap: Diagram | null;
  progress: Progress;
  submittedAt: Date | null;
  /** Null when it's optional for them. */
  due: Date | null;
  /** An Interview Prep Task they didn't have to do. */
  optional: boolean;
  /** The grid it can be found in. Null when its author isn't in a section anymore. */
  sectionSlug: string | null;
  /** Whether it's from the cohort the other pages show this reader. */
  current: boolean;
  /** What they pitched, for a PITCH item. What they voted for never comes along: that's for whoever makes the teams (lib/pitches/picks.ts). */
  pitch: PitchWords | null;
  /** Where an instructor reads the section's votes. */
  picksHref: string | null;
  /** Whether this one is answered with drawings. */
  drawn: boolean;
  body: string;
  claims: Claims;
  /** For the weekly entry, the ones from other weeks, so a review can start from any of them. */
  entries: Entry[];
  answers: DesignAnswer[];
  quiz: boolean;
  /** For a set of questions. */
  questions: { questions: Question[]; replies: Replies; /** Null for whoever may not see the right answers. */ key: KeyPart[] | null } | null;
  /** The language they turn in first. */
  code: { language: RunnerLanguage; code: string }[];
  /** For whoever may flag it, on an answer that can be shared in class. The note is null when it isn't flagged. */
  share: { note: string | null; /** They don't have this homework anymore, so they don't see the flag. */ left: boolean } | null;
  /** For whoever may answer about it, on a weekly entry that's turned in. */
  feedback: EntryFeedback | null;
  /** Every answer to each part, with what it said then. For the same people. */
  rounds: Rounds | null;
  /** What we know about the pull requests they linked, for the same people. */
  checks: PullChecks;
  /** Whether its track has the ladder. */
  ladder: boolean;
  /** Theirs, for whoever may give feedback in the semester that's running, because an accept is for the next one. Null leaves only reading. */
  level: Level | null;
  /** The same homework of the fellows before and after this one in the section, by name. Null at an end, and for the fellow themselves. */
  previous: Neighbor | null;
  next: Neighbor | null;
  /** Only for the fellow who got them, because asking for a hint costs nobody anything. And for staff once the account is closed. */
  hints: { tier: number; text: string }[];
};

const sectionSelect = { id: true, cohortId: true, slug: true, semesterId: true, track: true, classSessions: { select: { week: true, startsAt: true } } } as const;

type Neighbor = { submissionId: string; name: string };
type ItemHere = { id: string; sectionId: string | null; opensAfterId: string | null };

/** The fellows before and after this one, going through the cells of the grid that open. The reader has to be able to read the section. */
async function loadNeighbors(db: Db, viewer: HomeworkViewer, section: { id: string; cohortId: string }, item: ItemHere, submissionId: string): Promise<{ previous: Neighbor | null; next: Neighbor | null }> {
  // Part 2 opens with their own Part 1.
  const partOne = item.opensAfterId === null ? {} : { submissions: { some: { itemId: item.opensAfterId, status: "SUBMITTED" as const } } };
  const here = { sectionMemberships: { some: { sectionId: section.id, role: "FELLOW" as const } } };
  const rows = await db.submission.findMany({
    where: {
      itemId: item.id,
      userId: { not: viewer.userId },
      user: { status: { not: "CLOSED" }, ...notDroppedFrom(section.cohortId) },
      OR: [
        { status: "SUBMITTED", user: here },
        { user: { AND: [here, partOne] } },
        // Homework for this section only stays here when its fellow moves.
        ...(item.sectionId === section.id ? [{ status: "SUBMITTED" as const, user: { sectionMemberships: { none: { sectionId: section.id } } } }] : []),
      ],
    },
    select: { id: true, user: { select: { name: true, githubLogin: true } } },
  });
  const inOrder = rows.map(({ id, user }) => ({ submissionId: id, name: user.name.trim() || user.githubLogin || "No name" })).sort((a, b) => a.name.localeCompare(b.name, "en") || a.submissionId.localeCompare(b.submissionId, "en"));
  const at = inOrder.findIndex((row) => row.submissionId === submissionId);
  return at === -1 ? { previous: null, next: null } : { previous: inOrder[at - 1] ?? null, next: inOrder[at + 1] ?? null };
}

/** One fellow's work, or null when it isn't there or isn't this person's to read. */
export async function loadReviewedWork(db: Db, viewer: HomeworkViewer, submissionId: string, now: Date): Promise<ReviewedWork | null> {
  const submission = await db.submission.findUnique({
    where: { id: submissionId },
    select: {
      userId: true,
      versionId: true,
      itemId: true,
      status: true,
      submittedAt: true,
      ...workSelect,
      hints: { orderBy: { tier: "asc" }, select: { tier: true, text: true } },
      shareFlag: { select: { note: true } },
      feedback: { select: FEEDBACK_AND_ROUNDS },
      version: { select: { title: true, prompt: true, appMap: true, questions: true } },
      item: { select: { id: true, opensAfterId: true, week: true, quiz: true, interviewPrep: true, tour: true, closings: { select: { sectionId: true, closedAt: true } }, projectDates: { select: { sectionId: true, votesDueAt: true } }, kind: true, diagrams: true, semesterId: true, track: true, sectionId: true, section: { select: sectionSelect }, excuses: { select: { userId: true, status: true } } } },
      user: { select: { name: true, status: true, sectionMemberships: { where: { role: "FELLOW" }, select: { section: { select: sectionSelect } } } } },
    },
  });
  if (!submission) return null;
  const { item, user, version } = submission;
  const sections = user.sectionMemberships.map(({ section }) => section).filter(({ semesterId }) => semesterId === item.semesterId);
  const closed = user.status === "CLOSED";
  const about = (sectionId: string | null) => ({ userId: submission.userId, authorClosed: closed, semesterId: item.semesterId, track: item.track, sectionId, authorSections: sections });
  const mayRead = (sectionId: string | null) => canReadSubmission(viewer, about(sectionId));
  if (!mayRead(item.sectionId)) return null;

  const work = toWork(submission, submission.item.diagrams);
  const section = item.section ?? sections.find((candidate) => canReadSection(viewer, candidate)) ?? sections[0];
  const { optional, due } = await whatCountsFor(db, item, submission.userId, { ...item, due: section ? dueOf({ ...item, closings: item.closings.filter(({ sectionId }) => sectionId === section.id), projectDates: item.projectDates.filter(({ sectionId }) => sectionId === section.id) }, section.classSessions) : null, classes: section?.classSessions ?? [] });
  const own = viewer.userId === submission.userId;
  const mayAnswer = canAnswerFor(viewer, about(item.sectionId));
  // The same check as on that page (loadPicks), for whoever teaches there now.
  const manager = item.kind === "PITCH" && !own && section ? await loadManager(db, viewer.userId, now) : null;
  const answers = mayAnswer && submission.status === "SUBMITTED" && item.kind === "ENTRY";
  // Someone who was a TA last semester still reads those entries. Their level is of today, and no answer from back then counts for it.
  const givesNow = answers && (await isRunning(db, item.semesterId, now));
  const neighbors = !own && !closed && section && canReadSection(viewer, section) ? await loadNeighbors(db, viewer, section, item, submissionId) : { previous: null, next: null };
  return {
    own,
    ...neighbors,
    versionId: submission.versionId,
    closedId: closed ? submission.userId : null,
    fellow: user.name.trim() || "No name",
    week: item.week,
    title: version.title,
    prompt: version.prompt,
    kind: item.kind,
    appMap: version.appMap as Diagram | null,
    progress: progressOf({ submission, excuse: item.excuses.find(({ userId }) => userId === submission.userId), due, now }),
    submittedAt: submission.submittedAt,
    due,
    optional,
    sectionSlug: section?.slug ?? null,
    current: item.semesterId === viewer.places[0]?.semesterId,
    pitch: item.kind === "PITCH" ? await db.projectPitch.findFirst({ where: { itemId: submission.itemId, userId: submission.userId, live: true }, select: { title: true, problem: true, audience: true, canDo: true, solo: true, lookingFor: true } }) : null,
    picksHref: section && manager && managesTeams(manager, section) && canPublish(viewer, item) ? `/teaching/projects/picks/${section.id}` : null,
    drawn: item.diagrams !== "NONE",
    body: work.body,
    claims: work.claims,
    entries: item.kind === "ENTRY" ? (await loadEntries(db, item.semesterId, submission.userId, mayRead)).filter(({ week }) => week !== item.week) : [],
    answers: work.answers,
    quiz: item.quiz,
    questions: item.kind === "QUESTIONS" ? { questions: toQuestions(version.questions), replies: work.replies, key: own ? null : await loadKey(db, viewer, submission.versionId) } : null,
    code: (["typescript", "python"] as const)
      .flatMap((language) => (work.drafts[language] === undefined ? [] : [{ language, code: work.drafts[language] }]))
      .sort((a, b) => Number(b.language === work.language) - Number(a.language === work.language)),
    feedback: answers ? feedbackOn(work.claims, submission.feedback) : null,
    rounds: answers ? roundsOn(work.claims, submission.feedback) : null,
    checks: answers ? (await checkPulls(db, submission.userId, [work.claims]))[0]! : {},
    ladder: usesLadder(item.track),
    level: givesNow ? badgesFrom(await db.badge.findMany({ where: { userId: submission.userId, kind: "LEVEL" }, select: { kind: true, level: true } })).level : null,
    share: !mayAnswer || submission.status !== "SUBMITTED" || !canBeShared(item.kind) ? null : { note: submission.shareFlag?.note ?? null, left: !hasItem(item.sectionId, sections) },
    hints: own || closed ? submission.hints : [],
  };
}
