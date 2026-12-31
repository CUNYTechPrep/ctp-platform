// One new issue for a team's Backlog, from a form of our own (docs/brainstorm.md). It goes to GitHub with the list, the checks and the limits of Publish,
// and never is on a board. Pure.

import { z } from "zod";

import { EMPTY, issueWords, type Board, type CardLink } from "./board";

const id = z.string().min(1).max(64);
export const newIssueSchema = z.strictObject({
  teamId: id,
  ...issueWords,
  /** Issues that have to be done first: GitHub's number of the repo, and the issue's own. */
  waitsFor: z.array(z.string().regex(/^[\w-]{1,60}#\d{1,9}$/)).max(5),
});
export type NewIssue = z.infer<typeof newIssueSchema>;

/** No board has a card with this number, so nothing on one is ever taken for this issue. */
const CARD = 0;
/** As a card in the Backlog, for the list. */
export const boardOf = ({ title, done, size, type, waitsFor }: NewIssue): Board => ({ ...EMPTY, drafts: [{ id: CARD, title, done, size, type, place: "backlog", blockedBy: [...new Set(waitsFor)], rev: 1 }] });

export type NewIssuePage = { teamId: string; team: string; /** GitHub's own form, for what this one doesn't take. */ form: string; /** Open issues that it can wait for, also of the other teams of its app. */ others: CardLink[] };
