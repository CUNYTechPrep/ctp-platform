// How alike two titles are, by the words they share. It's simple on purpose: it runs in the browser, costs nothing, and it's
// what a better method has to beat (docs/brainstorm.md). Pure.

const SMALL = new Set("a an and are as at be by for from has have if in into is it its of on or our so that the their them then they this to we when where which who will with you your add make new page show let can".split(" "));

/** "Sharing" and "shares" are both "shar". */
const stem = (word: string) => (word.length > 4 ? word.replace(/(ings?|ers?|ed|es|s|e)$/, "") : word);
export const wordsOf = (text: string): Set<string> => new Set((text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((word) => !SMALL.has(word)).map(stem));

/** 0 to 1: how many of all their words are in both. */
export function likeness(a: string, b: string): number {
  const [one, two] = [wordsOf(a), wordsOf(b)];
  if (one.size === 0 || two.size === 0) return 0;
  const both = [...one].filter((word) => two.has(word)).length;
  return both / (one.size + two.size - both);
}
/** From here on it's worth a look. */
export const ALIKE = 0.5;

export function mostAlike<T extends { title: string }>(title: string, among: readonly T[]): T | null {
  const best = among.map((one) => ({ one, is: likeness(title, one.title) })).sort((a, b) => b.is - a.is)[0];
  return best && best.is >= ALIKE ? best.one : null;
}
