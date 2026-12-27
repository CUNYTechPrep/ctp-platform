// Who may see homework, and whose work. Every homework page and route asks here.
//
// - A fellow sees their own work.
// - A TA sees the work of the section they are a TA of.
// - An instructor sees every section of the semester, and publishes.
//
// Being a fellow developer, or platform STAFF, gives no access by itself. The one exception:
// once staff removed an account (status CLOSED), its work is for platform STAFF and nobody else.
// Alumni, mentors and partners have no homework, their own from before included, unless
// they look after a section of a semester that's still going. A TA can be an alum or a
// mentor: there's no account role for TAs.
// Whoever was dropped from a cohort (lib/cohorts/dropped.ts) can only read what they turned in there.
// Anyone else gets a 404, so the page never says that the work exists.

import { forGitHubAccount, gitHubIdsOf, type Db } from "../auth/store";
import type { Prisma } from "../../generated/prisma/client";
import type { SectionRole } from "../../generated/prisma/enums";
import { isDroppedOut } from "../cohorts/dropped";
import { isGoingOn } from "../going-on";
import { rolesOf, type Role } from "../roles";
import { isPast, runningTerm } from "../semesters";
import { can, STAFF_ACCESS, storedAccess } from "../permissions";

/** The section somebody sees homework as. */
export type HomeworkPlace = { sectionId: string; sectionName: string; sectionSlug: string; cohortId: string; semesterId: string };
/** `places` starts with the newest cohort, and in it with the semester that's running, then the one before and the one that comes. */
export type HomeworkViewer = { userId: string; places: (HomeworkPlace & { role: SectionRole; /** They were dropped from this cohort. It opens only what they turned in. */ dropped?: boolean })[]; /** Dropped, and not a fellow anywhere else. */ droppedOut?: boolean; /** An alum, a mentor or a partner, and not also a fellow or staff. Their own old work isn't theirs to open either. */ onlyReviews?: boolean; /** May read what's kept of closed accounts (`people.closed`). It opens nothing else. */ isStaff?: boolean };

const ONLY_REVIEW: readonly Role[] = ["ALUMNI", "MENTOR", "EPL_PARTNER"];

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
    db.user.findUnique({ where: { id: user.id }, select: { role: true, extraRoles: true, staffAccess: STAFF_ACCESS } }),
    db.sectionMember.findMany({ where: { userId: user.id }, ...MEMBER_ROWS }),
    isDroppedOut(db, user.id, now),
  ]);
  const viewer = { ...viewerFrom(user.id, account && rolesOf(account), rows, now), ...(dropped ? { droppedOut: true } : {}) };
  return account && can({ roles: rolesOf(account), ...storedAccess(account.staffAccess) }, "people.closed") ? { ...viewer, isStaff: true } : viewer;
}

/** What loadHomeworkViewer reads of someone's sections. For a list of people, so it needn't ask for each one. */
export const MEMBER_ROWS = {
  select: { role: true, section: { select: { id: true, name: true, slug: true, cohortId: true, semesterId: true, semester: { select: { term: true } }, cohort: { select: { endsOn: true, semesters: { select: { term: true, startsOn: true } }, memberships: { where: { droppedAt: { not: null } }, select: { userId: true } } } } } } },
  orderBy: [{ section: { cohort: { startsOn: { sort: "desc", nulls: "last" } } } }, { section: { cohort: { createdAt: "desc" } } }, { section: { cohortId: "asc" } }, { section: { slug: "asc" } }],
} satisfies Prisma.SectionMemberFindManyArgs;

/** The same as loadHomeworkViewer, from rows that are already there. `roles` is null without an account. */
export function viewerFrom(userId: string, roles: readonly Role[] | null, rows: Prisma.SectionMemberGetPayload<{ select: typeof MEMBER_ROWS.select }>[], now: Date): HomeworkViewer {
  const onlyReviews = roles !== null && roles.every((role) => ONLY_REVIEW.includes(role));
  const theirs = onlyReviews ? rows.filter(({ role, section }) => role !== "FELLOW" && isGoingOn(section.cohort, now) && !isPast(section.semester.term, section.cohort.semesters, now)) : rows;
  const cohorts = [...new Set(theirs.map(({ section }) => section.cohortId))];
  const order = ({ section: { cohortId, semester, cohort } }: (typeof theirs)[number]) => {
    const running = runningTerm(cohort.semesters, now) ?? "SPRING";
    return cohorts.indexOf(cohortId) * 3 + (semester.term === running ? 0 : isPast(semester.term, cohort.semesters, now) ? 1 : 2);
  };
  return {
    userId,
    onlyReviews,
    places: [...theirs].sort((a, b) => order(a) - order(b)).map(({ role, section }) => ({ role, sectionId: section.id, sectionName: section.name, sectionSlug: section.slug, cohortId: section.cohortId, semesterId: section.semesterId, ...(role === "FELLOW" && section.cohort.memberships.some((dropped) => dropped.userId === userId) ? { dropped: true } : {}) })),
  };
}

/** Their places in the semester that the pages show, the first one of `places`. So last year's fellow can be this year's TA. */
export const newestPlaces = ({ places }: HomeworkViewer) => places.filter(({ semesterId }) => semesterId === places[0]!.semesterId);

/** Where they do homework. Everything a fellow can do starts with this, so there's none for whoever was dropped. */
export const fellowPlace = (viewer: HomeworkViewer): HomeworkPlace | null => newestPlaces(viewer).find(({ role, dropped }) => role === "FELLOW" && !dropped) ?? null;
/** The same, also when they were dropped there. Only to read what they turned in. */
export const placeToRead = (viewer: HomeworkViewer) => newestPlaces(viewer).find(({ role }) => role === "FELLOW") ?? null;

/** By one of their account roles alone. The other roles have to look after a section. */
const IN_PROGRAM: readonly Role[] = ["FELLOW", "STAFF"];

/** Whether someone is in the program now (lib/auth/program.ts). */
export const inProgram = (roles: readonly Role[], viewer: Pick<HomeworkViewer, "places" | "droppedOut"> | null) => roles.some((role) => IN_PROGRAM.includes(role) && !(role === "FELLOW" && viewer?.droppedOut)) || (roles.length > 0 && viewer !== null && viewer.places.some((place) => place.role !== "FELLOW"));

/** May read what fellows of this section turned in. */
export function canReviewSection(viewer: HomeworkViewer, section: { id: string; semesterId: string }): boolean {
  return viewer.places.some(({ role, sectionId, semesterId }) => (role === "TA" && sectionId === section.id) || (role === "INSTRUCTOR" && semesterId === section.semesterId));
}

export type ReviewSection = { id: string; name: string; slug: string; cohortId: string; semesterId: string };

/** The sections someone looks after: a TA's own, or every section of an instructor's semester. Only in the semester that the pages show. */
export async function reviewSections(db: Db, viewer: HomeworkViewer): Promise<ReviewSection[]> {
  const of = (wanted: SectionRole) => newestPlaces(viewer).filter(({ role }) => role === wanted);
  const sections = await db.section.findMany({
    where: { OR: [{ id: { in: of("TA").map(({ sectionId }) => sectionId) } }, { semesterId: { in: of("INSTRUCTOR").map(({ semesterId }) => semesterId) } }] },
    select: { id: true, name: true, slug: true, cohortId: true, semesterId: true },
    orderBy: { slug: "asc" },
  });
  return sections.filter((section) => canReviewSection(viewer, section));
}

/**
 * May read this submission: its author, an instructor of the homework's semester,
 * or a TA of the section its author is a fellow in. An instructor doesn't need
 * the author to still be in a section. Homework for one section is that section's
 * TA's to read, wherever its author is now. `sectionId` is that section, or null.
 * The work of a closed account is only for staff, also when they are in none of its sections.
 */
export function canReadSubmission(viewer: HomeworkViewer, submission: { userId: string; authorClosed: boolean; semesterId: string; sectionId: string | null; authorSections: { id: string; semesterId: string }[] }): boolean {
  const { userId, authorClosed, semesterId, sectionId, authorSections } = submission;
  if (authorClosed) return viewer.isStaff === true;
  if (userId === viewer.userId && !viewer.onlyReviews) return true;
  if (viewer.places.some((place) => place.role === "INSTRUCTOR" && place.semesterId === semesterId)) return true;
  if (sectionId !== null) return canReviewSection(viewer, { id: sectionId, semesterId });
  return authorSections.some((section) => section.semesterId === semesterId && canReviewSection(viewer, section));
}

/** May preview drafts and publish them. */
export function canPublish(viewer: HomeworkViewer, semesterId: string): boolean {
  return viewer.places.some((place) => place.role === "INSTRUCTOR" && place.semesterId === semesterId);
}

/** Where someone talks with the interviewer about a problem: a fellow in their section, and a TA or an instructor in one they look after that has it. */
export async function placeToTalk(db: Db, viewer: HomeworkViewer, itemId: string): Promise<{ place: HomeworkPlace; looking: boolean } | null> {
  const own = fellowPlace(viewer);
  if (own) return { place: own, looking: false };
  const [sections, item] = await Promise.all([reviewSections(db, viewer), db.homeworkItem.findUnique({ where: { id: itemId }, select: { semesterId: true, sectionId: true } })]);
  const section = item && sections.find(({ id, semesterId }) => semesterId === item.semesterId && (item.sectionId === null || item.sectionId === id));
  return section ? { place: { sectionId: section.id, sectionName: section.name, sectionSlug: section.slug, cohortId: section.cohortId, semesterId: section.semesterId }, looking: true } : null;
}
