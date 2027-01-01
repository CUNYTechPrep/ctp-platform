// What an instructor's browser may send about a section's voting list. Pure, shared by the page and the route. Apart from rules.ts,
// because that one can't read the sizes: they read it.

import { z } from "zod";

import { partnersSchema, repoLabelsSchema, repoUrlSchema } from "../teams/teams";
import { MAX, maybe, text } from "./rules";
import { sizesSchema } from "./sizes";

const lineId = z.string().min(1).max(40);
const clock = z.string().max(20);
const words = { title: text(MAX.title, "Give it a title."), about: maybe(MAX.about) };
/** Its sizes, and what the form of its team starts with. Each one that's left out stays as it is. */
const starts = {
  sizes: sizesSchema.optional(),
  /** EPL partners of the cohort, all of them. */
  partners: partnersSchema.optional(),
  repoUrl: repoUrlSchema.optional(),
  repoLabels: repoLabelsSchema.optional(),
};
export const listChangeSchema = z.discriminatedUnion("do", [
  z.strictObject({ do: z.literal("add"), ...words, ...starts }),
  z.strictObject({ do: z.literal("edit"), id: lineId, ...words, ...starts, /** The save it builds on. */ expected: z.iso.datetime(), /** The sizes that it changes. The page with the picks saves sizes too, and leaves the date alone. */ sizesFrom: sizesSchema.optional() }),
  z.strictObject({ do: z.literal("prep"), about: words.about, /** The words it builds on. */ expected: z.string().max(MAX.about).nullable() }),
  z.strictObject({ do: z.literal("hide"), id: lineId, hidden: z.boolean() }),
  // Takes a pitch of the section off the list, or puts it back.
  z.strictObject({ do: z.literal("pitch"), id: lineId, off: z.boolean() }),
  z.strictObject({ do: z.literal("move"), id: lineId, by: z.union([z.literal(-1), z.literal(1), z.literal("top")]) }),
  z.strictObject({ do: z.literal("remove"), id: lineId }),
  z.strictObject({ do: z.literal("copy"), from: lineId }),
  z.strictObject({ do: z.literal("dates"), pitches: clock, votes: clock }),
]);
export type ListChange = z.output<typeof listChangeSchema>;
