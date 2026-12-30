// Brainstorm's shapes and limits, for the page and the server (docs/brainstorm.md). Pure.

import { z } from "zod";

/** Answers of the AI for a whole team, from midnight to midnight in New York. */
export const ASKS_A_DAY = 30;
export const MAX_MESSAGE = 2_000;
export const MAX_TITLE = 200;
export const MAX_DONE = 800;
/** What the page sends along of a session. What's older stays on the page, and the AI doesn't get it. */
export const MESSAGES_SENT = 20;
/** Drafts on the page. */
export const MAX_DRAFTS = 20;
export const LABELS = ["type: feature", "type: bug", "type: chore", "type: docs"] as const;

const id = z.string().min(1).max(64);
/** A session lives in the browser, so each question brings it. The last message is the one to answer. */
export const askSchema = z.strictObject({
  teamId: id,
  messages: z
    .array(z.strictObject({ fromAi: z.boolean(), text: z.string().trim().min(1, "Write something first.").max(MAX_MESSAGE, `A message can have up to ${MAX_MESSAGE} characters.`) }))
    .min(1, "Write something first.")
    .max(MESSAGES_SENT)
    .refine((messages) => messages.at(-1)?.fromAi === false, "Write something first."),
  /** The titles of the drafts on the page, so the AI doesn't write one again. */
  drafts: z.array(z.string().trim().min(1).max(MAX_TITLE)).max(MAX_DRAFTS),
});
export type Asked = z.infer<typeof askSchema>;
export type Said = Asked["messages"][number];

/** An issue as the page shows it. `team` is another team's name. */
export type Issue = { /** GitHub's number of the repo, # and the number of the issue. */ key: string; number: number; title: string; url: string; team: string | null; open: boolean };
export type DraftIssue = { title: string; /** What has to be true, one thing on each line. */ done: string; week: number | null; labels: string[]; blockedBy: Issue[] };
export type Week = { week: number; due: string };
export type Brainstorm = {
  id: string;
  name: string;
  northStar: string;
  /** Where a draft opens. Null without a repo. */
  repoUrl: string | null;
  /** Its repo has CTP's GitHub app, so there's a list of issues. */
  hasIssues: boolean;
  issues: Issue[];
  /** The team's own labels in a repo it shares. */
  labels: string[];
  /** The classes that are still ahead. */
  weeks: Week[];
  /** Answers that are left today. Null where there's no AI. */
  left: number | null;
  /** The teams of its shared project, whose issue titles the AI gets too. */
  shares: string[];
};
export type Reply =
  | { ai: "answered"; say: string; drafts: DraftIssue[]; /** How many the AI wrote that are like one on the page or an open issue. */ leftOut: number; left: number }
  | { ai: "no answer" | "out" | "off"; left: number | null }
  /** Someone who wrote it may need a person. Words we know never go to the AI, and it says when it notices something itself. */
  | { ai: "help"; help: string };
