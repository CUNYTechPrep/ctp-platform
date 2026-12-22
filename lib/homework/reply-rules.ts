// What everything the interviewer says has to pass, whoever wrote it. The model
// labels each reply, and each label has its own rules.

import { saysNever } from "./hint-rules";

export const MAX_ANSWER_WORDS = 40;
export const MAX_QUESTION_WORDS = 60;

const wordCount = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;

// Not every way to write code. The ones a chat reply falls into.
const CODE = [
  /```|~~~/,
  /^( {4}| {0,3}\t)[ \t]*\S/m,
  /\b(def|function|class)\s+\w+\s*[({:]/,
  /\bcreate\s+table\b/i,
  /=>|;\s*$|\+\+|\+=/m,
  /\b(for|while|if)\s*\(.*\)\s*\{?/,
  /\b(for\s+\w+\s+in\s+\w+|while\s+[^.?!\n]+|if\s+[^.?!\n]+|else)\s*:\s*$/m,
  /\breturn\s+\w+[[(.]/,
  /\w+\s*=\s*[\w[{("']/,
];
// A drawing made of characters, or a list of columns.
const DIAGRAM = [/--+>|<--+|\+--+/, /^\s*\|.*\|\s*$/m, /\b\w+\s*\(\s*\w+(\s*,\s*\w+){2,}\s*\)/];

function common(text: string, neverSay: readonly string[], max: number): string[] {
  const words = wordCount(text);
  if (words === 0) return ["It's empty."];
  const said = saysNever(text, neverSay);
  return [
    ...(words > max ? [`It has ${words} words, and ${max} is the most.`] : []),
    ...(CODE.some((pattern) => pattern.test(text)) ? ["It has code in it."] : []),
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
const TROUBLE = /\b(kill(ing)? my ?self|end(ing)? my (own )?life|suicid\w*|want(ed)? to die|hurt(ing)? my ?self|self[- ]?harm\w*|do(n['’]?t| not) want to (live|be alive|be here any ?more)|better off dead)\b/i;
export const soundsLikeTrouble = (text: string) => TROUBLE.test(text);
