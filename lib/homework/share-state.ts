// What the pages need to know about sharing an answer in class. No server code.

import type { HomeworkKindName } from "./problem-files";

export const MAX_NOTE_CHARS = 500;

/** Only answers to a problem or an exercise. The weekly entry is about the fellow, so it isn't for the class. */
export const canBeShared = (kind: HomeworkKindName) => kind === "CODE" || kind === "WRITING";

/** What the list of flagged answers can be narrowed to. */
export const FLAG_FILTERS = [
  { id: "all", text: "All", kind: null },
  { id: "problems", text: "Interview problems", kind: "CODE" },
  { id: "exercises", text: "Design exercises", kind: "WRITING" },
] as const satisfies readonly { id: string; text: string; kind: HomeworkKindName | null }[];
export type FlagFilter = (typeof FLAG_FILTERS)[number];

/** The filter in an address. Everything when there's none, also for a link from when the list went by review class. */
export const flagFilter = (id: string | undefined): FlagFilter => FLAG_FILTERS.find((filter) => filter.id === id) ?? FLAG_FILTERS[0];

/** What a fellow sees on an answer of theirs that was flagged. */
export type SharedAnswer = { note: string };

/** Whether a fellow in these sections has a homework item: one that every section gets, or one of their own section. */
export const hasItem = (itemSectionId: string | null, theirSections: readonly { id: string }[]) => (itemSectionId === null ? theirSections.length > 0 : theirSections.some(({ id }) => id === itemSectionId));
