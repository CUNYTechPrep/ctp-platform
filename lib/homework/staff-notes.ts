// The only reader of the staff-only tables: hint notes, written hints, the words
// a hint may never use, and what the interviewer works from. Call it from the
// hint, chat and admin code. Never send what it returns to a fellow's page, apart
// from a hint they asked for and what the interviewer falls back on.

import type { Db } from "../auth/store";
import type { InterviewNotes } from "./problem-files";

export type StaffNotes = { neverSay: string[]; hints: { tier: number; note: string; writtenHint: string }[]; interview: InterviewNotes | null };

export async function readStaffNotes(db: Db, versionId: string): Promise<StaffNotes | null> {
  const row = await db.homeworkStaffNotes.findUnique({
    where: { versionId },
    select: {
      neverSay: true,
      theirsToDecide: true,
      closingNote: true,
      closingQuestions: true,
      hints: { select: { tier: true, note: true, writtenHint: true }, orderBy: { tier: "asc" } },
      facts: { select: { question: true, answer: true }, orderBy: { position: "asc" } },
    },
  });
  if (!row) return null;
  const { neverSay, hints, ...interview } = row;
  return { neverSay, hints, interview: interview.facts.length > 0 ? interview : null };
}
