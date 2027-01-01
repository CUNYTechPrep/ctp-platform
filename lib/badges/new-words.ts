// What's new in a claim since the version that got the last answer, word by word. Pure.

import type { Claim } from "../homework/entry";
import type { Round } from "./evidence";

export type Piece = { text: string; isNew: boolean };

/** Past this many pairs, everything between the part that starts the same and the part that ends the same counts as new. */
const MOST_PAIRS = 4_000_000;
const words = (text: string) => text.match(/\s*\S+/g) ?? [];

/** All of `now` in order, in pieces that were there before and pieces that weren't. Only spaces that changed aren't new. */
export function newWords(before: string, now: string): Piece[] {
  const [old, all] = [words(before).map((word) => word.trim()), words(now)];
  const said = all.map((word) => word.trim());
  let start = 0;
  while (start < Math.min(old.length, said.length) && old[start] === said[start]) start += 1;
  let end = 0;
  while (end < Math.min(old.length, said.length) - start && old[old.length - 1 - end] === said[said.length - 1 - end]) end += 1;
  const was = keptIn(old.slice(start, old.length - end), said.slice(start, said.length - end));
  const pieces: Piece[] = [];
  const add = (text: string, isNew: boolean) => {
    const last = pieces.at(-1);
    if (text === "") return;
    if (last?.isNew === isNew) last.text += text;
    else pieces.push({ text, isNew });
  };
  all.forEach((word, at) => {
    const isNew = at >= start && at < said.length - end && !was[at - start];
    // A space before a new word is only marked between two new ones.
    const space = word.slice(0, word.length - said[at]!.length);
    add(space, isNew && pieces.at(-1)?.isNew === true);
    add(said[at]!, isNew);
  });
  add(now.slice(all.join("").length), false);
  return pieces;
}

/** Which words of `now` are also in `old`, in the same order: the longest such row. */
function keptIn(old: readonly string[], now: readonly string[]): boolean[] {
  const kept = now.map(() => false);
  if (old.length * now.length > MOST_PAIRS) return kept;
  const wide = now.length + 1;
  const longest = new Uint16Array((old.length + 1) * wide);
  for (let a = old.length - 1; a >= 0; a -= 1)
    for (let b = now.length - 1; b >= 0; b -= 1) longest[a * wide + b] = old[a] === now[b] ? longest[(a + 1) * wide + b + 1]! + 1 : Math.max(longest[(a + 1) * wide + b]!, longest[a * wide + b + 1]!);
  for (let a = 0, b = 0; a < old.length && b < now.length; ) {
    if (old[a] === now[b]) {
      kept[b] = true;
      a += 1;
      b += 1;
    } else if (longest[(a + 1) * wide + b]! >= longest[a * wide + b + 1]!) a += 1;
    else b += 1;
  }
  return kept;
}

const sameTurns = (a: NonNullable<Claim["picked"]>[number], b: NonNullable<Claim["picked"]>[number]) => a.from === b.from && a.turns.length === b.turns.length && a.turns.every(({ who, text, gap = false }, at) => who === b.turns[at]!.who && text === b.turns[at]!.text && gap === (b.turns[at]!.gap ?? false));

/** Which parts of a claim weren't in the version before. */
export function newIn(before: Claim, now: Claim) {
  return {
    text: newWords(before.text, now.text),
    link: now.link.trim() !== "" && now.link.trim() !== before.link.trim(),
    turns: newWords(before.turns ?? "", now.turns ?? ""),
    /** One for each of the turns they picked. */
    picked: (now.picked ?? []).map((one) => !(before.picked ?? []).some((other) => sameTurns(one, other))),
  };
}

export function hasNew(before: Claim, now: Claim): boolean {
  const { text, link, turns, picked } = newIn(before, now);
  return link || text.some(({ isNew }) => isNew) || turns.some(({ isNew }) => isNew) || picked.includes(true);
}

/** The same turns from chats, and not in the same order: they took one out and picked it again. */
function inAnotherOrder(before: Claim, now: Claim): boolean {
  const [was, is] = [before.picked ?? [], now.picked ?? []];
  return was.length === is.length && is.some((one, at) => !sameTurns(one, was[at]!));
}

/** What the page says over a part that changed after its last answer. `day` writes a date. */
export function changeInWords({ claim, accepted, level, resentAt }: Pick<Round, "claim" | "accepted" | "level" | "resentAt">, now: Claim, day: (date: Date) => string): string {
  const when = resentAt ? `Sent again on ${day(new Date(resentAt))}.` : "Changed after the last answer.";
  const was = accepted ? ` It was accepted${level ? ` for FE${level}` : ""} before that.` : "";
  const marks = claim === null ? "The platform didn't keep what it said before, so it can't show what's new." : hasNew(claim, now) ? "What's new is underlined." : hasNew(now, claim) ? "Something was taken out, and nothing is new." : inAnotherOrder(claim, now) ? "Nothing is new. The turns from chats are in another order." : "Only spaces or lines changed.";
  return `${when}${was} ${marks}`;
}
