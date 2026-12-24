// What the chat looks like from the page. No server code, so the page can use it.

import type { ChatKind } from "../../generated/prisma/enums";
import type { HintBlock } from "./hints";

export type ChatLine = { position: number; kind: ChatKind; text: string; /** For a hint: 1 to 4. */ tier: number | null };

/** The words of one line, sent back by the browser. The platform doesn't keep them. */
export type KeptWords = Pick<ChatLine, "position" | "text">;

export type Interview = {
  /** The hints they've had here, each with their press of the button. The rest of the chat is only in their browser. */
  hints: ChatLine[];
  /** How many messages they've sent on this problem, from any browser. */
  sent: number;
  /** Why they can't type a message now. The buttons still work, with what an instructor wrote. */
  out: "off" | "problem-limit" | "day-limit" | null;
  /** Shown when the interviewer is out. */
  common: { question: string; answer: string }[] | null;
  /** Why "I'm stuck" has nothing new right now. */
  stuck: HintBlock | null;
  /** Why "I'm done" has nothing new right now. */
  done: "empty" | "finished" | null;
  /** Turned in and past due. */
  closed: boolean;
};

export const MAX_MESSAGE_CHARS = 1_000;
export const MESSAGES_A_PROBLEM = 30;
export const MESSAGES_A_DAY = 60;
/** More lines than a chat can have, and longer than any reply. */
export const MAX_KEPT_LINES = 200;
export const MAX_KEPT_CHARS = 4_000;

export const isTheirs = (kind: ChatKind) => kind === "MESSAGE" || kind === "STUCK" || kind === "DONE";

/** What the fellow can do. */
export type Say = { action: "message"; text: string } | { action: "stuck" } | { action: "done" };
