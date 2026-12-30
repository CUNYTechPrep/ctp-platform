// Works out teams from what a section ranked. Plain code and no AI, so the same rankings always give the same draft. It
// runs in the browser of whoever drafts, and nothing here saves anything.
//
// Everybody costs something by how far down their list they end up, and a place further down costs a lot more than one
// near the top. So the cheapest draft has as many people as high as it can, and leaves nobody far down when another draft
// is fairer. Without the smallest sizes that's one flow through a network. With them, a choice either runs with enough
// people or not at all, so the search splits on those (branch and bound).

import { MOST_PEOPLE, type Sizes } from "./sizes";
import { PREP, type Picked } from "./rules";

export type DraftPerson = {
  id: string;
  /** In order. Null where what they ranked is gone. */
  picks: readonly (Picked | null)[];
  /** They need class credit, so it's never interview prep. */
  needsProject: boolean;
  /** Where staff want them, whatever else is true. */
  kept?: Picked;
};
export type DraftChoice = Sizes & {
  key: Picked;
  /** They're always on it, so it always runs, and nobody else gets their place. */
  owner?: string | null;
  /** Nobody but them, unless staff keep someone there. */
  alone?: string | null;
  /** How many are on its team already. */
  already?: number;
};
/** Which rule stops a draft. */
export type InTheWay = { rule: "smallest" | "largest" | "credit" | "other"; keys: Picked[] };
export type Draft = { ok: true; /** By person. Null for whoever has no place. */ places: Map<string, Picked | null>; inTheWay: InTheWay | null } | { ok: false; inTheWay: InTheWay };

/** By place, from 0. Two people one down is better than one person two down. */
const down = (place: number) => place * place;
/** Something they didn't rank is worse than any place on a list, and no place at all is worse than that. */
const NOT_RANKED = 1_000;
const NO_PLACE = 100_000;
/** Whoever staff keep somewhere, and whoever pitched for credit, has that place before anyone else gets one. */
const HELD = 1_000_000;
/** What makes a choice that runs fill its smallest size first. More than everyone without a place. */
const FILL = 1_000_000_000;
/** Far more than a section needs. After it, the best draft so far is the draft. */
const MOST_STEPS = 4_000;

/** The same for the same words, and it has nothing to do with the alphabet. For ties. */
function mixed(text: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index++) hash = Math.imul(hash ^ text.charCodeAt(index), 0x01000193);
  hash ^= hash >>> 15;
  hash = Math.imul(hash, 0x2c1b3c6d);
  return (hash ^ (hash >>> 12)) >>> 0;
}
const byMix = (seed: string) => (a: string, b: string) => mixed(`${seed} ${a}`) - mixed(`${seed} ${b}`) || (a < b ? -1 : 1);

type Room = { needs: number; takes: number };
type Solved = { cost: number; /** By person. */ at: (number | null)[]; /** By choice. */ counts: number[]; /** What has to run and didn't get enough. */ short: number[] };

/** What this person costs at each choice, or null where they can't be. */
function costOf(person: DraftPerson, choice: DraftChoice, held: Picked | null): number | null {
  if (held) return held === choice.key ? 0 : null;
  if (choice.alone && choice.alone !== person.id) return null;
  if (choice.key === PREP.key && person.needsProject) return null;
  const place = person.picks.indexOf(choice.key);
  if (place >= 0) return down(place);
  // Nobody ends up without a project who didn't ask for that.
  return choice.key === PREP.key ? null : NOT_RANKED;
}

/** The cheapest places when each choice takes this many. One person after the other gets the shortest way in, and others move along for it. */
function solve(costs: (number | null)[][], noPlace: readonly number[], rooms: readonly Room[]): Solved {
  // No place is one more choice, and it has room for everyone.
  const nowhere = rooms.length;
  const all = [...rooms.map(({ needs, takes }) => ({ needs, takes })), { needs: 0, takes: Infinity }];
  const cost = (person: number, choice: number) => (choice === nowhere ? noPlace[person]! : (costs[person]![choice] ?? Infinity));
  const at: number[] = [];
  const on = all.map(() => new Set<number>());
  for (let next = 0; next < costs.length; next++) {
    const best = all.map((_, choice) => cost(next, choice));
    const from: ({ person: number; choice: number } | null)[] = all.map(() => null);
    for (let changed = true, round = 0; changed && round < all.length; round++) {
      changed = false;
      for (const [choice, people] of on.entries()) {
        if (best[choice] === Infinity) continue;
        for (const person of people) {
          const moving = best[choice]! - cost(person, choice);
          for (let to = 0; to < all.length; to++) {
            if (to === choice || moving + cost(person, to) >= best[to]!) continue;
            best[to] = moving + cost(person, to);
            from[to] = { person, choice };
            changed = true;
          }
        }
      }
    }
    // It ends where there's room, and first where a choice still needs people.
    let end = -1;
    let least = Infinity;
    for (const [choice, { needs, takes }] of all.entries()) {
      const total = on[choice]!.size >= takes ? Infinity : best[choice]! - (on[choice]!.size < needs ? FILL : 0);
      if (total < least) [end, least] = [choice, total];
    }
    // Back along the way, everyone on it moves over by one.
    let to = end;
    for (let step = from[to]; step; step = from[to]) {
      on[step.choice]!.delete(step.person);
      on[to]!.add(step.person);
      at[step.person] = to;
      to = step.choice;
    }
    on[to]!.add(next);
    at[next] = to;
  }
  return {
    cost: at.reduce((sum, choice, person) => sum + cost(person, choice), 0),
    at: at.map((choice) => (choice === nowhere ? null : choice)),
    counts: rooms.map((_, choice) => on[choice]!.size),
    short: rooms.flatMap(({ needs }, choice) => (on[choice]!.size < needs ? [choice] : [])),
  };
}

type State = "runs" | "closed" | "open";
/** The cheapest draft in which every choice has enough people or none. Null when a choice that has to run can't get enough, with which. */
function search(people: readonly DraftPerson[], choices: readonly DraftChoice[]): { found: Solved | null; short: number[] } {
  // What staff say goes first, also for whoever has a pitch of their own.
  const held = people.map(({ id, kept }) => kept ?? choices.find(({ owner }) => owner === id)?.key ?? null);
  const costs = people.map((person, index) => choices.map((choice) => costOf(person, choice, held[index]!)));
  const noPlace = held.map((key) => (key ? HELD : NO_PLACE));
  const needs = ({ min, already = 0 }: DraftChoice) => Math.max(0, min - already);
  const withState = (states: readonly State[]) => solve(costs, noPlace, choices.map((choice, index) => ({ needs: states[index] === "runs" ? needs(choice) : 0, takes: states[index] === "closed" ? 0 : Math.max(0, choice.max - (choice.already ?? 0)) })));
  const first = choices.map(({ key }): State => (held.includes(key) ? "runs" : "open"));
  const root = withState(first);
  if (root.short.length > 0) return { found: null, short: root.short };
  let found: Solved | null = null;
  let steps = 0;
  const look = (states: readonly State[], solved: Solved) => {
    if (solved.short.length > 0 || (found && solved.cost >= found.cost)) return;
    const missing = choices.map((choice, index) => (states[index] === "open" && solved.counts[index]! > 0 ? needs(choice) - solved.counts[index]! : 0));
    const worst = missing.indexOf(Math.max(...missing));
    if (missing.every((one) => one <= 0)) {
      found = solved;
      return;
    }
    if (++steps > MOST_STEPS) return;
    const either = (["runs", "closed"] as const).map((state) => {
      const next = states.map((one, index) => (index === worst ? state : one));
      return { next, solved: withState(next) };
    });
    either.sort((a, b) => a.solved.cost - b.solved.cost);
    for (const one of either) look(one.next, one.solved);
  };
  look(first, root);
  return { found, short: [] };
}

/** `seed` is the same for a section every time, so ties go the same way again, and not by name or by who was first. */
export function draftTeams(everyone: readonly DraftPerson[], all: readonly DraftChoice[], seed: string): Draft {
  const people = [...everyone].sort((a, b) => byMix(seed)(a.id, b.id));
  const choices = [...all].sort((a, b) => byMix(seed)(a.key, b.key));
  const keysOf = (indexes: readonly number[]) => all.map(({ key }) => key).filter((key) => indexes.some((index) => choices[index]!.key === key));
  const { found, short } = search(people, choices);
  if (!found) return { ok: false, inTheWay: { rule: "smallest", keys: keysOf(short) } };
  const places = new Map(people.map(({ id }, person): [string, Picked | null] => [id, found.at[person] === null ? null : choices[found.at[person]!]!.key]));
  const without = (solved: Solved | null) => (solved ? solved.at.filter((choice) => choice === null).length : Infinity);
  const left = without(found);
  if (left === 0) return { ok: true, places, inTheWay: null };

  // Somebody has no place. The rule that would give them one when it's gone is the one in the way.
  const fewer = (some: readonly DraftPerson[], others: readonly DraftChoice[]) => without(search(some, others).found) < left;
  const full = choices.flatMap(({ max, already = 0, alone }, index) => (!alone && found.counts[index]! >= max - already ? [index] : []));
  const closed = choices.flatMap(({ min, alone }, index) => (!alone && min > 1 && found.counts[index] === 0 ? [index] : []));
  if (fewer(people, choices.map((choice) => ({ ...choice, max: choice.alone ? choice.max : MOST_PEOPLE })))) return { ok: true, places, inTheWay: { rule: "largest", keys: keysOf(full) } };
  if (fewer(people, choices.map((choice) => ({ ...choice, min: 1 })))) return { ok: true, places, inTheWay: { rule: "smallest", keys: keysOf(closed) } };
  if (fewer(people.map((person) => ({ ...person, needsProject: false })), choices)) return { ok: true, places, inTheWay: { rule: "credit", keys: [] } };
  return { ok: true, places, inTheWay: { rule: "other", keys: [] } };
}
