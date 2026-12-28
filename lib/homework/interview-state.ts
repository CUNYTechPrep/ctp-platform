// What the chat looks like from the page. No server code, so the page can use it.

import type { ChatKind } from "../../generated/prisma/enums";
import type { HintBlock } from "./hints";
import type { DrawMessage } from "./kept-draw-chat";
import type { TestRun } from "./test-run";
import type { SeenWork } from "./work-changes";

export type ChatLine = { position: number; kind: ChatKind; text: string; /** For a hint: 1 to 4. */ tier: number | null; /** What came of a message that said what to draw. Only their browser has it, with the reply it goes under. */ drawn?: DrawnHere; /** On a line of theirs: what changed in their work since the one before it, in words. */ changed?: string[]; /** Their work at that line. Only on the last one, to find the next changes. */ seen?: SeenWork };

/** `drawing` is which of their drawings, from 0. Null once they removed it. */
export type DrawnHere = Pick<DrawMessage, "answer" | "state" | "type" | "system"> & { drawing: number | null };

/** When a message is about one of a few diagrams, and nobody can tell which. */
export const WHICH_DIAGRAM = "Which diagram do you mean? Say its number or its title.";
/** The reply to a message that only says what to draw. The changes come under it. */
export const WILL_DRAW = "Here's what I made of that.";

/** The words of one line, sent back by the browser. The platform doesn't keep them. */
export type KeptWords = Pick<ChatLine, "position" | "text" | "changed">;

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
  done: "empty" | /** One of its closing questions waits for their answer, and what follows comes by itself. */ "answer" | "finished" | null;
  /** Turned in and past due. */
  closed: boolean;
};

export const MAX_MESSAGE_CHARS = 1_000;
export const MESSAGES_A_PROBLEM = 30;
export const CLOSING_QUESTIONS = 2;
export const MESSAGES_A_DAY = 60;
/** More lines than a chat can have, and longer than any reply. */
export const MAX_KEPT_LINES = 200;
export const MAX_KEPT_CHARS = 4_000;
export const MAX_NOT_PUT_IN = 30;
export const MAX_NOT_PUT_IN_CHARS = 500;

export const isTheirs = (kind: ChatKind) => kind === "MESSAGE" || kind === "STUCK" || kind === "DONE";

/** Goes at the top of the chat. */
export const INTERVIEWER_NOTE = "I'm AI, and I can be wrong. This isn't graded, and the platform shares nothing you say here with CTP staff or anyone else.";

// The interviewer gave feedback once. A browser may still have some, so it still shows, with what goes with it.
const FEEDBACK_NOTE = "It's practice, it isn't part of any grade, and the platform doesn't show it to anyone else. It has no bearing on the FE ladder.";
/** How the feedback started that was written already, for when AI had none. */
export const WRITTEN_FEEDBACK = "I can't read it right now, so read it the way an interviewer would.";
export const feedbackNote = (feedback: string) => `${feedback.includes(WRITTEN_FEEDBACK) ? "No AI wrote this. These are questions to ask yourself." : "AI wrote this, and it can be wrong."} ${FEEDBACK_NOTE}`;

/** What the fellow can do. */
export type Say = { /** What changed in their work since their last line. */ changed?: string[]; /** How the tests went for the code they have now, by their browser. */ testRun?: TestRun } & ({ action: "message"; text: string; /** Changes they were shown last and didn't put in, in words. */ notPutIn?: string[]; /** Which of their diagrams they have open, from 1. */ openDiagram?: number } | { action: "stuck" } | { action: "done" });
