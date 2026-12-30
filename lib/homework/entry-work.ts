// The fellow's own side of the entry page: their homework, and which chats this browser may have kept. Only for themselves.

import type { Db } from "../auth/store";
import { badgesFrom, type Level } from "../badges/badges";
import { usesLadder } from "../badges/ladder";
import { fellowPlace, type HomeworkViewer } from "./access";
import type { LogHomework } from "./agent-logs";
import { loadEntryActivity, type EntryActivity } from "./entry-activity";
import { loadHomeworkFeed, type FeedState } from "./feed";
import { loadAgentLogs } from "./load-agent-logs";
import type { HomeworkKindName } from "./problem-files";

/** `submissionId` is there once it's turned in, and only then can it be linked. */
export type WorkItem = { itemId: string; week: number; /** Its page, when they can open it. */ href: string | null; title: string; kind: HomeworkKindName; state: FeedState; submissionId: string | null };
export type EntryWorkFor = { week: number; items: WorkItem[]; /** To name the chats this browser kept. */ homework: LogHomework[]; activity: EntryActivity; /** Theirs, on a track that has the ladder. */ level: Level | null };

/** Null for anyone who isn't a fellow with homework now. */
export async function loadEntryWork(db: Db, viewer: HomeworkViewer, userId: string, week: number, now: Date): Promise<EntryWorkFor | null> {
  if (viewer.userId !== userId) return null;
  const place = fellowPlace(viewer);
  if (!place) return null;
  const feed = await loadHomeworkFeed(db, viewer, userId, now);
  const logs = await loadAgentLogs(db, feed, userId, now);
  if (!feed || !logs) return null;
  // What's optional is here once they started it.
  const items = [...feed.todo, ...(feed.optional ?? []).filter(({ state }) => state === "started"), ...feed.items].filter(({ kind }) => kind !== "ENTRY");
  const badges = usesLadder(fellowPlace(viewer)?.track) ? await db.badge.findMany({ where: { userId, kind: "LEVEL" }, select: { kind: true, level: true } }) : null;
  const turnedIn = await db.submission.findMany({ where: { userId, status: "SUBMITTED", itemId: { in: items.map(({ itemId }) => itemId) } }, select: { id: true, itemId: true } });
  const ids = new Map(turnedIn.map(({ id, itemId }) => [itemId, id]));
  return {
    week,
    activity: await loadEntryActivity(db, { place, userId, week, now }),
    items: items.map(({ itemId, week: of, href, title, kind, state }) => ({ itemId, week: of, href, title, kind, state, submissionId: ids.get(itemId) ?? null })).sort((a, b) => b.week - a.week),
    homework: logs.homework,
    level: badges && badgesFrom(badges).level,
  };
}
