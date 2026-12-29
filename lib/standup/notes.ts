// The notes of a team's standup in class: three short boxes for each person, once a week. The TPM of the sprint writes them. A fellow can
// write their own version, and then both are kept. Nobody rates anything, and a missing note only says that it isn't filled in. Pure, for the page and the route.

import { z } from "zod";

export const MAX_STANDUP = 300;
export const BOXES = [
  { id: "did", name: "Did" },
  { id: "next", name: "Next" },
  { id: "inTheWay", name: "In the way" },
] as const;
export type StandupText = Record<(typeof BOXES)[number]["id"], string>;
export const NO_STANDUP: StandupText = { did: "", next: "", inTheWay: "" };
export const isEmptyStandup = (text: StandupText) => BOXES.every(({ id }) => text[id].trim() === "");

/** One version of someone's note. `by` is null for their own, and for a writer whose account is gone. */
export type StandupNote = StandupText & { at: string; by: string | null };
const DAY = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "long", day: "numeric" });
/** "Ana wrote this on March 5". The newest save counts. */
export const wroteInWords = (who: string, at: string) => `${who} wrote this on ${DAY.format(new Date(at))}`;

/** What the team wrote about someone, and what they wrote themselves. */
export type Standup = { note: StandupNote | null; own: StandupNote | null };
export const isFilledIn = ({ note, own }: Standup) => note !== null || own !== null;

const box = z.string().max(MAX_STANDUP).transform((text) => text.trim());
/** `member` is a stay on the team, and yourself for your own version. `seen` is when the version on the page was saved. `standIn` says that the TPM isn't there. */
export const standupSchema = z.object({ teamId: z.string().min(1).max(64), week: z.number().int().min(1).max(20), member: z.string().min(1).max(64), did: box, next: box, inTheWay: box, seen: z.iso.datetime().nullable(), standIn: z.boolean() });
export type StandupChange = z.infer<typeof standupSchema>;
