// What the pages need to know about sharing an answer in class. No server code.

import type { HomeworkKindName } from "./problem-files";

export const MAX_NOTE_CHARS = 500;

/** A class where fellows show their answers to the homework of earlier weeks. */
export type HomeworkReview = { week: number; name: string; kind: HomeworkKindName; from: number; to: number };

/** The review classes of C12's spring. Change them here when the syllabus moves. */
export const REVIEWS: HomeworkReview[] = [
  { week: 3, name: "interview problems", kind: "CODE", from: 1, to: 2 },
  { week: 4, name: "design exercises", kind: "WRITING", from: 1, to: 3 },
  { week: 7, name: "interview problems", kind: "CODE", from: 3, to: 6 },
  { week: 8, name: "design exercises", kind: "WRITING", from: 4, to: 7 },
];

/** Only answers to a problem or an exercise. The weekly entry is about the fellow, so it isn't for the class. */
export const canBeShared = (kind: HomeworkKindName) => kind === "CODE" || kind === "WRITING";

/** The class an answer would be shown in. Null for homework that no review class covers. */
export const reviewOf = (kind: HomeworkKindName, week: number) => REVIEWS.find((review) => review.kind === kind && review.from <= week && week <= review.to) ?? null;

/** The one to get ready for, and after the last one, the last one. On the day itself, it's still that day's. */
export const nextReview = (week: number | null) => REVIEWS.find((review) => review.week >= (week ?? 0)) ?? REVIEWS.at(-1)!;

/** What a fellow sees on an answer of theirs that was flagged. */
export type SharedAnswer = { note: string; review: { week: number; at: Date | null } | null };

/** Whether a fellow in these sections has a homework item: one that every section gets, or one of their own section. */
export const hasItem = (itemSectionId: string | null, theirSections: readonly { id: string }[]) => (itemSectionId === null ? theirSections.length > 0 : theirSections.some(({ id }) => id === itemSectionId));
