// What the chat beside a drawing answers, in words. The page beside the drawing, the file
// and the list on the dashboard all say the same. No server code, so a page can use it.

import type { Drawn } from "./describe-drawing";
import type { DrawMessage } from "./kept-draw-chat";
import { changeToText } from "./table-changes";

export const LEFT_OUT = "Something came back that you didn't say, so it's left out. If a name is missing, type it the way you want it written.";
/** What the chat says about tables, and about a system. */
const TABLE_WORDS = {
  example: "a books table with title and shelf_id. A shelves table with id and room. books.shelf_id points to shelves.id.",
  nothing: "There's nothing to draw in that yet. Say which tables you want and what goes in each one. Working out which ones you need is your part.",
  notYours: "That didn't turn into anything we can draw. Name each table and column the way you want it written. For an arrow, say what points at what, such as books.shelf_id points to shelves.id.",
  cantDraw: "I can't draw all of that. I can draw tables, columns, primary keys, and arrows with a few words on them. Pieces such as a server go in a System diagram, which you can add next to this one. Anything else can go in what you write under your drawing.",
};
const SYSTEM_WORDS: typeof TABLE_WORDS = {
  example: "the browser sends a message to the chat server. The chat server saves the message in a database.",
  nothing: "There's nothing to draw in that yet. Say which pieces your system has and what goes between them. Working out which ones you need is your part.",
  notYours: "That didn't turn into anything we can draw. Name each piece, and say what it does to another one, such as the chat server saves the message in a database.",
  cantDraw: "I can't draw all of that. I can draw the pieces, and arrows with a few words on them. Anything else can go in what you write under your drawing.",
};
export const DONE = { used: "It's in your drawing.", "not-used": "Not used.", undone: "Undone." };

export type DrawWords = typeof TABLE_WORDS;
/** `system` is a diagram with pieces of a system, and not only tables. */
export const drawWords = (system: boolean): DrawWords => (system ? SYSTEM_WORDS : TABLE_WORDS);

/** Why nothing can go in, when there are no changes. */
export const noChanges = ({ cantDraw, leftOut }: Drawn, words: DrawWords) => (cantDraw ? words.cantDraw : leftOut ? words.notYours : words.nothing);

/** A reply and what became of it, for the file. The page shows the same words. `own` is for a message that doesn't say if it was about a system. */
export function replyLines({ answer, state, system }: DrawMessage, own: boolean): string[] {
  const words = drawWords(system ?? own);
  if (answer === null) return ["No answer yet."];
  if ("problem" in answer) return [answer.problem];
  if (answer.changes.length === 0) return [noChanges(answer, words)];
  const note = answer.cantDraw ? words.cantDraw : answer.leftOut ? LEFT_OUT : null;
  return [...answer.changes.map((change) => `- ${changeToText(change)}`), ...(note ? [note] : []), state === "open" ? "Not in your drawing yet." : DONE[state]];
}
