// A fellow's homework and what they used of Claude's help are private, so they aren't on
// their profile. The fellow has them on the dashboard, and the people who look after that
// fellow have them at /fellows/[id], with the level for whoever decides about it. Who sees what is decided in
// lib/homework/access.ts and lib/ai/help-use.ts, for each part by itself.

import type { Db } from "../auth/store";
import type { CodeUse } from "../ai/code-use";
import { hasHelpUse, loadHelpUse, type HelpUse } from "../ai/help-use";
import { isHiddenByDrop } from "../cohorts/dropped";
import { loadHomeworkViewer } from "../homework/access";
import { hasHomeworkFeed, loadHomeworkFeed, type HomeworkFeed } from "../homework/feed";
import { findProfile, isPublicId } from "../profiles/service";
import { canViewProfile, visibleProfilesWhere } from "../profiles/visibility";
import { isOnStaff, type Who } from "../permissions";
import { hasRole } from "../roles";

export type Reader = { id: string; githubLogin: string | null; /** They were dropped: isHiddenByDrop(). */ dropped: boolean } & Who;

/** The profile at this address, or null for a reader who may not open it. The private page asks this too, so it's never open to someone who can't open the profile. */
export async function openProfile(db: Db, reader: Reader | null, publicId: string) {
  const row = await findProfile(db, publicId);
  if (!row) return null;
  const dropped = await isHiddenByDrop(db, row.userId);
  if (!canViewProfile(reader && { userId: reader.id, roles: reader.roles, dropped: reader.dropped }, { ...row, dropped })) return null;
  if (row.user.status !== "ACTIVE" && !isOnStaff(reader)) return null;
  return { ...row, dropped };
}

/** Whose page an address is: the profile's, or the account's for someone without a profile. Nothing about who may open it. */
export async function findFellow(db: Db, id: string): Promise<{ userId: string; publicId: string | null }> {
  const profile = await db.profile.findFirst({ where: isPublicId(id) ? { OR: [{ publicId: id }, { userId: id }] } : { userId: id }, select: { userId: true, publicId: true } });
  return profile ?? { userId: id, publicId: null };
}

/** The addresses of these fellows' pages, for a reader of their homework. Without the ones whose profile the reader can't open, and of people who aren't fellows anymore only for staff: a TA or an instructor finds nothing there. */
export async function fellowAddresses(db: Db, reader: Reader, userIds: string[], now: Date): Promise<Map<string, string>> {
  const rows = await db.profile.findMany({ where: { AND: [{ userId: { in: userIds, not: reader.id } }, visibleProfilesWhere({ userId: reader.id, roles: reader.roles, dropped: reader.dropped }, now), ...(isOnStaff(reader) ? [] : [{ user: { status: "ACTIVE" as const, ...hasRole("FELLOW") } }])] }, select: { userId: true, publicId: true } });
  return new Map(rows.map(({ userId, publicId }) => [userId, publicId]));
}

/** Names the parts this reader finds there. Null without any. */
export function privatePageLabel({ homework, helpUse }: { homework: boolean; helpUse: boolean }): string | null {
  if (homework) return helpUse ? "Homework and AI help" : "Homework";
  return helpUse ? "AI help" : null;
}

/** What to call the link to a fellow's private page, or null when this reader has none. It loads nothing of what's on the page. */
export async function privatePageFor(db: Db, reader: Reader | null, fellowId: string, now: Date): Promise<string | null> {
  // Their own is on the dashboard.
  if (!reader || reader.id === fellowId) return null;
  const [homework, helpUse] = await Promise.all([loadHomeworkViewer(db, reader).then((viewer) => hasHomeworkFeed(db, viewer, fellowId)), hasHelpUse(db, reader, fellowId, now)]);
  return privatePageLabel({ homework, helpUse });
}

export type PrivateParts = { homework: HomeworkFeed | null; helpUse: HelpUse | null };

/** The parts of a fellow's private page that this reader may see. Null when there are none. */
export async function loadPrivatePage(db: Db, reader: Reader, fellowId: string, now: Date, readCodeUse: () => Promise<CodeUse>): Promise<PrivateParts | null> {
  const [homework, helpUse] = await Promise.all([loadHomeworkViewer(db, reader).then((viewer) => loadHomeworkFeed(db, viewer, fellowId, now)), loadHelpUse(db, reader, fellowId, now, readCodeUse)]);
  return homework || helpUse ? { homework, helpUse } : null;
}
