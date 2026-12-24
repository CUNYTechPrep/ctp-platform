// What everything the interviewer says has to pass, whoever wrote it. The model
// labels each reply, and each label has its own rules.

import { looksLikeCode, saysNever } from "./hint-rules";
import { MAX_KEPT_CHARS } from "./interview-state";

export const MAX_ANSWER_WORDS = 40;
export const MAX_QUESTION_WORDS = 60;

const wordCount = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;

// A drawing made of characters, or a list of columns.
const DIAGRAM = [/--+>|<--+|\+--+/, /^\s*\|.*\|\s*$/m, /\b\w+\s*\(\s*\w+(\s*,\s*\w+){2,}\s*\)/];

function common(text: string, neverSay: readonly string[], max: number): string[] {
  const words = wordCount(text);
  if (words === 0) return ["It's empty."];
  const said = saysNever(text, neverSay);
  return [
    // A browser doesn't keep a longer line, and one word can be very long.
    ...(text.length > MAX_KEPT_CHARS ? ["It's too long."] : []),
    ...(words > max ? [`It has ${words} words, and ${max} is the most.`] : []),
    ...(looksLikeCode(text) ? ["It has code in it."] : []),
    ...(DIAGRAM.some((pattern) => pattern.test(text)) ? ["It has a diagram or a table in it."] : []),
    ...(said ? [`It says "${said}", which is on the never-say list.`] : []),
  ];
}

const asks = (text: string) => (text.includes("?") ? [] : ["It has no question in it."]);

export type ReplyKind = "ANSWER" | "QUESTION" | "CLOSING";

/** What is wrong with a reply, as sentences. Empty when it is fine. */
export function replyProblems(kind: ReplyKind, text: string, neverSay: readonly string[]): string[] {
  return kind === "ANSWER" ? common(text, neverSay, MAX_ANSWER_WORDS) : [...common(text, neverSay, MAX_QUESTION_WORDS), ...asks(text)];
}

// A fact can name the values fellows see, such as `null`, so it isn't searched for code.
export function factProblems({ question, answer }: { question: string; answer: string }, neverSay: readonly string[]): string[] {
  const words = wordCount(answer);
  const said = saysNever(`${question} ${answer}`, neverSay);
  return [
    ...(words > MAX_ANSWER_WORDS ? [`It has ${words} words, and ${MAX_ANSWER_WORDS} is the most.`] : []),
    ...asks(question),
    ...(said ? [`It says "${said}", which is on the never-say list.`] : []),
  ];
}

export const closingProblems = (text: string, neverSay: readonly string[]) => replyProblems("CLOSING", text, neverSay);

/** The list without what the fellow said first. Not using their own word back would only be strange. */
export const stillUnsaid = (neverSay: readonly string[], theirWords: string) => neverSay.filter((phrase) => saysNever(theirWords, [phrase]) === null);

// Checked before anything is saved or sent. Wide on purpose: a wrong guess costs a kind sentence.
const TROUBLE = [
  /\b(kill(ing)? my ?self|end(ing)? my (own )?life|suicid\w*|want(ed)? to die|hurt(ing)? my ?self|self[- ]?harm\w*|do(n['’]?t| not) want to (live|be alive|be here any ?more)|better off dead)\b/i,
  // "In danger of going out of bounds" is about their code. "Of being hurt" isn't.
  /\b(i['’]?m|i am|we['’]?re|we are) (\w+ )?in (\w+ )?danger\b(?! of\b(?! (being |getting |be )?(\w+ )?(kill|hurt|attack|beat|abus|harm|shot|stab|raped|dying|losing my life)))/i,
  /\b(i['’]?m not|i am not|i do(n['’]?t| not) feel) safe\b/i,
  /\b(someone|somebody|he|she|they)(['’]s|['’]re| is| are) ((going|trying) to (hurt|kill)|hurting|threatening) (me|us)\b/i,
];
export const soundsLikeTrouble = (text: string) => TROUBLE.some((pattern) => pattern.test(text));
