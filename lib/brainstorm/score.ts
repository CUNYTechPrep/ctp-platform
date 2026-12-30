// Scores a method that finds issues that are the same, and issues that wait for another one. For the data teams, on made-up issues:
// `pnpm brainstorm:score` (docs/brainstorm.md). Pure.

import { z } from "zod";

import { likeness, wordsOf } from "./alike";

const pair = z.tuple([z.string(), z.string()]);
export const examplesSchema = z.object({ about: z.string(), issues: z.array(z.strictObject({ id: z.string(), team: z.string(), title: z.string(), done: z.string() })), same: z.array(pair), /** The first one waits for the second. */ waits: z.array(pair) });
export type Examples = z.infer<typeof examplesSchema>;
export type Example = Examples["issues"][number];
export type Pair = [string, string];
/** What a method gives back. In `waits`, the first one waits for the second. */
export type Found = { same: Pair[]; waits: Pair[] };
export type Method = (issues: readonly Example[]) => Found | Promise<Found>;

/** The baseline: the same words in both titles, and for waiting, how much of the other one's title is in what's done. Beat it. */
export const byWords: Method = (issues) => {
  const same = issues.flatMap((a, at) => issues.slice(at + 1).filter((b) => likeness(a.title, b.title) >= 0.3).map((b): Pair => [a.id, b.id]));
  const waits = issues.flatMap((a) =>
    issues.flatMap((b): Pair[] => {
      const [needs, title] = [wordsOf(a.done), [...wordsOf(b.title)]];
      return a !== b && title.length > 1 && title.filter((word) => needs.has(word)).length / title.length >= 0.5 ? [[a.id, b.id]] : [];
    }),
  );
  return { same, waits };
};

export type Score = { right: number; found: number; answers: number; /** Of what it found, how much is right. Null when it found nothing. */ precision: number | null; /** Of the right ones, how many it found. */ recall: number | null; missed: Pair[]; wrong: Pair[] };
/** The order only matters for waiting. */
export function score(found: readonly Pair[], answers: readonly Pair[], ordered: boolean): Score {
  const key = ([a, b]: Pair) => (ordered || a < b ? `${a} ${b}` : `${b} ${a}`);
  const unique = [...new Map(found.map((one) => [key(one), one])).values()];
  const [has, wants] = [new Set(unique.map(key)), new Set(answers.map(key))];
  const right = unique.filter((one) => wants.has(key(one))).length;
  return { right, found: unique.length, answers: answers.length, precision: unique.length ? right / unique.length : null, recall: answers.length ? right / answers.length : null, missed: answers.filter((one) => !has.has(key(one))), wrong: unique.filter((one) => !wants.has(key(one))) };
}

/** Only the pairs of two teams, which is what teams of a shared project need. */
export const acrossTeams = (pairs: readonly Pair[], issues: readonly Example[]) => {
  const team = new Map(issues.map(({ id, team }) => [id, team]));
  return pairs.filter(([a, b]) => team.get(a) !== team.get(b));
};
