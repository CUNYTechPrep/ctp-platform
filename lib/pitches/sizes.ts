// How many people a choice needs and takes when teams are drafted. Staff can set both for each choice, and these are the usual ones.

import { z } from "zod";

import { USUAL_SIZE } from "../teams/teams";
import { PREP, type Picked } from "./rules";

/** The most that anyone can set. */
export const MOST_PEOPLE = 60;
export type Sizes = { min: number; max: number };
/** What a pitch says that its sizes go by. */
export type About = { solo: boolean; credit: boolean };

/** Three to five for a project, one for a pitch that someone builds alone, and any number for interview prep. */
export function usualSizes(key: Picked, about: About | null): Sizes {
  if (key === PREP.key) return { min: 1, max: MOST_PEOPLE };
  if (about?.solo) return { min: 1, max: 1 };
  return { min: about?.credit ? 1 : 3, max: USUAL_SIZE };
}

/** Empty is the usual size. */
export const sizesOf = (key: Picked, about: About | null, set: { min: number | null; max: number | null }): Sizes => {
  const usual = usualSizes(key, about);
  const min = set.min ?? Math.min(usual.min, set.max ?? usual.min);
  return { min, max: Math.max(set.max ?? usual.max, min) };
};

const size = z.number({ message: "Give a number." }).int("Give a whole number.").min(1, "It has to be at least 1.").max(MOST_PEOPLE, `It can be at most ${MOST_PEOPLE}.`);
export const sizesSchema = z.strictObject({ min: size, max: size }).refine(({ min, max }) => min <= max, { path: ["max"], message: "The largest can't be under the smallest." });
