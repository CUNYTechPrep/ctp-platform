// What fellows can pitch and vote for, and until when. Pure, shared by the pages, the routes and the tests (docs/homework.md).

import { z } from "zod";

import { formatClassTime } from "../homework/weeks";
import type { TrackName } from "../permissions";
import type { TermName } from "../semesters";

export const MAX = { title: 80, problem: 1500, audience: 300, canDo: 200, lookingFor: 300, reason: 300, teammates: 200, about: 300 } as const;
/** A pitch says this many things that people can do with it. */
export const THINGS = 3;
export const MAX_CHOICES = 40;

export const WORK = { FRONT_END: "Front end", BACK_END: "Back end", AI: "AI features" } as const;
export type Work = keyof typeof WORK;
export const CREDIT = { YES: "Yes", NO: "No", NOT_SURE: "Not sure yet" } as const;
export type Credit = keyof typeof CREDIT;
export const WORKS = Object.keys(WORK) as Work[];
export const CREDITS = Object.keys(CREDIT) as Credit[];

/** Every section can vote for it, so it isn't a line of a list. An instructor changes only what it says about it. */
export const PREP = { key: "prep", title: "Interview prep, no project", about: "Practice problems and mock interviews instead of a project." } as const;

/** One thing to pick: a pitch, a line of the section's list, or interview prep. */
export type Picked = `pitch:${string}` | `choice:${string}` | typeof PREP.key;
const pick = z.string().regex(/^((pitch|choice):[a-z0-9-]{1,40}|prep)$/, "Pick something from the list.").transform((value) => value as Picked);

/** The columns a pick is saved in. */
export const toColumns = (value: Picked | null) => ({ pitchId: value?.startsWith("pitch:") ? value.slice(6) : null, choiceId: value?.startsWith("choice:") ? value.slice(7) : null, prep: value === PREP.key });
export const fromColumns = (pitchId: string | null, choiceId: string | null, prep: boolean): Picked | null => (prep ? PREP.key : pitchId ? `pitch:${pitchId}` : choiceId ? `choice:${choiceId}` : null);

const text = (most: number, needed: string) => z.string().trim().min(1, needed).max(most, `Keep it under ${most} characters.`);
const maybe = (most: number) => z.string().trim().max(most, `Keep it under ${most} characters.`);

export const pitchSchema = z
  .strictObject({
    title: text(MAX.title, "Give it a title."),
    problem: text(MAX.problem, "Say what the problem is."),
    audience: text(MAX.audience, "Say who it's for."),
    canDo: z.array(text(MAX.canDo, `Write ${THINGS} things.`)).length(THINGS, `Write ${THINGS} things.`),
    solo: z.boolean(),
    lookingFor: maybe(MAX.lookingFor),
  })
  .refine(({ solo, lookingFor }) => solo || lookingFor !== "", { path: ["lookingFor"], message: "Say who you're looking for, or that you want to build it alone." })
  // Someone who builds it alone isn't looking for anyone, whatever was in the box.
  .transform((pitch) => (pitch.solo ? { ...pitch, lookingFor: "" } : pitch));
export type PitchInput = z.output<typeof pitchSchema>;

/** `first` comes after their own pitch, when they have one. The server checks what's needed then (voteProblem). */
export const voteSchema = z.strictObject({
  first: pick,
  second: pick.nullable(),
  reason: maybe(MAX.reason),
  teammates: maybe(MAX.teammates),
  work: z.array(z.enum(["FRONT_END", "BACK_END", "AI"])).transform((all) => WORKS.filter((one) => all.includes(one))),
  credit: z.enum(["YES", "NO", "NOT_SURE"], { message: "Pick one." }),
});
export type VoteInput = z.output<typeof voteSchema>;

/** What someone wants, the best one first. Their own pitch comes before anything they voted for. */
export const ranked = (own: Picked | null, vote: { first: Picked | null; second: Picked | null } | null): (Picked | null)[] => (own ? [own, vote?.first ?? null] : [vote?.first ?? null, vote?.second ?? null]);

/** Whether to ask about teammates and what to work on. Not when interview prep is what they want most. */
export const asksForProject = (first: Picked | null, hasPitch: boolean) => hasPitch || first !== PREP.key;
/** Interview prep and class credit don't go together, because credit needs a project. */
export const creditNeedsProject = (picks: readonly (Picked | null)[], credit: Credit | null) => credit === "YES" && picks.includes(PREP.key);

/** Whether something in a saved vote isn't on the list anymore, so they have to pick again. */
export function pickIsGone({ first, second }: { first: Picked | null; second: Picked | null }, list: readonly Picked[], hasPitch: boolean): boolean {
  const off = (key: Picked | null) => key === null || !list.includes(key);
  return off(first) || (!hasPitch && second !== null && list.length > 1 && off(second));
}

export type Field = "first" | "second" | "reason" | "work";
/** What's wrong with a vote for someone who can pick from `list`, which doesn't have their own pitch. Null when it's fine. */
export function voteProblem({ first, second, reason, work }: { first: Picked; second: Picked | null; reason: string; work: readonly Work[] }, list: readonly Picked[], hasPitch: boolean): { field: Field; message: string } | null {
  const noWork = asksForProject(first, hasPitch) && work.length === 0 ? ({ field: "work", message: "Pick at least one." } as const) : null;
  if (!list.includes(first)) return { field: "first", message: "That one isn't on the list anymore. Pick another." };
  if (hasPitch) return second === null ? noWork : { field: "second", message: "Your pitch is your first choice, so there's only one more to pick." };
  if (second === null && list.length > 1) return { field: "second", message: "Pick a second choice too." };
  if (second === first) return { field: "second", message: "Pick two different ones." };
  if (second !== null && !list.includes(second)) return { field: "second", message: "That one isn't on the list anymore. Pick another." };
  return reason === "" ? { field: "reason", message: "Say why, in a sentence." } : noWork;
}

/** Until when. Null is without an end, because the next class has no date yet. */
export type Dates = { pitches: Date | null; votes: Date | null };
/** The section's own dates, or else both when the next class starts. */
export const datesOf = (set: { pitchesDueAt: Date; votesDueAt: Date } | null | undefined, nextClass: Date | null): Dates => (set ? { pitches: set.pitchesDueAt, votes: set.votesDueAt } : { pitches: nextClass, votes: nextClass });
export const isOpen = (until: Date | null, now: Date) => until === null || now < until;

const SIX_DAYS = 6 * 24 * 60 * 60 * 1000;
/** "Pitches close Friday at 5:00 PM. Votes close Sunday at 5:00 PM." The day of the month is there too, unless it's in the next six days. */
export function datesInWords({ pitches, votes }: Dates, now: Date): string {
  const line = (what: string, at: Date | null) => {
    if (at === null) return `${what} close when the next class starts, which has no date yet.`;
    const soon = isOpen(at, now) && at.getTime() - now.getTime() < SIX_DAYS;
    return `${what} ${isOpen(at, now) ? "close" : "closed"} ${soon ? formatClassTime(at).replace(/,.* at /, " at ") : formatClassTime(at)}.`;
  };
  return pitches?.getTime() === votes?.getTime() ? line("Pitches and votes", votes) : `${line("Pitches", pitches)} ${line("Votes", votes)}`;
}

/** Whoever needs it for a class first, and whoever doesn't last. Someone who didn't vote didn't say. */
export const creditOrder = (credit: Credit | null) => (credit === "YES" ? 0 : credit === "NO" ? 2 : 1);

/** Where a new pitch starts: what they wrote about their idea, cut between two words when it's longer than the box. */
export function startWith(body: string): string {
  const all = body.trim();
  if (all.length <= MAX.problem) return all;
  const cut = all.slice(0, MAX.problem);
  return cut.slice(0, Math.max(cut.search(/\s\S*$/), MAX.problem / 2)).trimEnd();
}

// --- What the pages get ----------------------------------------------------------

export type PitchToRead = PitchInput & { id: string; by: string };
export type Line = { id: string; title: string; about: string };

/** All that a fellow sees. Nothing in it says how others voted. */
export type PitchPage = {
  /** ISO dates. `open` is as of when the server answered. */
  pitches: { until: string | null; open: boolean };
  votes: { until: string | null; open: boolean };
  own: (PitchInput & { id: string; updatedAt: string }) | null;
  vote: { first: Picked | null; second: Picked | null; reason: string; teammates: string; work: Work[]; credit: Credit; updatedAt: string } | null;
  /** The others' pitches. */
  others: (PitchToRead & { /** Its writer changed it after this fellow last saved a vote for it. */ changed: boolean })[];
  lines: Line[];
  /** What the list says about interview prep. */
  prepAbout: string;
  /** For a new pitch, from an earlier exercise. */
  start: { title: string; body: string } | null;
};

/** The two dates of a page. */
export const untilOf = ({ pitches, votes }: Pick<PitchPage, "pitches" | "votes">): Dates => ({ pitches: pitches.until === null ? null : new Date(pitches.until), votes: votes.until === null ? null : new Date(votes.until) });

/** Who picked a line of the list. Only for an instructor. */
export type PickedBy = { name: string; rank: 1 | 2; /** Not in the section now. */ away: boolean };
export type ListLine = Line & { hidden: boolean; updatedAt: string; /** Null for a TA. */ pickedBy: PickedBy[] | null };

/** A section's side of it, for its TA and its instructors. */
export type ProjectsPage = {
  section: { id: string; name: string; slug: string };
  mayChange: boolean;
  /** Null for whoever doesn't see votes. */
  picksHref: string | null;
  item: { title: string; week: number; slug: string; out: boolean } | null;
  dates: { pitches: string | null; votes: string | null; /** As of when the server answered. */ open: { pitches: boolean; votes: boolean }; /** False while both are the next class. */ set: boolean; /** For the boxes, on New York's clock. */ clocks: { pitches: string; votes: string } };
  lines: ListLine[];
  /** Interview prep, which is on every list. `saved` is the instructor's own words, or null for the usual ones. */
  prep: { about: string; saved: string | null; pickedBy: PickedBy[] | null };
  pitches: PitchToRead[];
  /** Other sections with a list, for an instructor while this one is empty. */
  copyFrom: { id: string; name: string; count: number }[];
};

const lineId = z.string().min(1).max(40);
const words = { title: text(MAX.title, "Give it a title."), about: maybe(MAX.about) };
const clock = z.string().max(20);
export const listChangeSchema = z.discriminatedUnion("do", [
  z.strictObject({ do: z.literal("add"), ...words }),
  z.strictObject({ do: z.literal("edit"), id: lineId, ...words, /** The save it builds on. */ expected: z.iso.datetime() }),
  z.strictObject({ do: z.literal("prep"), about: words.about, /** The words it builds on. */ expected: z.string().max(MAX.about).nullable() }),
  z.strictObject({ do: z.literal("hide"), id: lineId, hidden: z.boolean() }),
  z.strictObject({ do: z.literal("move"), id: lineId, by: z.union([z.literal(-1), z.literal(1), z.literal("top")]) }),
  z.strictObject({ do: z.literal("remove"), id: lineId }),
  z.strictObject({ do: z.literal("copy"), from: lineId }),
  z.strictObject({ do: z.literal("dates"), pitches: clock, votes: clock }),
]);
export type ListChange = z.output<typeof listChangeSchema>;

/** Why something they picked isn't on the list now. */
export type Off = "withdrawn" | "hidden" | "away" | "gone";
export type PickToRead = { key: Picked; title: string; /** Who pitched it. */ by: string | null; off: Off | null };
export type PersonsPicks = {
  userId: string;
  name: string;
  /** Null where they picked nothing, or where nothing is left of it. */
  picks: (PickToRead | null)[];
  pitched: boolean;
  /** They need class credit and picked interview prep, and credit needs a project. */
  creditNeedsProject: boolean;
  vote: { reason: string; teammates: string; work: Work[]; credit: Credit } | null;
  /** The teams of this track they're on now, by name. */
  teams: string[];
};
export type PicksPage = {
  section: { id: string; name: string; slug: string };
  item: { title: string } | null;
  votesUntil: string | null;
  votesOpen: boolean;
  people: PersonsPicks[];
  totals: (PickToRead & { first: number; second: number })[];
  teams: { id: string; name: string; members: number; noProject: boolean }[];
  /** This section's team for fellows without a project. Null until someone adds it. */
  unassigned: { name: string; members: number } | null;
  /** What a new team needs. */
  place: { cohortId: string; term: TermName; track: TrackName };
  /** Where teams are added and changed. */
  teamsHref: string;
  /** Where they came from. Null for staff who don't teach it. */
  listHref: string | null;
};
