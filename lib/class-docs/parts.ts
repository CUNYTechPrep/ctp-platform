// The parts of the class docs, and what an instructor can save. Pure, for the pages, the editor, the route and the stories.

import { z } from "zod";

import type { ClassTextKind } from "../../generated/prisma/enums";
import type { TrackName } from "../permissions";

/** The pages that aren't the syllabus, by their address under /class-docs. */
export const CLASS_PAGES = [
  { slug: "homework-guide", kind: "HOMEWORK_GUIDE", title: "Homework guide", about: "How homework works on your track." },
  { slug: "ladder", kind: "LADDER", title: "Fellow ladder", about: "The levels of a fellow engineer, and how you move up." },
  { slug: "interview-prep", kind: "INTERVIEW_PREP", title: "Interview prep", about: "How to get ready for interviews." },
] as const satisfies readonly { slug: string; kind: ClassTextKind; title: string; about: string }[];
export type ClassPage = (typeof CLASS_PAGES)[number];
export const pageFrom = (slug: string): ClassPage | null => CLASS_PAGES.find((page) => page.slug === slug) ?? null;

export const SYLLABUS = "/class-docs";
export const SHOW = "/class-docs/show";

export const CLASS_LIMITS = { title: 120, body: 20_000, speaker: 160, note: 1_000 };
export const LAST_WEEK = 20;

/** Which text it is: a week, or one of the pages. */
export type Part = { kind: "WEEK"; week: number } | { kind: ClassPage["kind"]; week: 0 };

const line = (max: number) => z.string().trim().max(max);
/** What a line with nothing in it means, for the speaker of one section: the speaker of the week. */
const forSection = z.object({ id: z.string().min(1).max(64), speaker: line(CLASS_LIMITS.speaker), note: line(CLASS_LIMITS.note) }).strict();
export type SectionWords = z.infer<typeof forSection>;

export const wordsSchema = z
  .object({ title: line(CLASS_LIMITS.title), body: z.string().max(CLASS_LIMITS.body).transform((text) => text.trimEnd()), speaker: line(CLASS_LIMITS.speaker), published: z.boolean(), sections: z.array(forSection).max(30) })
  .strict();
/** What the boxes of the editor have in them. */
export type Words = z.infer<typeof wordsSchema>;

export const saveSchema = z
  .object({
    semesterId: z.string().min(1).max(64),
    track: z.enum(["WEB_DEV", "DATA_SCIENCE"] satisfies TrackName[]),
    part: z.union([z.object({ kind: z.literal("WEEK"), week: z.number().int().min(1).max(LAST_WEEK) }).strict(), z.object({ kind: z.enum(["HOMEWORK_GUIDE", "LADDER", "INTERVIEW_PREP"]), week: z.literal(0) }).strict()]),
    /** The version the page had. 0 when nothing was there. */
    expected: z.number().int().min(0),
    words: wordsSchema,
  })
  .strict();
export type SaveInput = z.infer<typeof saveSchema>;

/** Why fellows can't get it yet. Null when they can. */
export function notReady(kind: Part["kind"], { title, body, published }: Pick<Words, "title" | "body" | "published">): { field: "title" | "body"; message: string } | null {
  if (!published) return null;
  if (kind === "WEEK") return title.trim() === "" ? { field: "title", message: "Write a title before the class can see this week." } : null;
  return body.trim() === "" ? { field: "body", message: "Write something before the class can see this page." } : null;
}

/** A text as an instructor edits it. `version` is 0 before the first save. */
export type SavedText = { version: number; savedBy: string | null; savedAt: string | null; words: Words };
export const NOTHING: Omit<Words, "sections"> = { title: "", body: "", speaker: "", published: false };

/** The same after a save: spaces around a line don't count, or a section that has nothing of its own. */
export const sameWords = (a: Words, b: Words): boolean => JSON.stringify(tidy(a)) === JSON.stringify(tidy(b));
const tidy = ({ title, body, speaker, published, sections }: Words) => ({
  title: title.trim(),
  body: body.trimEnd(),
  speaker: speaker.trim(),
  published,
  sections: sections.map((one) => ({ id: one.id, speaker: one.speaker.trim(), note: one.note.trim() })).filter((one) => one.speaker !== "" || one.note !== "").sort((a, b) => a.id.localeCompare(b.id)),
});
