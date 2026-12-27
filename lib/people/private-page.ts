// A fellow's homework and what they used of Claude's help are private, so they aren't on
// their profile. The fellow has them on the dashboard, and the people who look after that
// fellow have them at /people/[id]/private. Who sees what is decided in
// lib/homework/access.ts and lib/ai/help-use.ts, for each part by itself.

import type { Db } from "../auth/store";
import type { CodeUse } from "../ai/code-use";
import { hasHelpUse, loadHelpUse, type HelpUse } from "../ai/help-use";
import { loadHomeworkViewer } from "../homework/access";
import { hasHomeworkFeed, loadHomeworkFeed, type HomeworkFeed } from "../homework/feed";
import { findProfile } from "../profiles/service";
import { canViewProfile } from "../profiles/visibility";
import type { Role } from "../roles";
import { can } from "../permissions";

export type Reader = { id: string; roles: readonly Role[]; githubLogin: string | null };

/** The profile at this address, or null for a reader who may not open it. The private page asks this too, so it's never open to someone who can't open the profile. */
export async function openProfile(db: Db, reader: Reader | null, publicId: string) {
  const row = await findProfile(db, publicId);
  if (!row || !canViewProfile(reader && { userId: reader.id, roles: reader.roles }, row)) return null;
  if (row.user.status !== "ACTIVE" && !can(reader, "profiles.all")) return null;
  return row;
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
