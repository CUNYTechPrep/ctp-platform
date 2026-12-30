// Who may see homework, and whose work. Every homework page and route asks here.
//
// - A fellow sees their own work.
// - A TA sees the work of every section of their track in the semester, because they step in for each other.
//   They answer and flag only in their own.
// - An instructor sees every section of their track in the semester, answers in all of them, and publishes.
// - Both take the account role in that track, and a place in one of its sections (lib/teaching.ts).
//
// Being a fellow developer, or platform STAFF, gives no access by itself. There are two exceptions:
// - Once staff removed an account (status CLOSED), its work is for platform STAFF and nobody else.
// - Whoever may change a fellow's badges reads the weekly entries they turned in (lib/badges/advocacy.ts).
// Alumni, mentors and partners have no homework, their own from before included, unless
// they look after a section of a semester that's still going.
// Whoever was dropped from a cohort (lib/cohorts/dropped.ts) can only read what they turned in there.
// Anyone else gets a 404, so the page never says that the work exists.

import { forGitHubAccount, gitHubIdsOf, type Db } from "../auth/store";
import type { Prisma } from "../../generated/prisma/client";
import type { SectionRole } from "../../generated/prisma/enums";
import { isDroppedOut } from "../cohorts/dropped";
import { isGoingOn } from "../going-on";
import { rolesOf, type Role } from "../roles";
import { isPast, runningTerm } from "../semesters";
import { can, STAFF_ACCESS, storedAccess, type TrackName } from "../permissions";
import { NO_TEACHING, placesThatCount, storedTeaching, TEACHING, type Teaching } from "../teaching";

/** The section somebody sees homework as. */
export type HomeworkPlace = { sectionId: string; sectionName: string; sectionSlug: string; cohortId: string; semesterId: string; track: TrackName };
/** `places` starts with the newest cohort, and in it with the semester that's running, then the one before and the one that comes. */
export type HomeworkViewer = { userId: string; places: (HomeworkPlace & { role: SectionRole; /** They were dropped from this cohort. It opens only what they turned in. */ dropped?: boolean; /** The semester is over. */ past?: boolean })[]; /** Dropped, and not a fellow anywhere else. */ droppedOut?: boolean; /** Neither a fellow nor staff. Their own old work isn't theirs to open either. */ onlyReviews?: boolean; /** May read what's kept of closed accounts (`people.closed`). It opens nothing else. */ isStaff?: boolean };

const ONLY_REVIEW: readonly Role[] = ["ALUMNI", "MENTOR", "EPL_PARTNER", "INSTRUCTOR", "TA"];

/**
 * Finds the sections a signed-in person is in. Someone added by GitHub account
 * before their first sign-in is connected to their account here.
 */
export async function loadHomeworkViewer(db: Db, user: { id: string; githubLogin: string | null }, now = new Date()): Promise<HomeworkViewer> {
  if (user.githubLogin) {
    const theirs = forGitHubAccount({ githubLogin: user.githubLogin.toLowerCase(), githubIds: await gitHubIdsOf(db, user.id) });
    await db.sectionMember.updateMany({ where: { OR: theirs, userId: null }, data: { userId: user.id } });
  }
  const [account, rows, dropped] = await Promise.all([
    // Looked up here, so no page can forget it.
    db.user.findUnique({ where: { id: user.id }, select: { role: true, extraRoles: true, staffAccess: STAFF_ACCESS, teachingTracks: TEACHING } }),
    db.sectionMember.findMany({ where: { userId: user.id }, ...MEMBER_ROWS }),
    isDroppedOut(db, user.id, now),
  ]);
  const viewer = { ...viewerFrom(user.id, account && rolesOf(account), rows, now, account ? storedTeaching(rolesOf(account), account.teachingTracks) : NO_TEACHING), ...(dropped ? { droppedOut: true } : {}) };
  return account && can({ roles: rolesOf(account), ...storedAccess(account.staffAccess) }, "people.closed") ? { ...viewer, isStaff: true } : viewer;
}

/** What loadHomeworkViewer reads of someone's sections. For a list of people, so it needn't ask for each one. */
export const MEMBER_ROWS = {
  select: { role: true, section: { select: { id: true, name: true, slug: true, cohortId: true, semesterId: true, track: true, semester: { select: { term: true } }, cohort: { select: { endsOn: true, semesters: { select: { term: true, startsOn: true } }, memberships: { where: { droppedAt: { not: null } }, select: { userId: true } } } } } } },
  orderBy: [{ section: { cohort: { startsOn: { sort: "desc", nulls: "last" } } } }, { section: { cohort: { createdAt: "desc" } } }, { section: { cohortId: "asc" } }, { section: { slug: "asc" } }],
} satisfies Prisma.SectionMemberFindManyArgs;

/** The same as loadHomeworkViewer, from rows that are already there. `roles` is null without an account. Without `teaching` only the places as a fellow count. */
export function viewerFrom(userId: string, roles: readonly Role[] | null, rows: Prisma.SectionMemberGetPayload<{ select: typeof MEMBER_ROWS.select }>[], now: Date, teaching: Teaching = NO_TEACHING): HomeworkViewer {
  const onlyReviews = roles !== null && roles.every((role) => ONLY_REVIEW.includes(role));
  const counting = placesThatCount(rows, teaching, ({ role, section }) => ({ role, semesterId: section.semesterId, track: section.track }));
  const theirs = onlyReviews ? counting.filter(({ role, section }) => role !== "FELLOW" && isGoingOn(section.cohort, now) && !isPast(section.semester.term, section.cohort.semesters, now)) : counting;
  const cohorts = [...new Set(theirs.map(({ section }) => section.cohortId))];
  const order = ({ section: { cohortId, semester, cohort } }: (typeof theirs)[number]) => {
    const running = runningTerm(cohort.semesters, now) ?? "SPRING";
    return cohorts.indexOf(cohortId) * 3 + (semester.term === running ? 0 : isPast(semester.term, cohort.semesters, now) ? 1 : 2);
  };
  return {
    userId,
    onlyReviews,
    places: [...theirs].sort((a, b) => order(a) - order(b)).map(({ role, section }) => ({ role, sectionId: section.id, sectionName: section.name, sectionSlug: section.slug, cohortId: section.cohortId, semesterId: section.semesterId, track: section.track, ...(role === "FELLOW" && section.cohort.memberships.some((dropped) => dropped.userId === userId) ? { dropped: true } : {}), ...(!isGoingOn(section.cohort, now) || isPast(section.semester.term, section.cohort.semesters, now) ? { past: true } : {}) })),
  };
}

/** Their places in the semester that the pages show, the first one of `places`. So last year's fellow can be this year's TA. */
export const newestPlaces = ({ places }: Pick<HomeworkViewer, "places">) => places.filter(({ semesterId }) => semesterId === places[0]!.semesterId);

/** Where they do homework. Everything a fellow can do starts with this, so there's none for whoever was dropped. */
export const fellowPlace = (viewer: HomeworkViewer): HomeworkPlace | null => newestPlaces(viewer).find(({ role, dropped }) => role === "FELLOW" && !dropped) ?? null;
/** The same, also when they were dropped there. Only to read what they turned in. */
export const placeToRead = (viewer: HomeworkViewer) => newestPlaces(viewer).find(({ role }) => role === "FELLOW") ?? null;

/** By one of their account roles alone. The other roles have to look after a section. */
const IN_PROGRAM: readonly Role[] = ["FELLOW", "STAFF"];

/** Whether someone is in the program now (lib/auth/program.ts). */
export const inProgram = (roles: readonly Role[], viewer: Pick<HomeworkViewer, "places" | "droppedOut"> | null) => roles.some((role) => IN_PROGRAM.includes(role) && !(role === "FELLOW" && viewer?.droppedOut)) || (roles.length > 0 && viewer !== null && viewer.places.some((place) => place.role !== "FELLOW"));

/** Whether the homework pages have something for someone: a section in the semester that they show, or for a fellow without one, what to do about it. Being on staff isn't enough. */
export const hasHomework = (roles: readonly Role[], viewer: Pick<HomeworkViewer, "places" | "droppedOut">) => inProgram(roles.includes("FELLOW") ? ["FELLOW"] : [], viewer) || newestPlaces(viewer).some(({ dropped }) => !dropped);

type Of = { semesterId: string; track: TrackName };
/** An instructor of this track in this semester. */
const teachesIn = (viewer: HomeworkViewer, { semesterId, track }: Of) => viewer.places.some((place) => place.role === "INSTRUCTOR" && place.semesterId === semesterId && place.track === track);

/** May read what fellows of this section turned in. */
export const canReadSection = (viewer: HomeworkViewer, { semesterId, track }: Of): boolean => viewer.places.some((place) => place.role !== "FELLOW" && place.semesterId === semesterId && place.track === track);

/** May also answer its fellows: excuses, why someone asked for one, and flags. An instructor, or the section's own TA. */
export const canReviewSection = (viewer: HomeworkViewer, section: Of & { id: string }): boolean => teachesIn(viewer, section) || viewer.places.some(({ role, sectionId }) => role === "TA" && sectionId === section.id);

export type ReviewSection = Of & { id: string; name: string; slug: string; cohortId: string; /** canReviewSection() for whoever looks. */ mayAnswer: boolean };

/** The sections someone can read, the ones they look after first. Only in the semester that the pages show. */
export async function reviewSections(db: Db, viewer: HomeworkViewer): Promise<ReviewSection[]> {
  const mine = newestPlaces(viewer).filter(({ role }) => role !== "FELLOW");
  if (mine.length === 0) return [];
  const sections = await db.section.findMany({
    where: { OR: mine.map(({ semesterId, track }) => ({ semesterId, track })) },
    select: { id: true, name: true, slug: true, cohortId: true, semesterId: true, track: true },
    orderBy: { slug: "asc" },
  });
  const seen = sections.filter((section) => canReadSection(viewer, section)).map((section) => ({ ...section, mayAnswer: canReviewSection(viewer, section) }));
  return [...seen.filter(({ mayAnswer }) => mayAnswer), ...seen.filter(({ mayAnswer }) => !mayAnswer)];
}

/** One fellow's work on a homework item. `semesterId`, `track` and `sectionId` are the item's, and the sections are where its author is a fellow. */
export type WorkOf = Of & { userId: string; authorClosed: boolean; sectionId: string | null; authorSections: (Of & { id: string })[] };

/**
 * An instructor doesn't need the author to still be in a section. Homework for one section is that section's to look
 * after, wherever its author is now. `sectionId` is that section, or null.
 */
const covers = (viewer: HomeworkViewer, { semesterId, track, sectionId, authorSections }: WorkOf, may: (viewer: HomeworkViewer, section: Of & { id: string }) => boolean) =>
  teachesIn(viewer, { semesterId, track }) || (sectionId !== null ? may(viewer, { id: sectionId, semesterId, track }) : authorSections.some((section) => section.semesterId === semesterId && section.track === track && may(viewer, section)));

/**
 * May read this submission: its author, and whoever reads the section its author is a fellow in.
 * The work of a closed account is only for staff, also when they are in none of its sections.
 */
export function canReadSubmission(viewer: HomeworkViewer, work: WorkOf): boolean {
  if (work.authorClosed) return viewer.isStaff === true;
  if (work.userId === viewer.userId && !viewer.onlyReviews) return true;
  return covers(viewer, work, canReadSection);
}

/** May answer about it: say yes or no to an excuse, and flag it. Never about their own. */
export const canAnswerFor = (viewer: HomeworkViewer, work: WorkOf): boolean => !work.authorClosed && work.userId !== viewer.userId && covers(viewer, work, canReviewSection);

/** May preview drafts and publish them. */
export const canPublish = (viewer: HomeworkViewer, item: Of): boolean => teachesIn(viewer, item);

/** Where someone talks with the interviewer about a problem: a fellow in their section, and a TA or an instructor in one they can read that has it. */
export async function placeToTalk(db: Db, viewer: HomeworkViewer, itemId: string, slug: string | null = null): Promise<{ place: HomeworkPlace; looking: boolean } | null> {
  const own = fellowPlace(viewer);
  if (own) return { place: own, looking: false };
  const [sections, item] = await Promise.all([reviewSections(db, viewer), db.homeworkItem.findUnique({ where: { id: itemId }, select: { semesterId: true, track: true, sectionId: true } })]);
  const section = item && sections.find(({ id, slug: its, semesterId, track }) => (slug === null || its === slug) && semesterId === item.semesterId && track === item.track && (item.sectionId === null || item.sectionId === id));
  return section ? { place: placeOf(section), looking: true } : null;
}
export const placeOf = ({ id, name, slug, cohortId, semesterId, track }: ReviewSection): HomeworkPlace => ({ sectionId: id, sectionName: name, sectionSlug: slug, cohortId, semesterId, track });
