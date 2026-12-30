import { describe, expect, it } from "vitest";

import { draftTeams, type Draft, type DraftChoice, type DraftPerson } from "./draft";
import type { Picked } from "./rules";
import { sizesOf, usualSizes } from "./sizes";

const SEED = "a-section";
const keyOf = (name: string): Picked => (name === "prep" ? "prep" : `choice:${name}`);
/** "a b prep" is a list, in order. */
const person = (id: string, picks: string, more: Partial<DraftPerson> = {}): DraftPerson => ({ id, picks: picks === "" ? [] : picks.split(" ").map((name) => (name === "-" ? null : keyOf(name))), needsProject: false, ...more });
const choice = (name: string, min: number, max: number, more: Partial<DraftChoice> = {}): DraftChoice => ({ key: keyOf(name), min, max, ...more });
/** "a: x y" for each choice with anyone, and "none: z". */
function read(draft: Draft): string[] {
  if (!draft.ok) return [`no draft: ${draft.inTheWay.rule} ${draft.inTheWay.keys.join(" ")}`];
  const by = new Map<string, string[]>();
  for (const [id, key] of draft.places) by.set(key ?? "none", [...(by.get(key ?? "none") ?? []), id]);
  return [...by].map(([key, ids]) => `${key.replace("choice:", "")}: ${ids.sort().join(" ")}`).sort();
}
const draft = (people: DraftPerson[], choices: DraftChoice[], seed = SEED) => draftTeams(people, choices, seed);

/** Numbers that are the same every time. */
function numbers(seed: number) {
  let state = seed;
  return (under: number) => {
    state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff;
    return Math.floor((state / 0x80000000) * under);
  };
}

describe("drafting teams", () => {
  it("gives everyone their first choice when that works", () => {
    const people = [person("x", "a b"), person("y", "a b"), person("z", "b a"), person("w", "b a")];
    expect(read(draft(people, [choice("a", 2, 3), choice("b", 2, 3)]))).toEqual(["a: x y", "b: w z"]);
  });

  it("moves two people down by one before it moves someone down by two", () => {
    // Everyone wants a, which takes one.
    const people = [person("x", "a b c"), person("y", "a c b"), person("z", "b a c")];
    const result = draft(people, [choice("a", 1, 1), choice("b", 1, 1), choice("c", 1, 1)]);
    expect(read(result)).toEqual(["a: x", "b: z", "c: y"]);
  });

  it("closes a choice that too few people want", () => {
    const people = [person("x", "a b"), person("y", "b a"), person("z", "b a"), person("w", "b a")];
    expect(read(draft(people, [choice("a", 2, 5), choice("b", 3, 5)]))).toEqual(["b: w x y z"]);
  });

  it("never drafts someone who needs credit for interview prep, and nobody else who didn't rank it", () => {
    const people = [person("x", "prep a", { needsProject: true }), person("y", "prep a"), person("z", "a")];
    expect(read(draft(people, [choice("prep", 1, 60), choice("a", 1, 5)]))).toEqual(["a: x z", "prep: y"]);
    const full = draft([person("x", "a"), person("z", "a")], [choice("prep", 1, 60), choice("a", 1, 1)]);
    expect(read(full)).toHaveLength(2);
    expect(read(full).some((line) => line.startsWith("none"))).toBe(true);
    expect(full.inTheWay).toEqual({ rule: "largest", keys: ["choice:a"] });
  });

  it("keeps whoever pitched for credit on their own, also alone, and lets others join", () => {
    const own = choice("own", 1, 5, { owner: "x" });
    expect(read(draft([person("x", "", { needsProject: true }), person("y", "a own")], [own, choice("a", 1, 5)]))).toEqual(["a: y", "own: x"]);
    expect(read(draft([person("x", "", { needsProject: true }), person("y", "own a")], [own, choice("a", 1, 5)]))).toEqual(["own: x y"]);
  });

  it("gives nobody else the place of whoever pitched for credit, whatever the ties say", () => {
    // Someone else wants it most, and there's one place on everything.
    const people = [person("owner", "own", { needsProject: true }), person("other", "own b prep", { needsProject: true })];
    const choices = [choice("own", 1, 1, { owner: "owner" }), choice("b", 1, 1, { already: 1 }), choice("prep", 1, 60)];
    for (let seed = 0; seed < 50; seed++) expect(read(draft(people, choices, `section ${seed}`)), `seed ${seed}`).toEqual(["none: other", "own: owner"]);
    // Staff can still say something else.
    expect(read(draft([{ ...people[0]!, kept: "prep" }, people[1]!], choices))).toEqual(["own: other", "prep: owner"]);
  });

  it("keeps everyone whom staff keep before it places anyone else", () => {
    const people = [person("x", "a"), person("y", "a", { kept: keyOf("a") }), person("z", "a")];
    for (let seed = 0; seed < 50; seed++) expect(read(draft(people, [choice("a", 1, 1)], `section ${seed}`)), `seed ${seed}`).toEqual(["a: y", "none: x z"]);
  });

  it("puts nobody else on a pitch that someone builds alone", () => {
    const people = [person("x", "solo a"), person("y", "solo a")];
    expect(read(draft(people, [choice("solo", 1, 1, { alone: "x" }), choice("a", 1, 5)]))).toEqual(["a: y", "solo: x"]);
    // Unless staff keep them there.
    expect(read(draft([person("y", "a", { kept: keyOf("solo") })], [choice("solo", 1, 1, { alone: "x" }), choice("a", 1, 5)]))).toEqual(["solo: y"]);
  });

  it("drafts around whoever staff keep somewhere", () => {
    const people = [person("x", "a b"), person("y", "a b"), person("z", "a b", { kept: keyOf("b") })];
    expect(read(draft(people, [choice("a", 1, 5), choice("b", 1, 5)]))).toEqual(["a: x y", "b: z"]);
    // A choice that has to run gets the people it needs.
    expect(read(draft(people, [choice("a", 1, 5), choice("b", 2, 5)]))[1]).toMatch(/^b: [xy] z$/);
    expect(read(draft(people, [choice("a", 1, 5), choice("b", 4, 5)]))).toEqual(["no draft: smallest choice:b"]);
  });

  it("counts who's on a team already", () => {
    const people = [person("x", "a b"), person("y", "a b")];
    expect(read(draft(people, [choice("a", 3, 5, { already: 1 }), choice("b", 3, 5)]))).toEqual(["a: x y"]);
    expect(read(draft(people, [choice("a", 3, 5, { already: 4 }), choice("b", 1, 5)]))).toHaveLength(2);
  });

  it("puts someone on what they didn't rank before it leaves them without a place", () => {
    expect(read(draft([person("x", "a"), person("y", "a")], [choice("a", 1, 1), choice("b", 1, 3)]))).toHaveLength(2);
    expect(read(draft([person("x", "- a")], [choice("a", 1, 1)]))).toEqual(["a: x"]);
  });

  it("says which rule is in the way", () => {
    const three = [person("x", "a"), person("y", "a"), person("z", "a")];
    expect(draft(three, [choice("a", 1, 2)]).inTheWay).toEqual({ rule: "largest", keys: ["choice:a"] });
    expect(draft(three, [choice("a", 4, 5)]).inTheWay).toEqual({ rule: "smallest", keys: ["choice:a"] });
    expect(draft([person("x", "prep", { needsProject: true })], [choice("prep", 1, 60)]).inTheWay).toEqual({ rule: "credit", keys: [] });
    expect(draft([person("x", "a")], []).inTheWay).toEqual({ rule: "other", keys: [] });
    expect(draft([], [choice("a", 1, 2)])).toEqual({ ok: true, places: new Map(), inTheWay: null });
  });

  it("is the same whatever order people and choices come in, and ties don't go by name", () => {
    const people = Array.from({ length: 12 }, (_, index) => person(`p${index}`, "a b c d"));
    const choices = ["a", "b", "c", "d"].map((name) => choice(name, 3, 3));
    const one = read(draft(people, choices));
    expect(read(draft([...people].reverse(), [...choices].reverse()))).toEqual(one);
    expect(one[0]).not.toBe("a: p0 p1 p2");
    // Another section's ties go another way.
    expect(read(draft(people, choices, "another"))).not.toEqual(one);
  });

  it("finds the cheapest draft there is, compared with trying all of them", () => {
    const names = ["a", "b", "c"];
    for (let seed = 1; seed <= 120; seed++) {
      const under = numbers(seed * 7919);
      const people = Array.from({ length: 2 + under(5) }, (_, index) => {
        const list = names.map((name) => ({ name, by: under(1000) })).sort((x, y) => x.by - y.by).map(({ name }) => name);
        return person(`p${index}`, list.slice(0, 1 + under(3)).join(" "));
      });
      const choices = names.map((name) => {
        const min = 1 + under(3);
        return choice(name, min, min + under(3));
      });
      const cost = (places: (string | null)[]) => places.reduce((sum, name, index) => sum + (name === null ? 100_000 : people[index]!.picks.includes(keyOf(name)) ? people[index]!.picks.indexOf(keyOf(name)) ** 2 : 1_000), 0);
      const fits = (places: (string | null)[]) => choices.every(({ key, min, max }) => {
        const count = places.filter((name) => name !== null && keyOf(name) === key).length;
        return count === 0 || (count >= min && count <= max);
      });
      let least = Infinity;
      const each = (places: (string | null)[]): void => {
        if (places.length === people.length) {
          if (fits(places)) least = Math.min(least, cost(places));
          return;
        }
        for (const name of [...names, null]) each([...places, name]);
      };
      each([]);
      const result = draft(people, choices);
      if (!result.ok) throw new Error("There's always a draft when nobody is kept.");
      const places = people.map(({ id }) => result.places.get(id)?.replace("choice:", "") ?? null);
      expect(fits(places), `seed ${seed}`).toBe(true);
      expect(cost(places), `seed ${seed}`).toBe(least);
    }
  });

  it("is quick for a big section with many choices", () => {
    const under = numbers(42);
    const names = Array.from({ length: 20 }, (_, index) => `c${index}`);
    const people = Array.from({ length: 45 }, (_, index) => person(`p${index}`, names.map((name, at) => ({ name, by: under(1000) + at * 12 })).sort((x, y) => x.by - y.by).slice(0, 5).map(({ name }) => name).join(" ")));
    const start = performance.now();
    const result = draft(people, names.map((name) => choice(name, 3, 5)));
    expect(performance.now() - start).toBeLessThan(5_000);
    expect(result.ok && [...result.places.values()].every(Boolean)).toBe(true);
  });
});

describe("sizes", () => {
  it("are the usual ones until somebody sets them", () => {
    expect(usualSizes("prep", null)).toEqual({ min: 1, max: 60 });
    expect(usualSizes("choice:a", null)).toEqual({ min: 3, max: 5 });
    expect(usualSizes("pitch:a", { solo: false, credit: true })).toEqual({ min: 1, max: 5 });
    expect(usualSizes("pitch:a", { solo: true, credit: false })).toEqual({ min: 1, max: 1 });
    expect(sizesOf("choice:a", null, { min: null, max: 2 })).toEqual({ min: 2, max: 2 });
    expect(sizesOf("choice:a", null, { min: 7, max: null })).toEqual({ min: 7, max: 7 });
  });
});
