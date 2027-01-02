// The work of a sprint, picked on its plan (docs/brainstorm.md): which issues are in it, by when, who does them and how big they are. It's kept on
// the sprint's board, like in Brainstorm, and this has only that part of it. Nothing here makes an issue, or changes its words. Pure.

import { z } from "zod";

import { INSTRUCTOR } from "../team-plan/live";
import { pointsOf, type Size } from "../team-plan/sizes";
import { isWithInstructor, placeOnGitHub, settle, spotOf, viewOf, type Board, type Facts, type Step } from "./board";
import type { BoardPage, Week } from "./shapes";

/** GitHub's number of the repo, and the issue's own. A card that isn't on GitHub has no such name. */
const card = z.string().regex(/^[\w-]{1,60}#\d{1,9}$/);
const id = z.string().min(1).max(64);
export const pickStepSchema = z.strictObject({
  teamId: id,
  sprint: z.number().int().min(1).max(20),
  step: z.discriminatedUnion("is", [
    z.strictObject({ is: z.literal("move"), card, place: z.union([z.strictObject({ member: id.nullable(), week: z.number().int().min(1).max(60) }), z.literal("backlog")]) }),
    z.strictObject({ is: z.literal("size"), card, size: z.enum(["small", "medium", "large"]).nullable() }),
  ]),
});
export type PickStep = z.infer<typeof pickStepSchema>;

export type PickCard = {
  key: string;
  /** Only for one that isn't a feature. */
  kind?: string;
  number: number;
  title: string;
  url: string;
  size: Size | null;
  /** Null in the Backlog. The member can be INSTRUCTOR. */
  spot: { member: string | null; week: number } | null;
  /** Others on the team that GitHub has on it. */
  with: string[];
  /** It's in the Backlog, and still has the label for live coding. */
  live: boolean;
  /** The sprint it's left from. */
  left: number | null;
  /** Something here isn't on GitHub yet. */
  changed: boolean;
  /** Everything is, except that whoever has it can't be assigned there. */
  noAccount: boolean;
};
export type PickPage = {
  teamId: string;
  sprint: number;
  weeks: Week[];
  members: { id: string; name: string; you: boolean }[];
  /** The team can give an issue to the instructor of its class. */
  canLive: boolean;
  cards: PickCard[];
  /** By person. */
  points: Record<string, number>;
  /** Issues of this sprint that are done already. */
  done: number;
  publishing: BoardPage["publishing"];
};

/** What this puts on GitHub: the week, the person and the size of issues that are there. Everything else stays on the board. */
export const onlyPicks = (board: Board): Board => ({
  ...board,
  drafts: [],
  suggestions: [],
  changes: Object.fromEntries(Object.entries(board.changes).flatMap(([key, { size, place, close }]) => (close || (size === undefined && place === undefined) ? [] : [[key, { ...(size !== undefined && { size }), ...(place !== undefined && { place }) }]]))),
});

/** All that's left of a change is someone without a GitHub account, so there's nothing to send. */
const onlyName = (key: string, { size, place }: Board["changes"][string], facts: Facts): boolean => {
  const issue = facts.issues.find((one) => one.key === key);
  const [spot, there] = [place === undefined ? null : spotOf(place), issue ? spotOf(placeOnGitHub(issue, facts)) : null];
  return size === undefined && spot !== null && there !== null && there.member === null && spot.week === there.week && facts.members.some(({ id: one, gitHubIds }) => one === spot.member && gitHubIds.length === 0);
};
/** The picks that GitHub can take. */
export function picksToSend(board: Board, facts: Facts): Board {
  const picks = onlyPicks(board);
  return { ...picks, changes: Object.fromEntries(Object.entries(picks.changes).filter(([key, change]) => !onlyName(key, change, facts))) };
}

export function pickOf(before: Board, facts: Facts): Pick<PickPage, "canLive" | "cards" | "points" | "done"> {
  const all = settle(before, facts);
  const board = onlyPicks(all);
  const sends = picksToSend(all, facts).changes;
  const view = viewOf(board, facts);
  const kinds = new Map(facts.issues.map(({ key, kind }) => [key, kind]));
  // One that the team closes in Brainstorm isn't work for this sprint.
  const closes = new Set(Object.entries(all.changes).flatMap(([key, { close }]) => (close ? [key] : [])));
  const cards = view.cards.filter(({ key }) => !closes.has(key));
  const points: PickPage["points"] = {};
  for (const { place, size } of cards) { const member = spotOf(place)?.member; if (member && member !== INSTRUCTOR) points[member] = (points[member] ?? 0) + pointsOf(size); }
  return {
    canLive: facts.canLive === true,
    cards: cards.flatMap(({ key, number, title, url, size, place, with: others, carried, live }) => (number === null || url === null ? [] : [{ key, ...(kinds.get(key) && { kind: kinds.get(key)! }), number, title, url, size, spot: spotOf(place), with: others, live, left: carried, changed: sends[key] !== undefined, noAccount: board.changes[key] !== undefined && sends[key] === undefined }])),
    points,
    done: view.done,
  };
}

/** Where a ticked issue goes: the first of these weeks whose class is still to come. */
export const firstWeek = (weeks: readonly Week[], now: Date): number => (weeks.find(({ due }) => new Date(due) > now) ?? weeks.at(-1)!).week;

/** The step on the board. One that's left from an earlier sprint goes back to where it was when it's unticked, so nothing about it goes to GitHub. One from live coding goes to the Backlog, because its label has to go. */
export function toStep(step: PickStep["step"], facts: Facts): Step {
  const issue = step.is === "move" && step.place === "backlog" ? facts.issues.find(({ key }) => key === step.card) : undefined;
  return step.is === "move" && issue && !isWithInstructor(issue, facts) && placeOnGitHub(issue, facts) === null ? { ...step, place: null } : step;
}
