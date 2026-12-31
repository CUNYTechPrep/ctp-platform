// Whose turn a role is. Nobody has the same role twice, or sits out twice, while the team can still fill every role without that
// (docs/adr/2026-12-31-every-role-before-a-sprint.md). Pure.

const LIST = new Intl.ListFormat("en");

/** Who has which role in one sprint, by the id of the role. `there` is who was on the team when it began: nobody else sat it out. `out` is who the team picked to sit it out. */
export type RolesOf = { sprint: number; over: boolean; holders: ReadonlyMap<string, string>; there: ReadonlySet<string>; out?: ReadonlySet<string> };
export type Turns = {
  /** Has had it, or picked it for a later sprint, and someone else comes first. The sprint of that, or null when they can take it. */
  hadIt: (person: string, role: string) => { sprint: number; over: boolean } | null;
  /** The same for having no role. */
  satOut: (person: string) => { sprint: number; over: boolean } | null;
  /** How many roles one person can have. It's one, unless there are fewer people than roles. */
  most: number;
};

const OUT = "sits out";

/** The places for sitting out are kept next to the roles of a sprint, each under an id of its own. */
const SEAT = "SITS_OUT";
export const isSeat = (id: string) => new RegExp(`^${SEAT}(_[2-9])?$`).test(id);
/** One for each person more than there are roles. */
export const seatsFor = (people: number, roles: number) => Array.from({ length: Math.min(Math.max(people - roles, 0), 9) }, (_, at) => (at === 0 ? SEAT : `${SEAT}_${at + 1}`));

/** `others` are the team's other sprints. Picks for a later one count too, so it doesn't matter which sprint a team picks first. */
export function turnsOf(roles: readonly string[], people: readonly string[], others: readonly RolesOf[]): Turns {
  const most = people.length === 0 ? 1 : Math.ceil(roles.length / people.length);
  const sitsOut = ({ holders, there, out }: RolesOf, person: string) => (roles.every((role) => holders.has(role)) || out?.has(person)) && there.has(person) && ![...holders.values()].includes(person);
  const inThese = (person: string, what: string) => others.filter((one) => (what === OUT ? sitsOut(one, person) : one.holders.get(what) === person));
  const times = new Map(people.map((person) => [person, new Map([...roles, OUT].map((what) => [what, inThese(person, what).length]))]));
  const least = new Map([...roles, OUT].map((what) => [what, Math.min(...people.map((person) => times.get(person)!.get(what)!))]));
  /** How many more times than whoever had it least often. */
  const extra = (person: string, what: string) => times.get(person)!.get(what)! - least.get(what)!;

  /** The fewest extra times with which every role gets someone. With `fixed`, one person has that role, or sits out. */
  function fewest(fixed?: { person: string; what: string }): number {
    const all = (1 << roles.length) - 1;
    // For each group of roles that has someone by now, the fewest so far.
    let filled = new Map([[0, 0]]);
    for (const person of people) {
      const next = new Map<number, number>();
      for (let takes = 0; takes <= all; takes++) {
        const its = roles.filter((_, at) => takes & (1 << at));
        if (its.length > most || (fixed?.person === person && (fixed.what === OUT ? its.length > 0 : !its.includes(fixed.what)))) continue;
        const costs = its.length === 0 ? (people.length > roles.length ? extra(person, OUT) : 0) : its.reduce((sum, role) => sum + extra(person, role), 0);
        for (const [before, sum] of filled) if ((before & takes) === 0) next.set(before | takes, Math.min(next.get(before | takes) ?? Infinity, sum + costs));
      }
      filled = next;
    }
    return filled.get(all) ?? Infinity;
  }
  const best = people.length === 0 ? 0 : fewest();
  const notNow = (person: string, what: string) => {
    if (!times.has(person) || extra(person, what) === 0 || fewest({ person, what }) === best) return null;
    const one = inThese(person, what).at(-1)!;
    return { sprint: one.sprint, over: one.over };
  };
  return { hadIt: notNow, satOut: (person) => notNow(person, OUT), most };
}

type Named = { id: string; name: string };
const had = (role: string, { sprint, over }: { sprint: number; over: boolean }) => (over ? `had ${role} in Sprint ${sprint}` : `has ${role} in Sprint ${sprint}`);

/** Two picks that help when everyone who's left had the role already: they take someone's role, and that person takes this one. */
function wayOut(turns: Turns, roles: readonly Named[], people: readonly Named[], person: Named, role: Named, has: ReadonlyMap<string, string>): string {
  const free = people.filter(({ id }) => ![...has].some(([what, who]) => who === id && what !== role.id));
  if (!free.some(({ id }) => id === person.id) || free.some(({ id }) => !turns.hadIt(id, role.id))) return "";
  for (const other of roles) {
    const holder = other.id !== role.id && people.find(({ id }) => id === has.get(other.id));
    if (holder && !turns.hadIt(holder.id, role.id) && !turns.hadIt(person.id, other.id)) return ` Give ${other.name} to ${person.name} first, and then ${role.name} to ${holder.name}.`;
  }
  return "";
}

/** Why someone can't take a role in a sprint, or null. `has` is what everyone has in it now. With `people`, it says what to do when nobody who's left can. */
export function whyNotTake(turns: Turns, roles: readonly Named[], person: Named, role: Named, has: ReadonlyMap<string, string>, people: readonly Named[] = []): string | null {
  const already = roles.filter(({ id }) => id !== role.id && has.get(id) === person.id);
  if (already.length >= turns.most) return `${person.name} has ${LIST.format(already.map(({ name }) => name))} in this sprint. ${turns.most === 1 ? "Everyone has one role." : `Nobody has more than ${turns.most}.`}`;
  const before = turns.hadIt(person.id, role.id);
  return before && `${person.name} ${had(role.name, before)}. Someone who hasn't had it comes first.${wayOut(turns, roles, people, person, role, has)}`;
}

/** Why someone can't sit a sprint out, or null. */
export function whyNotSitOut(turns: Turns, person: Named): string | null {
  const before = turns.satOut(person.id);
  return before && `${person.name} ${before.over ? "sat" : "sits"} out in Sprint ${before.sprint}. Someone who hasn't comes first.`;
}

/** What has to change before a sprint can start, in one sentence. Null when nothing does. */
export function whyNotStart(turns: Turns, roles: readonly Named[], people: readonly Named[], has: ReadonlyMap<string, string>): string | null {
  const empty = roles.filter(({ id }) => !people.some((person) => person.id === has.get(id)));
  if (empty.length > 0) {
    // The list crosses out whoever had it, so only this can say what to do when that's everyone who's left.
    const last = empty.length === 1 ? empty[0]! : null;
    const help = last && people.map((person) => ({ person, words: wayOut(turns, roles, people, person, last, has) })).find(({ words }) => words !== "");
    return `${LIST.format(empty.map(({ name }) => name))} ${empty.length === 1 ? "is" : "are"} empty, so the sprint can't start yet.${help ? ` Whoever is left already had it.${help.words}` : ""}`;
  }
  for (const person of people) {
    const its = roles.filter(({ id }) => has.get(id) === person.id);
    if (its.length > turns.most) return `${person.name} has ${LIST.format(its.map(({ name }) => name))}. Give one to someone else first.`;
    for (const role of its) {
      const before = turns.hadIt(person.id, role.id);
      if (before) return `${person.name} ${had(role.name, before)}. Give it to someone who hasn't had it.`;
    }
    const out = its.length === 0 && people.length > roles.length ? turns.satOut(person.id) : null;
    if (out) return `${person.name} ${out.over ? "sat" : "sits"} out in Sprint ${out.sprint}. Give them a role, so someone else sits out.`;
  }
  return null;
}
