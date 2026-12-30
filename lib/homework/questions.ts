// A set of questions: a quiz in class, or homework like interview questions. Each question is answered by picking
// or with code. No server code, so the page can use it. The right answers are never in here: question-keys.ts has them.

import { z } from "zod";

import { RUNNER_LANGUAGES, type RunnerLanguage, type RunnerTest } from "../runner/protocol";

/** `prompt` and the options are markdown. `several` is whether more than one is right, which the page says. */
export type ChoiceQuestion = { type: "choice"; prompt: string; options: string[]; several: boolean };
/** In one language or in both. */
export type CodeQuestion = { type: "code"; prompt: string; starters: Partial<Record<RunnerLanguage, { functionName: string; code: string }>>; params: string[]; tests: RunnerTest[] };
export type Question = ChoiceQuestion | CodeQuestion;

/** The right answer to one question, and why. `right` counts the options from 0. */
export type KeyPart = { right: number[] | null; solution: Partial<Record<RunnerLanguage, string>> | null; why: string | null };

export const MAX_QUESTIONS = 60;
export const MAX_OPTIONS = 8;
export const MAX_QUESTION_CHARS = 6_000;
/** For one question in one language. */
export const MAX_REPLY_CODE_CHARS = 10_000;

const number = z.string().regex(/^[1-9]\d?$/);
const code = z.string().max(MAX_REPLY_CODE_CHARS, "One of your code answers is longer than the 10,000 characters that fit.");
const replySchema = z
  .object({
    /** The options they picked, counted from 0. */
    picked: z.array(z.number().int().min(0).max(MAX_OPTIONS - 1)).max(MAX_OPTIONS).optional(),
    language: z.enum(RUNNER_LANGUAGES).optional(),
    code: z.object({ typescript: code.optional(), python: code.optional() }).strict().optional(),
  })
  .strict();

/** What a fellow answered, by the number of the question, from 1. */
export const repliesSchema = z.record(number, replySchema);
export type Reply = z.infer<typeof replySchema>;
export type Replies = z.infer<typeof repliesSchema>;

/** What's in the database, which only our own code writes. */
export const toQuestions = (value: unknown): Question[] => (Array.isArray(value) ? (value as Question[]) : []);
export const toReplies = (value: unknown): Replies => repliesSchema.safeParse(value ?? {}).data ?? {};

/** The questions that changed go over the ones that were there. */
export const mergeReplies = (before: Replies, changed: Replies): Replies => ({ ...before, ...changed });

/** Whether every reply is for a question that's there, and is the kind of answer it takes. */
export function fitsQuestions(replies: Replies, questions: readonly Question[]): boolean {
  return Object.entries(replies).every(([name, { picked, language, code: written }]) => {
    const question = questions[Number(name) - 1];
    if (!question) return false;
    if (question.type === "code") return picked === undefined && [...(language ? [language] : []), ...(Object.keys(written ?? {}) as RunnerLanguage[])].every((each) => question.starters[each] !== undefined);
    return language === undefined && written === undefined && (picked ?? []).every((each) => each < question.options.length) && new Set(picked).size === (picked ?? []).length && (question.several || (picked ?? []).length <= 1);
  });
}

const squeeze = (text: string) => text.replace(/\s+/g, "");

export const languagesOf = ({ starters }: CodeQuestion): RunnerLanguage[] => RUNNER_LANGUAGES.filter((language) => starters[language] !== undefined);
export const languageOf = (question: CodeQuestion, reply: Reply | undefined): RunnerLanguage => (reply?.language && question.starters[reply.language] ? reply.language : languagesOf(question)[0]!);

/** Something of their own: a pick, or code that isn't the code they started with. */
export function isAnswered(question: Question, reply: Reply | undefined): boolean {
  if (!reply) return false;
  if (question.type === "choice") return (reply.picked ?? []).length > 0;
  const language = languageOf(question, reply);
  const own = squeeze(reply.code?.[language] ?? "");
  return own !== "" && own !== squeeze(question.starters[language]!.code);
}

export const answeredCount = (questions: readonly Question[], replies: Replies) => questions.filter((question, index) => isAnswered(question, replies[String(index + 1)])).length;

/** The numbers of the ones that surely have no answer. Code in the language they aren't in now still counts as one here, because it's saved too. */
export const unanswered = (questions: readonly Question[], replies: Replies): number[] =>
  questions.flatMap((question, index) => {
    const reply = replies[String(index + 1)];
    const answered = question.type === "choice" ? isAnswered(question, reply) : languagesOf(question).some((language) => isAnswered(question, reply && { ...reply, language }));
    return answered ? [] : [index + 1];
  });

/** Null for code, which the platform never runs, and so can't mark. */
export function isRight(question: Question, reply: Reply | undefined, key: KeyPart | undefined): boolean | null {
  if (question.type === "code" || !key?.right) return null;
  const picked = reply?.picked ?? [];
  return picked.length === key.right.length && key.right.every((option) => picked.includes(option));
}

/** `of` counts the questions that are answered by picking. `code` counts the others. */
export type Score = { right: number; of: number; code: number; codeAnswered: number };
export function scoreOf(questions: readonly Question[], replies: Replies, key: readonly KeyPart[]): Score {
  const each = questions.map((question, index) => ({ question, reply: replies[String(index + 1)], part: key[index] }));
  const code = each.filter(({ question }) => question.type === "code");
  return {
    right: each.filter(({ question, reply, part }) => isRight(question, reply, part) === true).length,
    of: each.length - code.length,
    code: code.length,
    codeAnswered: code.filter(({ question, reply }) => isAnswered(question, reply)).length,
  };
}


/** "7 of 10 right. The 2 questions with code aren't counted." */
export function scoreInWords({ right, of, code }: Score): string {
  const picked = of > 0 ? `${right} of ${of} right.` : "";
  const rest = code === 0 ? "" : of === 0 ? "Code isn't scored here." : code === 1 ? "The question with code isn't counted." : `The ${code} questions with code aren't counted.`;
  return [picked, rest].filter(Boolean).join(" ");
}
