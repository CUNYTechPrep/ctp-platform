// One note to a fellow after the promotion call of a sprint: where they are, what's next, and their North Star. The page puts a first version of the
// first two together from the check marks, the levels and the notes. The North Star is only ever a person's words, and goes on from the last note. A person changes it and sends it, and nothing is saved or shown to the fellow before that. Pure.

import { z } from "zod";

import { DIMENSIONS, type Dimension } from "../homework/entry";
import { weeksInWords } from "../team-badges/board";
import { levelLabel } from "./badges";
import type { SprintOver } from "./ready";
import { unreadParts, type ToRead, type TowardNext } from "./toward";

export const MAX_PROMOTION_NOTE = 2000;
export const MAX_NORTH_STAR = 240;

export type PromotionNote = { semesterId: string; sprint: number; weeks: number[]; text: string; /** How they get to FE4 with their team. */ northStar: string | null; sentAt: string };
/** The sprint a note can be written for now, and the first version of it. */
export type NoteToWrite = { semesterId: string; sprint: number; weeks: number[]; draft: string; /** The North Star of the note before this one. */ northStar: string | null; /** Their level now, and since when. */ level: string; levelAt: string | null };

export const promotionNoteSchema = z.object({
  userId: z.string().min(1).max(64),
  semesterId: z.string().min(1).max(64),
  sprint: z.number().int().min(1).max(20),
  /** Without words, the note is taken back. */
  text: z.string().trim().max(MAX_PROMOTION_NOTE),
  /** It can go out without one. */
  northStar: z.string().trim().max(MAX_NORTH_STAR),
  /** When the one on the page was sent, so nobody writes over one they haven't read. */
  seen: z.iso.datetime().nullable(),
});
export type PromotionNoteChange = z.infer<typeof promotionNoteSchema>;

/** The one that counts now: the newest note's. When that one has none, whoever wrote it took it out. */
export const northStarNow = (notes: readonly Pick<PromotionNote, "northStar" | "sentAt">[]): string | null => notes.reduce<Pick<PromotionNote, "northStar" | "sentAt"> | null>((newest, note) => (newest && newest.sentAt >= note.sentAt ? newest : note), null)?.northStar ?? null;

const list = (parts: readonly Dimension[]) => new Intl.ListFormat("en").format(parts.map((part) => DIMENSIONS.find(({ id }) => id === part)!.name));

/** `last` is the sprint whose demo came last. It never says that something is missing while a part waits for feedback, because that part may show it. */
export function draftNote({ toward, levelAt, last, entries }: { toward: TowardNext; levelAt: Date | null; last: SprintOver; entries: readonly ToRead[] }): string {
  const { level, next, parts, waits, noLevel } = toward;
  // One that was accepted without a level may show it too.
  const allRead = unreadParts(entries).length === 0 && noLevel.length === 0;
  const moved = levelAt !== null && levelAt >= last.over;
  const [has, needs] = [parts.filter(({ week }) => week !== null), parts.filter(({ week }) => week === null)].map((some) => some.map(({ id }) => id)) as [Dimension[], Dimension[]];
  const newest = [...entries].filter(({ week }) => week <= last.weeks.at(-1)!).sort((a, b) => b.week - a.week);
  const notes = (allRead ? needs : []).flatMap((part) => {
    const note = newest.map(({ feedback }) => feedback[part].feedback?.note).find(Boolean);
    return note ? [`${list([part])}: ${note}`] : [];
  });
  const part = (title: string, says: (string | false | null)[]) => {
    const words = says.filter(Boolean);
    return words.length > 0 && `${title}\n${words.join("\n\n")}`;
  };
  return [
    part("Where you are", [
      moved ? `You moved up to ${levelLabel(level)} after ${weeksInWords(last.weeks)}.` : `You're at ${levelLabel(level)} after ${weeksInWords(last.weeks)}.`,
      next !== null && has.length > 0 && `Already there for ${levelLabel(next)}: ${list(has)}.`,
    ]),
    part("What's next", [
      next !== null && allRead && needs.length > 0 && `Still needed for ${levelLabel(next)}: ${list(needs)}.`,
      allRead && waits && next !== null && `Show ${levelLabel(level)} again in your next entry first. Then ${levelLabel(next)} is open again.`,
      notes.length > 0 && next !== null && notes.join("\n"),
    ]),
  ]
    .filter(Boolean)
    .join("\n\n");
}
