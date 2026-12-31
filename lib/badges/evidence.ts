// Feedback on the parts of a weekly entry, and one kudos each sprint. Pure, for the pages, the route and the stories.

import { z } from "zod";

import { auditNoteSchema } from "../admin/audit-note";
import { LEVELS, type Level } from "./badges";
import { DIMENSIONS, namedKudos, type Claims, type Dimension } from "../homework/entry";
import type { TrackName } from "../permissions";
import { sprintWeeks } from "../team-badges/board";
import { TEAM_BADGES } from "../team-badges/sets";
import type { WeekCount } from "./weeks";

/** What a fellow reads about one part. */
export type Feedback = {
  accepted: boolean;
  /** Which level it shows. Null when nobody picked one yet, and always for the fellow themselves. */
  level: Level | null;
  note: string;
  at: string;
  /** They changed the part since, so it isn't accepted now. */
  changed: boolean;
};
/** One part of an entry. `words` stands for what it says now, so nobody accepts words they haven't read. */
export type PartFeedback = { words: string; feedback: Feedback | null };
export type EntryFeedback = Record<Dimension, PartFeedback>;
/** An entry nobody has answered yet, for the stories. */
export const NO_FEEDBACK: EntryFeedback = { agents: { words: "", feedback: null }, execution: { words: "", feedback: null }, ownership: { words: "", feedback: null }, collaboration: { words: "", feedback: null } };

/** How far the feedback on a whole entry is, in short. */
export type FeedbackStanding = { is: "none" } | { is: "changed" } | { is: "given"; accepted: number; of: number };
/** What needs another look comes first, then whether anyone gave any. A note alone is feedback too. */
export function standingOf(feedback: EntryFeedback): FeedbackStanding {
  const parts = DIMENSIONS.map(({ id }) => feedback[id].feedback);
  if (parts.some((part) => part?.changed)) return { is: "changed" };
  if (parts.every((part) => part === null)) return { is: "none" };
  return { is: "given", accepted: parts.filter((part) => part?.accepted).length, of: parts.length };
}

/** The newest semester with something turned in. The claims that a fellow sees as their newest are from there. */
export const newestWritten = <T extends { entries: readonly unknown[] }>(semesters: readonly T[]): T | undefined => semesters.find(({ entries }) => entries.length > 0);

/** How many claims were accepted for each part, at any level. */
export const acceptedByPart = (entries: readonly { feedback: EntryFeedback }[]) => Object.fromEntries(DIMENSIONS.map(({ id }) => [id, entries.filter(({ feedback }) => feedback[id].feedback?.accepted).length])) as Record<Dimension, number>;

const PARTS = DIMENSIONS.map(({ id }) => id);

/** The note is for the fellow. Neither accepted nor a note takes the feedback away. */
export const feedbackSchema = z.object({
  submissionId: z.string().min(1).max(64),
  part: z.enum(PARTS as [Dimension, ...Dimension[]]),
  accepted: z.boolean(),
  /** The level it shows, with every accept. */
  level: z.union(LEVELS.map((each) => z.literal(each))).nullable().default(null),
  note: auditNoteSchema,
  /** What the page showed. */
  seen: z.object({ words: z.string().max(100), at: z.iso.datetime().nullable() }),
});
export type FeedbackChange = z.infer<typeof feedbackSchema>;

type GivenIn = { week: number; claims: Pick<Claims, "kudos"> };
export type SprintKudos = { sprint: number; weeks: number[]; is: "given" | "open" | "missing" | "excused" };

/** Whether a fellow named someone who helped them, for each sprint that has started. A sprint they were excused from the whole time asks for nothing. */
export function kudosBySprint(track: TrackName, weeks: readonly WeekCount[], entries: readonly GivenIn[], now: Date): SprintKudos[] {
  const sprints = TEAM_BADGES[track]?.sprints;
  if (!sprints) return [];
  return Array.from({ length: sprints.count }, (_, at) => at + 1).flatMap((sprint) => {
    const its = sprintWeeks(sprints, sprint);
    const there = weeks.filter(({ week, entry }) => its.includes(week) && entry !== null);
    const given = entries.some(({ week, claims }) => its.includes(week) && namedKudos(claims.kudos).length > 0);
    if (!given && there.length === 0) return [];
    const over = weeks.some(({ week, due }) => week >= its.at(-1)! && due !== null && due <= now);
    const excused = there.every(({ entry }) => entry!.state === "excused");
    return [{ sprint, weeks: its, is: given ? "given" : excused ? "excused" : over ? "missing" : "open" } satisfies SprintKudos];
  });
}
