// Whether a name in a drawing came from the fellow. Which tables and columns
// they need is the exercise, so Haiku can only use names they said.

const FILLER = new Set(["a", "an", "the", "of", "for", "its", "their"]);

const singular = (word: string) => {
  if (word === "ids") return "id";
  if (word.length <= 3) return word;
  if (word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (/(ss|x|ch|sh)es$/.test(word)) return word.slice(0, -2);
  return /[^sui]s$/.test(word) ? word.slice(0, -1) : word;
};

/** One word of something they typed. "owner_id" is two words and one piece, so it doesn't say "id". */
type Word = { word: string; /** Before "pets" became "pet". */ typed: string; starts: boolean; ends: boolean };

/** "ownerId", "owner_id" and "the owner's id" are all owner, id. */
const wordsOf = (text: string): Word[] =>
  text
    .replace(/['’]s\b/g, "")
    .split(/[^\p{L}\p{N}_]+/u)
    .flatMap((piece) =>
      piece
        .replace(/(\p{Ll}|\p{N})(\p{Lu})/gu, "$1 $2")
        .toLowerCase()
        .split(/[\s_]+/)
        .filter((word) => word && !FILLER.has(word))
        .map((word, at, all) => ({ word: singular(word), typed: word, starts: at === 0, ends: at === all.length - 1 })),
    );

/** Answers whether a name is words they typed next to each other. "a pet and an id" doesn't say "pet_id". */
export function saidIn(text: string): (name: string) => boolean {
  const parts = text.split(/[,.;:!?()[\]\n]+/).map(wordsOf);
  // "First and last name" says "first name" too.
  const shared = parts.flatMap((words) => words.flatMap(({ word }, at) => ((word === "and" || word === "or") && at > 0 && at + 2 < words.length ? [[words[at - 1]!, words[at + 2]!]] : [])));
  const all = [...parts, ...shared];
  return (name) => {
    const wanted = wordsOf(name).map(({ word }) => word).join("");
    if (!wanted) return false;
    return all.some((words) =>
      words.some(({ starts }, start) => {
        if (!starts) return false;
        let so = "";
        for (let at = start; at < words.length && so.length < wanted.length; at += 1) {
          so += words[at]!.word;
          if (so === wanted) return words[at]!.ends;
        }
        return false;
      }),
    );
  };
}

/** One letter too many, missing or different, or two swapped. */
function oneSlip(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let at = 0;
  while (at < a.length && a[at] === b[at]) at += 1;
  const [restA, restB] = [a.slice(at), b.slice(at)];
  return restA.slice(1) === restB || restA === restB.slice(1) || restA.slice(1) === restB.slice(1) || (restA[0] === restB[1] && restA[1] === restB[0] && restA.slice(2) === restB.slice(2));
}

/** Shorter names than this are too close to other names: "pet" and "vet". */
const SHORT = 4;

/** Whether two names are one slip apart, such as "pett_id" and "pet_id". Never by meaning, and never where a number or the first letter differs: vet_id isn't pet_id, and server 1 isn't server 2. */
export function almostSame(one: string, other: string): boolean {
  const [a, b] = [one, other].map((name) => wordsOf(name).map(({ word }) => word).join("")) as [string, string];
  return a !== b && Math.min(a.length, b.length) >= SHORT && a[0] === b[0] && a.replace(/\D/g, "") === b.replace(/\D/g, "") && oneSlip(a, b);
}

/** Words that are one letter away from a name now and then, and are never a slip for it. */
const REAL_WORDS = new Set(["used", "uses", "from", "form", "older", "other", "their", "there", "these", "those", "then", "than", "them", "they", "this", "that", "with", "when", "where", "want", "same", "some", "into", "over", "after"]);

/** For a new name, which nothing in the drawing backs up. "Cached" isn't a slip for "cache", and "used" isn't one for "user". */
export const couldBeSlip = (typed: string, name: string) => !REAL_WORDS.has(typed) && ![`${name}d`, `${name}r`].includes(typed.toLowerCase());

/** What they typed that is one slip away from a name: "vists" for "visits". Null when there isn't any. */
export function typedLike(text: string): (name: string) => string | null {
  const parts = text.split(/[,.;:!?()[\]\n]+/).map(wordsOf);
  return (name) => {
    const size = wordsOf(name).length;
    for (const words of parts) {
      for (let start = 0; start < words.length; start += 1) {
        if (!words[start]!.starts) continue;
        // "phonenumber" is one word and "phone number" is two.
        for (let count = Math.max(1, size - 1); count <= size + 1; count += 1) {
          const run = words.slice(start, start + count);
          const typed = run.map((word) => word.typed).join("_");
          if (run.length === count && run.at(-1)!.ends && almostSame(typed, name)) return typed;
        }
      }
    }
    return null;
  };
}

/** This many words in a row that are also in the problem were copied from it. */
const COPIED_WORDS = 6;

/** What they typed, without the parts copied from the problem. Pasting the problem in doesn't describe a drawing. */
export function withoutCopied(text: string, problem: string): string {
  const word = /[\p{L}\p{N}'’]+/gu;
  const plain = (match: string) => match.toLowerCase().replaceAll("’", "'");
  const theirs = [...text.matchAll(word)];
  const its = [...problem.matchAll(word)].map(([match]) => plain(match));
  const runs = new Set(its.map((_, at) => its.slice(at, at + COPIED_WORDS).join(" ")));
  const copied = new Set<number>();
  for (let at = 0; at + COPIED_WORDS <= theirs.length; at += 1) {
    const run = theirs.slice(at, at + COPIED_WORDS).map(([match]) => plain(match));
    if (runs.has(run.join(" "))) run.forEach((_, step) => copied.add(at + step));
  }
  let left = "";
  let end = 0;
  theirs.forEach((match, at) => {
    const next = match.index + match[0].length;
    // A full stop where something was cut, so the words around it don't read as one name.
    left += copied.has(at) ? "." : text.slice(end, next);
    end = next;
  });
  return `${left}${text.slice(end)}`.replace(/\.{2,}/g, ". ").trim();
}
