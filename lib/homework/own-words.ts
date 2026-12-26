// Whether a name in a drawing came from the fellow. Which tables and columns
// they need is the exercise, so Haiku can only use names they said.

const FILLER = new Set(["a", "an", "the", "of", "for", "its", "their"]);

const singular = (word: string) => {
  if (word.length <= 3) return word;
  if (word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (/(ss|x|ch|sh)es$/.test(word)) return word.slice(0, -2);
  return /[^sui]s$/.test(word) ? word.slice(0, -1) : word;
};

/** One word of something they typed. "owner_id" is two words and one piece, so it doesn't say "id". */
type Word = { word: string; starts: boolean; ends: boolean };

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
        .map((word, at, all) => ({ word: singular(word), starts: at === 0, ends: at === all.length - 1 })),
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
