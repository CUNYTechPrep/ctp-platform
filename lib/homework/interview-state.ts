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
  /** What "I'm done" gives next: two closing questions, and then feedback. */
  next: "question" | "feedback";
  /** Turned in and past due. */
  closed: boolean;
};

export const MAX_MESSAGE_CHARS = 1_000;
export const MESSAGES_A_PROBLEM = 30;
export const CLOSING_QUESTIONS = 2;
/** They can change their work after the first, and ask again. */
export const FEEDBACK_A_PROBLEM = 3;
export const MESSAGES_A_DAY = 60;
/** More lines than a chat can have, and longer than any reply. */
export const MAX_KEPT_LINES = 200;
export const MAX_KEPT_CHARS = 4_000;

export const isTheirs = (kind: ChatKind) => kind === "MESSAGE" || kind === "STUCK" || kind === "DONE";

/** Goes with every feedback, on the page and in the file they download. */
const FEEDBACK_NOTE = "It's practice, it isn't part of any grade, and nobody else sees it unless you share it. It has no bearing on the FE ladder.";
/** How the feedback starts that's written already, for when AI has none. */
export const WRITTEN_FEEDBACK = "I can't read it right now, so read it the way an interviewer would.";
export const feedbackNote = (feedback: string) => `${feedback.includes(WRITTEN_FEEDBACK) ? "No AI wrote this. These are questions to ask yourself." : "AI wrote this, and it can be wrong."} ${FEEDBACK_NOTE}`;

/** The last time they ran the tests on the code they have now. The tests run in their browser, so it comes from there. */
export type TestsRun = { passed: number; total: number };

/** What the fellow can do. */
export type Say = { action: "message"; text: string } | { action: "stuck" } | { action: "done"; tests: TestsRun | null; /** What the button on their page said. */ next?: Interview["next"] };
