// The only reader of the staff-only tables: hint notes, written hints and the
// words a hint may never use. Call it from the hint route and the admin page.
// Never send what it returns to a fellow's page, apart from a hint they asked for.

import type { Db } from "../auth/store";

export type StaffNotes = { neverSay: string[]; hints: { tier: number; note: string; writtenHint: string }[] };

export async function readStaffNotes(db: Db, versionId: string): Promise<StaffNotes | null> {
  return db.homeworkStaffNotes.findUnique({
    where: { versionId },
    select: { neverSay: true, hints: { select: { tier: true, note: true, writtenHint: true }, orderBy: { tier: "asc" } } },
  });
}
