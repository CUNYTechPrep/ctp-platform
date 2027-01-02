// What the page of a board gets, and what it may ask for (docs/brainstorm.md). Pure.

import { z } from "zod";

import { MAX_DONE, MAX_IDEA, MAX_TITLE, stepSchema, type BoardView, type CardLink } from "./board";

/** Answers of the AI for a whole team, from midnight to midnight in New York. */
export const ASKS_A_DAY = 100;
/** The AI only looks at the board by itself while there are more left than this, so the team always has some to ask with. */
export const KEPT_FOR_ASKING = 30;
/** How often a day the AI reads what a team wrote on cards, to see whether someone may need a person. Apart from the answers, so it goes on when those run out. */
export const CHECKS_A_DAY = 100;
/** How long nobody changes the board before the AI looks at it. */
export const PAUSE = 20_000;

const id = z.string().min(1).max(64);
const about = { teamId: id, sprint: z.number().int().min(1).max(20) };
export const changeBoardSchema = z.strictObject({ ...about, step: stepSchema });
export const askSchema = z.strictObject({
  ...about,
  /** Without one, the AI looks at the board as it is. */
  idea: z.string().trim().max(MAX_IDEA, `An idea can have up to ${MAX_IDEA} characters.`),
  /** The question that this answers. */
  answers: z.number().int().optional(),
  /** What they just wrote on a card. Then it's only about whether they may need a person. */
  wrote: z.string().trim().max(MAX_TITLE + MAX_DONE + 1).optional(),
});
/** `byItself`: the page asks, and nobody pressed anything for it. */
export const listSchema = z.strictObject({ ...about, byItself: z.literal(true).optional() });
/** The press says which list, and nothing of what's in it. */
export const pressSchema = z.strictObject({ list: id });
export type AskedBoard = z.infer<typeof askSchema>;

export type Week = { week: number; due: string };
export type BoardPage = BoardView & {
  teamId: string;
  name: string;
  northStar: string;
  sprint: number;
  /** The ones that can still be planned. */
  sprints: number[];
  weeks: Week[];
  members: { id: string; name: string; you: boolean }[];
  /** Null without a repo. */
  repoUrl: string | null;
  /** Its repo has CTP's GitHub app, so its issues are on the board. */
  hasIssues: boolean;
  /** The team can give a card to the instructor of its class. */
  canLive: boolean;
  /** The team's own labels in a repo it shares. */
  labels: string[];
  /** Open issues that a card can wait for, also of the other teams of its app. */
  others: CardLink[];
  shares: string[];
  /** Answers that are left today. Null where there's no AI. */
  left: number | null;
  /** The AI hasn't looked at the board since the last change, and may. */
  unread: boolean;
  /** How many changes of a press of Publish are through. Null while nobody publishes. */
  publishing: { done: number; all: number } | null;
  /** Changes when the board or its issues do. */
  stamp: string;
};
export type BoardAnswer =
  | { is: "board"; page: BoardPage; /** What the AI put on the list. */ added?: number }
  | { is: "same" }
  | { is: "no answer" | "out" | "off" }
  /** Whoever wrote it may need a person. Only they get this. */
  | { is: "help"; help: string };
