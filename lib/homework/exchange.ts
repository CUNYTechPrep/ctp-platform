// A few turns from a fellow's log, picked by Haiku. Every word has to be in the log,
// in that order, and said by who it says. The page and a TA read it as what happened.

import { firstTurn } from "./ai-log";
import { whereQuote } from "./reply-rules";

export type Speaker = "You" | "Agent";
export type PickedTurn = { who: Speaker; said: string };

export const MAX_PICKED_TURNS = 4;
/** All of them together. It has to fit in an empty claim too. */
export const MAX_EXCHANGE_CHARS = 900;
/** Stands where turns between two others were left out. */
const LEFT_OUT = "[…]";

/** The log turn by turn, when it says who said what. A session file always does, and pasted text may not. */
function turnsOf(log: string): PickedTurn[] | null {
  const first = firstTurn(log);
  if (first < 0) return null;
  return log.slice(first).split(/^(?=(?:You|Agent): )/m).flatMap((part): PickedTurn[] => {
    const [, who, said] = /^(You|Agent): ([\s\S]*)$/.exec(part) ?? [];
    return who && said !== undefined ? [{ who: who as Speaker, said }] : [];
  });
}

const speakers = (turns: PickedTurn[]) => new Set(turns.map(({ who }) => who)).size;

/** Whether words are between two picked pieces of a log that doesn't say who said what. */
const skipsWords = (between: string) => /[\p{L}\p{N}]/u.test(between);

/** Where each one is in the log, starting at `first`. */
function follow(picked: PickedTurn[], turns: PickedTurn[], first: number): { said: string; at: number }[] | null {
  const found: { said: string; at: number }[] = [];
  let at = first;
  for (const { who, said } of picked) {
    let match = null;
    for (; at < turns.length && !match; at += 1) {
      match = turns[at]!.who === who ? whereQuote(said, turns[at]!.said, true) : null;
      if (!match && found.length === 0) return null;
    }
    if (!match) return null;
    found.push({ said: match.said, at: at - 1 });
  }
  return found;
}

/** The picked turns as text for the box ("You: …", "Agent: …", an empty line between them), or null when that isn't what the log says. */
export function exchangeFrom(picked: PickedTurn[], log: string): string | null {
  if (picked.length === 0 || picked.length > MAX_PICKED_TURNS) return null;
  // It's for something the fellow did, so they have to be in it.
  if (!picked.some(({ who }) => who === "You")) return null;
  // Who said it is our word, and Haiku may copy it along.
  const asked = picked.map(({ who, said }) => ({ who, said: said.trim().replace(/^(You|Agent):\s+/, "") }));
  const turns = turnsOf(log);
  const lines: string[] = [];
  if (turns) {
    // One side alone isn't an exchange when the log has two.
    if (speakers(asked) < speakers(turns)) return null;
    // The same words can be there more than once, so it's where they are closest together.
    const length = (found: { at: number }[]) => found.at(-1)!.at - found[0]!.at;
    const [best] = turns.flatMap((_, first) => { const found = follow(asked, turns, first); return found ? [found] : []; }).sort((a, b) => length(a) - length(b));
    if (!best) return null;
    best.forEach(({ said, at }, index) => {
      if (index > 0 && at > best[index - 1]!.at + 1) lines.push(LEFT_OUT);
      lines.push(`${asked[index]!.who}: ${said}`);
    });
  } else {
    let rest = log;
    for (const { who, said } of asked) {
      const match = whereQuote(said, rest, true);
      if (!match) return null;
      if (lines.length > 0 && skipsWords(rest.slice(0, match.start))) lines.push(LEFT_OUT);
      lines.push(`${who}: ${match.said}`);
      rest = rest.slice(match.end);
    }
  }
  const text = lines.join("\n\n");
  return text.length <= MAX_EXCHANGE_CHARS && !text.includes("[hidden]") ? text : null;
}
