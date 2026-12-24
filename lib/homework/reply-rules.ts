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

/** Saying what they tried opens the next hint too. "ok" doesn't say it. */
const WORDS_THAT_SAY_SOMETHING = 4;
export const saysSomething = (text: string) => wordCount(text) >= WORDS_THAT_SAY_SOMETHING;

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

export const MAX_NOTE_WORDS = 35;
export const MAX_QUOTE_CHARS = 160;
/** All four together have to fit in what a browser keeps. */
const MAX_NOTE_CHARS = 600;

// Practice, and nobody's grade. "2 of 5 tests" comes from the page and not from Haiku.
const LETTER_GRADE = /(?<!\w)[A-DF][+-](?![\w+])|\bgrades?\b[^.!?]{0,20}\b[A-F]\b|\b(give|giving|get|got|earn|earned|earns|deserve|deserves)\b[^.!?]{0,20}\b(a|an) [A-F]\b(?!-)/;
const GRADE = /\b(scor(e|es|ed|ing)|grad(e|es|ed|ing)|rat(ing|ed)|hir(e|ed|ing)|junior|senior|FE ?[1-4])\b|\b\d+\s*(\/|out of)\s*\d+\b|\d\s*%/i;
const VERDICT = /\byour (solution|answer|code|work|design|query)( \w+)? (is|are|isn['’]t|looks) (\w+ )?(correct|right|wrong|incorrect|perfect|flawless)\b/i;
// Fluent speakers write "sorry" too. It says nothing about how well someone explains.
const HOW_THEY_SOUND = /\b(gramma\w*|spell\w*|typos?|accent|pronunciation|english|fluen\w*|confiden\w*|nervous\w*|hesita\w*|apolog\w*|polite\w*|tone|native)\b/i;

// The page counts the tests. Haiku could get it wrong.
const TEST_RESULT = /\btests?\b[^.?!]{0,20}\b(pass|fail)(es|ed|ing)?\b|\b(pass|fail)(es|ed|ing)?\b[^.?!]{0,20}\btests?\b/i;

/** The quote as they wrote it, spaces and all, or null when it isn't theirs. Only a new line becomes a space. */
export function findQuote(quote: string, theirs: readonly string[]): string | null {
  if (quote.trim().length < 2) return null;
  const words = quote.trim().split(/\s+/).map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const pattern = new RegExp(words.join("\\s+"));
  for (const text of theirs) {
    const found = pattern.exec(text)?.[0];
    if (found) return found.replace(/\s*\n\s*/g, " ");
  }
  return null;
}

/** What is wrong with something Haiku says about them. It helps them practice, and it's never a grade. */
export const noteProblems = (note: string, neverSay: readonly string[], maxWords: number): string[] => [
  ...common(note, neverSay, maxWords),
  ...(note.length > MAX_NOTE_CHARS ? ["A note is too long."] : []),
  ...(GRADE.test(note) || LETTER_GRADE.test(note) ? ["It grades them."] : []),
  ...(VERDICT.test(note) ? ["It says if the whole solution is right or wrong."] : []),
  ...(HOW_THEY_SOUND.test(note) ? ["It's about their language or how sure they sound."] : []),
];

/** Checks what Haiku says about one part. `theirs` is what the fellow wrote, and each quote has to be in it. */
export function feedbackProblems(part: { keep: { quote: string; note: string }; next: { quote: string; note: string } }, theirs: readonly string[], neverSay: readonly string[]): string[] {
  return [part.keep, part.next].flatMap(({ quote, note }) => [
    ...(findQuote(quote, theirs) === null ? ["A quote isn't what they wrote, word for word."] : []),
    ...(quote.length > MAX_QUOTE_CHARS ? [`A quote is longer than ${MAX_QUOTE_CHARS} characters.`] : []),
    ...noteProblems(note, neverSay, MAX_NOTE_WORDS),
    ...(TEST_RESULT.test(note) ? ["It says how the tests went."] : []),
  ]);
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
