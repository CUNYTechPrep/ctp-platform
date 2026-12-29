// Two follow-up questions on a set of questions that isn't a quiz, once it's
// turned in. interviewer.ts asks them the way it asks the closing questions of an
// interview problem. They're about the code the fellow wrote. The questions that are
// answered by picking stay out of it, and nothing here reads the right answers.

import type { HomeworkKindName } from "./problem-files";
import { isAnswered, languageOf, type CodeQuestion, type Question, type Replies } from "./questions";
import type { StaffNotes } from "./staff-notes";
import { RUNNER_LANGUAGE_LABELS } from "../runner/protocol";

/** For when AI can't ask. They fit any function. */
const WRITTEN = [
  "Pick a function you wrote here. If its input got a thousand times longer, how much more work would it do, and why?",
  "Now the same function. Which input would break it or give back something odd, and how would you find out?",
];

/** What staff wrote for an interview problem. A set of questions has none of it. */
export const FOLLOW_UP_NOTES: StaffNotes = { neverSay: [], hints: [], interview: { facts: [], theirsToDecide: [], closingNote: "", closingQuestions: WRITTEN } };

const withCode = (questions: readonly Question[]) => questions.flatMap((question, index) => (question.type === "code" ? [{ number: index + 1, question }] : []));

export const hasFollowUps = ({ kind, quiz }: { kind: HomeworkKindName; quiz: boolean }, questions: readonly Question[]): boolean => kind === "QUESTIONS" && !quiz && withCode(questions).length > 0;

/** The questions with code, for everyone who has this set. */
export const codeQuestions = (questions: readonly Question[]): string => withCode(questions).map(({ number, question }) => `Question ${number}:\n${question.prompt}`).join("\n\n");

/** The code they wrote, by question. Empty when there's none of their own. */
export function ownCode(questions: readonly Question[], replies: Replies): string {
  const code = (question: CodeQuestion, number: number) => {
    const reply = replies[String(number)];
    const language = languageOf(question, reply);
    return `Question ${number}, in ${RUNNER_LANGUAGE_LABELS[language]}:\n${reply?.code?.[language] ?? ""}`;
  };
  return withCode(questions).filter(({ number, question }) => isAnswered(question, replies[String(number)])).map(({ number, question }) => code(question, number)).join("\n\n");
}
