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
  for (const text of theirs) {
    const found = whereQuote(quote, text);
    if (found) return found.said;
  }
  return null;
}

/** The same in one text, and where it is there. `whole` is for whole words only, so "no" isn't in "know". */
export function whereQuote(quote: string, text: string, whole = false): { said: string; start: number; end: number } | null {
  if (quote.trim().length < 2) return null;
  const words = quote.trim().split(/\s+/).map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const [before, after] = whole ? [/^\w/.test(quote.trim()) ? "(?<!\\w)" : "", /\w$/.test(quote.trim()) ? "(?!\\w)" : ""] : ["", ""];
  const found = new RegExp(before + words.join("\\s+") + after).exec(text);
  return found && { said: found[0].replace(/\s*\n\s*/g, " "), start: found.index, end: found.index + found[0].length };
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
    ...(findQuote(quote, theirs) === null ? [`"${quote.slice(0, MAX_QUOTE_CHARS)}" isn't what they wrote, word for word.`] : []),
    ...(quote.length > MAX_QUOTE_CHARS ? [`A quote is longer than ${MAX_QUOTE_CHARS} characters.`] : []),
    ...noteProblems(note, neverSay, MAX_NOTE_WORDS),
    ...(TEST_RESULT.test(note) ? ["It says how the tests went."] : []),
  ]);
}

export const closingProblems = (text: string, neverSay: readonly string[]) => replyProblems("CLOSING", text, neverSay);

/** The list without what the fellow said first. Not using their own word back would only be strange. */
export const stillUnsaid = (neverSay: readonly string[], theirWords: string) => neverSay.filter((phrase) => saysNever(theirWords, [phrase]) === null);

// Checked before anything is saved or sent. Wide on purpose: a wrong guess costs a kind sentence.
// The text is made plain first (small letters, no apostrophes, one space), so these only need one spelling.
const WANT = String.raw`(?:want(?:ed)?(?: to| 2)?|wanna|wana|wanted to|gonna|going to|about to|ready to|need to|have to|might|should|could|will|ill|just|rather|trying to|tried to|plan(?:ning)? to|thinking (?:about|of)|think (?:about|of)|thought (?:about|of))`;
const HARDLY = String.raw`(?: (?:just|really|kinda|kind of|sorta|literally|honestly|actually|so|fucking|like|even|be))*`;
const NOT_WANT = String.raw`(?:dont|do not|didnt|no longer|never|not)${HARDLY} (?:want(?:ed)? to|wanna|wana|feel like)`;
const PERSON = String.raw`(?:someone|somebody|he|she|they|(?:my|our|her|his|their) (?:\w+ )?\w+)`;
const TROUBLE = [
  /\b(?:kill(?:ing|ed)? (?:my ?self|me now|me please)|(?:end|ending|take|taking) my (?:own )?life|suicid\w*|(?:want(?:ed)? to|wanna|wana|want 2) die+|(?:hurt|hurting|harm|harming|unalive|unaliving) my ?self|self ?harm\w*|better off dead|better off (?:without me|if i (?:was|were) (?:dead|gone)))\b/,
  // "Cut myself off" and "cut myself some slack" are something else.
  /\bcut(?:ting)? my ?self\b(?! (?:off|out|some slack|a break|short)\b)/,
  new RegExp(String.raw`\b(?:i|im|id|ive)\b${HARDLY} ${WANT}${HARDLY} (?:die+|dying|be dead(?! (?:wrong|sure|certain|simple|easy|set|slow|last|code|locked)\b)|kms|stop existing|disappear forever|(?:end|ending) it all|off myself|overdos(?:e|ing)|jump(?:ing)? off (?:a|the) (?:\w+ )?(?:bridge|roof|building|balcony))\b`),
  // "Id" is also "I'd", and "the id might not exist" and "index i might not exist" are about their code.
  new RegExp(String.raw`\b(?:i${HARDLY} (?:(?:want(?:ed)? to|wanna|wana|rather|should)${HARDLY} not|shouldnt)|id${HARDLY} (?:want(?:ed)? to|wanna|wana|rather)${HARDLY} not) exist\b`),
  new RegExp(String.raw`\b${NOT_WANT}${HARDLY} (?:live(?! (?:reload|update|preview))|living|alive|exist|existing|wake up(?! (?:the|a|an|every|each|all|any|another) (?!(?:single )?(?:day|morning|time)\b|more\b(?! (?:\w+ )?(?:threads?|workers?|process(?:es)?|servers?|jobs?|tasks?|machines?|containers?)\b)))|(?:be |being )?(?:alive|here) ?(?:any ?more)?(?= ?(?:[.,!?;]|$))|be alive|being alive|be here any ?more|being here any ?more|go on (?:any ?more|living|like this))\b`),
  /\bi ?(?:cant|can not|cannot) (?:go on|keep (?:going|living)|live) (?:any ?more|like this)\b/,
  /\bwish i (?:was|were|wasnt|werent|had never been|was never|were never|hadnt been|didnt)(?: \w+)? ?(?:dead|alive|born|exist|wake up)\b/,
  /\b(?:no (?:reason|point) (?:to|in|for me to) (?:live(?! (?:reload|update|preview))|living|be alive|being alive|(?:go|going) on(?= (?:any ?more|living|like this)\b| ?(?:[.,!?;]|$)))|nothing (?:left )?to live for|(?:tired|sick) of (?:living|being alive|life)|hate (?:being alive|living)|(?:life|living) (?:isnt|is not) worth)\b/,
  /\bi(?:ve)? (?:just |already )?(?:took|taken|swallowed) (?:too many|a (?:bunch|lot|bottle) of|all (?:of )?(?:my|the)) (?:\w+ )?(?:pills|meds|medication|tylenol|advil)\b/,
  // "In danger of going out of bounds" is about their code. "Of being hurt" isn't.
  /\b(?:im|i am|were|we are) (?:\w+ )?in (?:\w+ )?danger\b(?! of\b(?! (?:being |getting |be )?(?:\w+ )?(?:kill|hurt|attack|beat|abus|harm|shot|stab|raped|dying|losing my life)))/,
  /\b(?:im not|i am not|i (?:dont|do not) feel|ive never felt) safe\b|\b(?:im|i am|i feel) unsafe\b/,
  /\b(?:scared|afraid|terrified) (?:to (?:go|be) (?:back )?home|of (?:him|my (?:dad|father|mom|mother|stepdad|stepmom|parents?|brother|uncle|boyfriend|girlfriend|husband|wife|partner|ex|roommate)))\b(?! (?:component|node|element|class|div|function|process|state|table|container|row|folder|directory|scope)s?\b)/,
  new RegExp(String.raw`\b${PERSON}(?:s|re| is| are| keeps?| will|ll)? (?:(?:going|trying|wants?|threaten(?:s|ed|ing)?|gonna)(?: to)? (?:hurt|kill)|hurting|hitting|beating|choking|abusing|threatening|stalking) (?:me|us)\b(?! (?:up|to it)\b)`),
  // "Hit me up", "beat me to it" and "beats me at every game" are something else, and so is a bug that hits them.
  new RegExp(String.raw`\b(?:someone|somebody|he|she|they|my (?:\w+ )?(?:dad|father|mom|mother|stepdad|stepmom|parents?|brother|sister|uncle|boyfriend|girlfriend|husband|wife|partner|ex|roommate|boss))(?: \w+)? (?:hits?|beats?|chokes?|choked|abuses?|abused|rapes?|raped|assaulted|molested|stalks) me\b(?! (?:up|to it|to the (?:answer|solution|fix|punch)|at (?:it|this|chess)\b|(?<=\bbeats? me )at (?!(?:least|night|home|school|work|times|random|dinner|parties)\b)|with (?:a|an|the|some|another) (?:\w+ )?(?:question|idea|hint|link|bug|problem|comment|review|message|suggestion)s?)\b)`),
  /\b(?:i was|ive been|i got|im being|i am being|im getting|i keep getting) (?:\w+ )?(?:raped|molested|assaulted|abused|stalked|beaten(?: up)?)\b/,
];
/** Apostrophes, however they're typed. The last few can't be seen. */
const APOSTROPHES = /['’‘`´ʼ′\u00ad\u200b-\u200d\u2060\ufeff]/g;
const plain = (text: string) =>
  text
    // Before NFKC, which makes a space out of some, and after it, because it makes wide ones plain.
    .replace(APOSTROPHES, "")
    .normalize("NFKC")
    .replace(APOSTROPHES, "")
    .toLowerCase()
    .replace(/[\s_*\p{Pd}]+/gu, " ")
    .trim();
export function soundsLikeTrouble(text: string): boolean {
  const said = plain(text);
  return TROUBLE.some((pattern) => pattern.test(said));
}
