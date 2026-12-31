// A fellow's homework, for their dashboard and their private page: what they still have
// to do, and what they turned in or asked to be excused from. Only for that fellow and
// whoever may read their work (lib/homework/access.ts). Anyone else gets null, and the
// page then says nothing about it.

import type { Prisma } from "../../generated/prisma/client";
import type { Db } from "../auth/store";
import { canReadSubmission, loadHomeworkViewer, placeToRead, reviewSections, type HomeworkPlace, type HomeworkViewer } from "./access";
import { openTo, progressOf, type Progress } from "./fellow";
import { loadOut } from "./out";
import type { HomeworkKindName } from "./problem-files";
import { whatCounts } from "./required";
import { hasItem } from "./share-state";
import { dueOf } from "./weeks";
import { onTeams } from "./on-teams";

export type FeedState = Progress | "not-excused";
export type FeedItem = {
  itemId: string;
  week: number;
  title: string;
  kind: HomeworkKindName;
  state: FeedState;
  /** Past due with something saved. Its state doesn't say that. */
  startedLate?: boolean;
  /** When it was turned in, asked or answered. For homework that's still to do, when it's due, or null without a date. */
  at: Date | null;
  /** The page this reader can open for it, if there is one. */
  href: string | null;
  /** On an answer that was picked to share in class: the note the fellow has with it. */
  shared: { note: string } | null;
};
export type HomeworkFeed = { /** Whether it's the reader's own. */ own: boolean; /** Assigned and not turned in, the first one due first. */ todo: FeedItem[]; /** Turned in or asked about, newest first. */ items: FeedItem[]; /** An Interview Prep Task they may do and didn't turn in. It isn't something they still have to do. */ optional?: FeedItem[]; /** They were dropped, so nothing is left to do and nothing can change. */ dropped?: boolean };

const EXCUSE = { ASKED: "excuse-asked", APPROVED: "excused", DECLINED: "not-excused" } as const;

/** Whose feed it is, what's in it, and which of that this reader may read. Null for a reader it isn't for. */
async function feedFor(db: Db, viewer: HomeworkViewer, fellowId: string, now: Date) {
  const own = viewer.userId === fellowId;
  // Most people are neither, so nothing more is looked up for them.
  if (!own && !viewer.places.some(({ role }) => role !== "FELLOW")) return null;
  const place = placeToRead(own ? viewer : await loadHomeworkViewer(db, { id: fellowId, githubLogin: null }));
  // A closed account is in no section, so it has no feed.
  if (!place) return null;
  const { semesterId, sectionId, track } = place;
  const mayRead = (itemSectionId: string | null) => canReadSubmission(viewer, { userId: fellowId, authorClosed: false, semesterId, track, sectionId: itemSectionId, authorSections: [{ id: sectionId, semesterId, track }] });
  const out = await loadOut(db, place, now);
  const turnedIn = { submissions: { some: { userId: fellowId, status: "SUBMITTED" as const } } };
  // After a drop there's only what they turned in, and nothing is open.
  const where: Prisma.HomeworkItemWhereInput = { semesterId, track, ...(place.dropped ? turnedIn : { OR: [turnedIn, { excuses: { some: { userId: fellowId } } }, openTo(place, fellowId, out)] }) };
  return { own, place, mayRead, where, out };
}

/** Whether loadHomeworkFeed has anything for this reader. It loads no homework, only which sections it's for, so a page that shows none of it can ask. */
export async function hasHomeworkFeed(db: Db, viewer: HomeworkViewer, fellowId: string, now = new Date()): Promise<boolean> {
  const feed = await feedFor(db, viewer, fellowId, now);
  if (!feed) return false;
  if (feed.mayRead(null)) return true;
  const items = await db.homeworkItem.findMany({ where: feed.where, distinct: ["sectionId"], select: { sectionId: true } });
  return items.some(({ sectionId }) => feed.mayRead(sectionId));
}

export type FromBefore = { id: string; week: number; title: string; submittedAt: Date };

/** What a fellow turned in for a section they were in before this one, in the same semester. The page with their weeks only has the homework of their section now. */
export async function loadFromBefore(db: Db, { semesterId, sectionId, track }: Pick<HomeworkPlace, "semesterId" | "sectionId" | "track">, userId: string): Promise<FromBefore[]> {
  const rows = await db.submission.findMany({
    where: { userId, status: "SUBMITTED", submittedAt: { not: null }, item: { semesterId, track, sectionId: { not: null, notIn: [sectionId] } } },
    orderBy: [{ item: { week: "asc" } }, { item: { position: "asc" } }],
    select: { id: true, submittedAt: true, version: { select: { title: true } }, item: { select: { week: true } } },
  });
  return rows.map(({ id, submittedAt, version, item }) => ({ id, week: item.week, title: version.title, submittedAt: submittedAt! }));
}

/** The feed of `fellowId` in their newest cohort. Null for someone who isn't a fellow there, and for a reader it isn't for. */
export async function loadHomeworkFeed(db: Db, viewer: HomeworkViewer, fellowId: string, now: Date): Promise<HomeworkFeed | null> {
  const feed = await feedFor(db, viewer, fellowId, now);
  if (!feed) return null;
  const { own, place, mayRead, where, out } = feed;
  const { semesterId, sectionId } = place;

  const rows = (
    await db.homeworkItem.findMany({
      where,
      orderBy: [{ week: "asc" }, { position: "asc" }],
      select: {
        id: true,
        slug: true,
        week: true,
        kind: true,
        quiz: true,
        interviewPrep: true,
        tour: true,
        closings: { select: { sectionId: true, closedAt: true } },
        projectDates: { select: { sectionId: true, votesDueAt: true } },
        sectionId: true,
        submissions: { where: { userId: fellowId }, select: { id: true, status: true, submittedAt: true, version: { select: { title: true } }, shareFlag: { select: { note: true } } } },
        // Not the reason. That stays where the request is answered.
        excuses: { where: { userId: fellowId }, select: { status: true, askedAt: true, decidedAt: true } },
      },
    })
  ).filter((item) => mayRead(item.sectionId));
  // Whoever looks after this fellow sees that there's nothing yet. For anyone else there's no feed.
  if (rows.length === 0 && !mayRead(null)) return null;

  const [classes, open, sections, teams] = await Promise.all([
    db.classSession.findMany({ where: { section: { semesterId } }, select: { sectionId: true, week: true, startsAt: true } }),
    db.homeworkItem.findMany({ where: { AND: [openTo(place, fellowId, out), { id: { in: rows.map(({ id }) => id) } }] }, select: { id: true } }),
    own ? [] : reviewSections(db, viewer),
    onTeams(db, place, [fellowId]),
  ]);
  const opens = new Set(place.dropped ? [] : open.map(({ id }) => id));

  const [todo, optional]: FeedItem[][] = [[], []];
  // From the last one, so of two at the same moment the later homework is first.
  const items = [...rows].reverse().flatMap((item): FeedItem[] => {
    const submission = item.submissions[0];
    const excuse = item.excuses[0];
    // Homework for one section goes by that section's dates, and stays in its grid after they move.
    const itsSection = item.sectionId ?? sectionId;
    const itsClasses = classes.filter((date) => date.sectionId === itsSection);
    const counts = () => whatCounts({ ...item, due: dueOf({ ...item, closings: item.closings.filter((closing) => closing.sectionId === itsSection), projectDates: item.projectDates.filter((dates) => dates.sectionId === itsSection) }, itsClasses), classes: itsClasses }, teams.get(fellowId));
    const about = { itemId: item.id, week: item.week, title: submission?.version.title ?? out.get(item.id)?.newest.title ?? "Homework", kind: item.kind };
    const page = own && opens.has(item.id) ? `/homework/week/${item.week}/${item.slug}` : null;
    if (submission?.status === "SUBMITTED" && submission.submittedAt) {
      const { due } = counts();
      const late = progressOf({ submission, excuse, due, now }) === "turned-in-late";
      // Someone who doesn't have this homework anymore doesn't see the flag on it either.
      const shared = !place.dropped && submission.shareFlag && hasItem(item.sectionId, [{ id: sectionId }]) ? { note: submission.shareFlag.note } : null;
      return [{ ...about, state: late ? "turned-in-late" : "turned-in", at: submission.submittedAt, href: page ?? `/homework/review/${submission.id}`, shared }];
    }
    const section = sections.find(({ id }) => id === itsSection);
    // Requests and open homework are only in the grid, and an earlier cohort's TA doesn't have that one anymore.
    if (!own && !section) return [];
    const href = section ? `/homework/review?section=${encodeURIComponent(section.slug)}&week=${item.week}` : page;
    if (!excuse) {
      const { due, ...is } = counts();
      const state = progressOf({ submission, excuse, due, now });
      // A quiz they missed isn't something to do anymore.
      if (item.quiz && due) return [];
      (is.optional ? optional : todo).unshift({ ...about, state, startedLate: state === "past-due" && submission !== undefined, at: due, href, shared: null });
      return [];
    }
    return [{ ...about, state: EXCUSE[excuse.status], at: excuse.decidedAt ?? excuse.askedAt, href, shared: null }];
  });
  const time = ({ at }: FeedItem, none: number) => at?.getTime() ?? none;
  // Both sorts keep the order from above for two at the same moment.
  return { ...(place.dropped ? { dropped: true } : {}), ...(optional.length > 0 ? { optional } : {}), own, todo: todo.sort((a, b) => time(a, Number.MAX_SAFE_INTEGER) - time(b, Number.MAX_SAFE_INTEGER)), items: items.sort((a, b) => time(b, 0) - time(a, 0)) };
}
