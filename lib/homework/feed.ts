// The homework on a fellow's profile: what they turned in and what they asked to
// be excused from, newest first. Only for that fellow and whoever may read their
// work (lib/homework/access.ts), whatever the profile's visibility is. Anyone else
// gets null, and the page then says nothing about it.

import type { Db } from "../auth/store";
import { canReadSubmission, fellowPlace, loadHomeworkViewer, reviewSections, type HomeworkViewer } from "./access";
import { openTo, progressOf } from "./fellow";
import type { HomeworkKindName } from "./problem-files";
import { hasItem } from "./share-state";
import { dueAt } from "./weeks";

export type FeedState = "turned-in" | "turned-in-late" | "excuse-asked" | "excused" | "not-excused";
export type FeedItem = {
  itemId: string;
  week: number;
  title: string;
  kind: HomeworkKindName;
  state: FeedState;
  /** When it was turned in, asked or answered. */
  at: Date;
  /** The page this reader can open for it, if there is one. */
  href: string | null;
  /** On an answer that was picked to share in class: the note the fellow has with it. */
  shared: { note: string } | null;
};
export type HomeworkFeed = { /** Whether it's the reader's own. */ own: boolean; items: FeedItem[] };

const EXCUSE = { ASKED: "excuse-asked", APPROVED: "excused", DECLINED: "not-excused" } as const;

/** The feed of `fellowId` in their newest cohort. Null for someone who isn't a fellow there, and for a reader it isn't for. */
export async function loadHomeworkFeed(db: Db, viewer: HomeworkViewer, fellowId: string, now: Date): Promise<HomeworkFeed | null> {
  const own = viewer.userId === fellowId;
  // Most people who open a profile are neither, so nothing more is looked up for them.
  if (!own && !viewer.places.some(({ role }) => role !== "FELLOW")) return null;
  const place = fellowPlace(own ? viewer : await loadHomeworkViewer(db, { id: fellowId, githubLogin: null }));
  if (!place) return null;
  const { cohortId, sectionId } = place;
  const mayRead = (itemSectionId: string | null) => canReadSubmission(viewer, { userId: fellowId, cohortId, sectionId: itemSectionId, authorSections: [{ id: sectionId, cohortId }] });

  const rows = (
    await db.homeworkItem.findMany({
      where: { cohortId, OR: [{ submissions: { some: { userId: fellowId, status: "SUBMITTED" } } }, { excuses: { some: { userId: fellowId } } }] },
      orderBy: [{ week: "desc" }, { position: "desc" }],
      select: {
        id: true,
        slug: true,
        week: true,
        kind: true,
        sectionId: true,
        versions: { where: { publishedAt: { not: null } }, orderBy: { number: "desc" }, take: 1, select: { title: true } },
        submissions: { where: { userId: fellowId }, select: { id: true, status: true, submittedAt: true, version: { select: { title: true } }, shareFlag: { select: { note: true } } } },
        // Not the reason. That stays where the request is answered.
        excuses: { where: { userId: fellowId }, select: { status: true, askedAt: true, decidedAt: true } },
      },
    })
  ).filter((item) => mayRead(item.sectionId));
  // Whoever looks after this fellow sees that there's nothing yet. For anyone else there's no feed.
  if (rows.length === 0 && !mayRead(null)) return null;

  const [classes, open, sections] = await Promise.all([
    db.classSession.findMany({ where: { section: { cohortId } }, select: { sectionId: true, week: true, startsAt: true } }),
    own ? db.homeworkItem.findMany({ where: { ...openTo(place, fellowId), id: { in: rows.map(({ id }) => id) } }, select: { id: true } }) : [],
    own ? [] : reviewSections(db, viewer),
  ]);
  const opens = new Set(open.map(({ id }) => id));

  const items = rows.flatMap((item): FeedItem[] => {
    const submission = item.submissions[0];
    const excuse = item.excuses[0];
    // Homework for one section goes by that section's dates, and stays in its grid after they move.
    const itsSection = item.sectionId ?? sectionId;
    const about = { itemId: item.id, week: item.week, title: submission?.version.title ?? item.versions[0]?.title ?? "Homework", kind: item.kind };
    const page = own && opens.has(item.id) ? `/homework/week/${item.week}/${item.slug}` : null;
    if (submission?.status === "SUBMITTED" && submission.submittedAt) {
      const due = dueAt(classes.filter((date) => date.sectionId === itsSection), item.week);
      const late = progressOf({ submission, excuse, due, now }) === "turned-in-late";
      // Someone who doesn't have this homework anymore doesn't see the flag on it either.
      const shared = submission.shareFlag && hasItem(item.sectionId, [{ id: sectionId }]) ? { note: submission.shareFlag.note } : null;
      return [{ ...about, state: late ? "turned-in-late" : "turned-in", at: submission.submittedAt, href: page ?? `/homework/review/${submission.id}`, shared }];
    }
    if (!excuse) return [];
    const section = sections.find(({ id }) => id === itsSection);
    // Requests are only in the grid, and an earlier cohort's TA doesn't have that one anymore.
    if (!own && !section) return [];
    return [{ ...about, state: EXCUSE[excuse.status], at: excuse.decidedAt ?? excuse.askedAt, href: section ? `/homework/review?section=${encodeURIComponent(section.slug)}&week=${item.week}` : page, shared: null }];
  });
  // The sort keeps the order from above for two at the same moment.
  return { own, items: items.sort((a, b) => b.at.getTime() - a.at.getTime()) };
}
