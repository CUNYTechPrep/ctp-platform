// What every hint has to pass before a fellow sees it, whoever wrote it.

export const HINT_TIERS = [1, 2, 3, 4] as const;

/** What each of the four hints is, as the fellow reads it. */
export const HINT_ABOUT = ["A question about what you wrote", "The idea to look at", "A case your work doesn't handle yet", "A small example to work by hand"];
export const MAX_HINT_WORDS = 70;

// "Look-up" and "look up" are the same phrase, and so are extra spaces.
const flatten = (value: string) => value.toLowerCase().replace(/(?<=\p{L})-(?=\p{L})/gu, " ").replace(/\s+/g, " ").trim();

/**
 * The first phrase from the never-say list that the text uses, or null. Any
 * case, whole words, plurals too. Signs count, so "count++" doesn't match "count".
 */
export function saysNever(text: string, neverSay: readonly string[]): string | null {
  const haystack = flatten(text);
  return (
    neverSay.find((phrase) => {
      const needle = flatten(phrase);
      if (needle === "") return false;
      const start = /^[\p{L}\p{N}]/u.test(needle) ? "(?<![\\p{L}\\p{N}])" : "";
      const end = /[\p{L}\p{N}]$/u.test(needle) ? "(?:e?s)?(?![\\p{L}\\p{N}])" : "";
      return new RegExp(`${start}${needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}${end}`, "u").test(haystack);
    }) ?? null
  );
}

// Not every way to write code. The ones a reply from a model falls into.
const CODE = [
  /```|~~~/,
  /^( {4}| {0,3}\t)[ \t]*\S/m,
  /\b(def|function|class)\s+\w+\s*[({:]/,
  /\bcreate\s+table\b/i,
  /=>|;\s*$|\+\+|\+=/m,
  /\b(for|while|if)\s*\(.*\)\s*\{?/,
  /\b(for\s+\w+\s+in\s+\w+|while\s+[^.?!\n]+|if\s+[^.?!\n]+|else)\s*:\s*$/m,
  /\breturn\s+\w+[[(.]/,
  /^\s*return(\s+(-?\d\S*|["'`[{(].*|\w+))?\s*;?\s*$/im,
  /\w+\s*=\s*[\w[{("']/,
];
export const looksLikeCode = (text: string) => CODE.some((pattern) => pattern.test(text));

/** What is wrong with a hint, as sentences. Empty when it is fine. */
export function hintProblems(text: string, neverSay: readonly string[]): string[] {
  const problems: string[] = [];
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  if (words === 0) return ["It's empty."];
  if (/```|~~~|^( {4}| {0,3}\t)[ \t]*\S/m.test(text)) problems.push("It has a code block.");
  if (words > MAX_HINT_WORDS) problems.push(`It has ${words} words, and ${MAX_HINT_WORDS} is the most.`);
  if (!text.includes("?")) problems.push("It has no question in it.");
  const said = saysNever(text, neverSay);
  if (said) problems.push(`It says "${said}", which is on the never-say list.`);
  return problems;
}
