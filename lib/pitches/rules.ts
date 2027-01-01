// What fellows can pitch and rank, and until when. Pure, shared by the pages, the routes and the tests (docs/homework.md).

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
export const pickSchema = z.string().regex(/^((pitch|choice):[a-z0-9-]{1,40}|prep)$/, "Pick something from the list.").transform((value) => value as Picked);

/** The columns a pick is saved in. */
export const toColumns = (value: Picked | null) => ({ pitchId: value?.startsWith("pitch:") ? value.slice(6) : null, choiceId: value?.startsWith("choice:") ? value.slice(7) : null, prep: value === PREP.key });
export const fromColumns = (pitchId: string | null, choiceId: string | null, prep: boolean): Picked | null => (prep ? PREP.key : pitchId ? `pitch:${pitchId}` : choiceId ? `choice:${choiceId}` : null);

export const text = (most: number, needed: string) => z.string().trim().min(1, needed).max(most, `Keep it under ${most} characters.`);
export const maybe = (most: number) => z.string().trim().max(most, `Keep it under ${most} characters.`);

export const pitchSchema = z
  .strictObject({
    title: text(MAX.title, "Give it a title."),
    problem: text(MAX.problem, "Say what the problem is."),
    audience: text(MAX.audience, "Say who it's for."),
    canDo: z.array(text(MAX.canDo, `Write ${THINGS} things.`)).length(THINGS, `Write ${THINGS} things.`),
    solo: z.boolean(),
    lookingFor: maybe(MAX.lookingFor),
    credit: z.enum(["YES", "NO", "NOT_SURE"], { message: "Pick one." }),
  })
  .refine(({ solo, lookingFor }) => solo || lookingFor !== "", { path: ["lookingFor"], message: "Say who you're looking for, or that you want to build it alone." })
  // Someone who builds it alone isn't looking for anyone, whatever was in the box.
  .transform((pitch) => (pitch.solo ? { ...pitch, lookingFor: "" } : pitch));
export type PitchInput = z.output<typeof pitchSchema>;
/** What the section reads of a pitch. Never whether it's for class credit. */
export type PitchWords = Omit<PitchInput, "credit">;

/** At least this many choices, or all of them on a shorter list. */
export const LEAST_RANKED = 4;
export const MOST_RANKED = 10;
export const leastRanked = (list: readonly Picked[]) => Math.min(LEAST_RANKED, list.length);

/** `picks` is in order, the one they want most first. The server checks it against the list (voteProblem). */
export const voteSchema = z.strictObject({
  picks: z.array(pickSchema).min(1, "Rank your choices.").max(MOST_RANKED, `Rank at most ${MOST_RANKED}.`),
  reason: maybe(MAX.reason),
  teammates: maybe(MAX.teammates),
  work: z.array(z.enum(["FRONT_END", "BACK_END", "AI"])).transform((all) => WORKS.filter((one) => all.includes(one))),
  credit: z.enum(["YES", "NO", "NOT_SURE"], { message: "Pick one." }),
});
export type VoteInput = z.output<typeof voteSchema>;

/** What someone's own pitch says about their ranking. `off` is when an instructor took it off the list. */
export type OwnPitch = { credit: Credit | null; off: boolean };
/** Whoever pitched for class credit does that project, so they rank nothing. Unless it's off the list: then they rank like everyone else. */
export const isTheirProject = (own: OwnPitch | null | undefined) => own?.credit === "YES" && !own.off;

/** Whether to ask about teammates and what to work on. Not when interview prep is what they want most. */
export const asksForProject = (first: Picked | null | undefined) => first !== PREP.key;
/** Interview prep and class credit don't go together, because credit needs a project. */
export const creditNeedsProject = (picks: readonly (Picked | null)[], credit: Credit | null) => credit === "YES" && picks.includes(PREP.key);

/** Whether something in a saved vote isn't on the list anymore, so they have to pick again. */
export const pickIsGone = (picks: readonly (Picked | null)[], list: readonly Picked[]) => picks.length === 0 || picks.some((key) => key === null || !list.includes(key));

const PLACES = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"];
/** "third", from 1. */
export const placeInWords = (place: number) => PLACES[place - 1] ?? `${place}th`;

export type Field = "picks" | "reason" | "work";
/** What's wrong with a vote for someone who can pick from `list`. Null when it's fine. */
export function voteProblem({ picks, reason, work }: { picks: readonly (Picked | null)[]; reason: string; work: readonly Work[] }, list: readonly Picked[]): { field: Field; message: string } | null {
  if (picks.length > 0 && pickIsGone(picks, list)) return { field: "picks", message: "Something you ranked isn't on the list anymore. Take it out, or put something else there." };
  if (new Set(picks).size < picks.length) return { field: "picks", message: "Rank each choice once." };
  const least = leastRanked(list);
  if (picks.length < least) return { field: "picks", message: least === list.length ? (least === 1 ? "Rank the one choice there is." : `Rank all ${least} choices.`) : `Rank at least ${least} choices.` };
  if (picks.length > MOST_RANKED) return { field: "picks", message: `Rank at most ${MOST_RANKED}.` };
  if (reason === "") return { field: "reason", message: "Say why, in a sentence." };
  return asksForProject(picks[0]) && work.length === 0 ? { field: "work", message: "Pick at least one." } : null;
}

/** Until when. Null is without an end, because the next class has no date yet. */
export type Dates = { pitches: Date | null; votes: Date | null };
/** The section's own dates, or else both when the next class starts. */
export const datesOf = (set: { pitchesDueAt: Date; votesDueAt: Date } | null | undefined, nextClass: Date | null): Dates => (set ? { pitches: set.pitchesDueAt, votes: set.votesDueAt } : { pitches: nextClass, votes: nextClass });
export const isOpen = (until: Date | null, now: Date) => until === null || now < until;

const SIX_DAYS = 6 * 24 * 60 * 60 * 1000;
/** "Pitches close Friday at 5:00 PM. Rankings close Sunday at 5:00 PM." The day of the month is there too, unless it's in the next six days. */
export function datesInWords({ pitches, votes }: Dates, now: Date): string {
  const line = (what: string, at: Date | null) => {
    if (at === null) return `${what} close when the next class starts, which has no date yet.`;
    const soon = isOpen(at, now) && at.getTime() - now.getTime() < SIX_DAYS;
    return `${what} ${isOpen(at, now) ? "close" : "closed"} ${soon ? formatClassTime(at).replace(/,.* at /, " at ") : formatClassTime(at)}.`;
  };
  return pitches?.getTime() === votes?.getTime() ? line("Pitches and rankings", votes) : `${line("Pitches", pitches)} ${line("Rankings", votes)}`;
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

export type PitchToRead = PitchWords & { id: string; by: string };
export type Line = { id: string; title: string; about: string };

/** What a team was drafted for, as that says now. */
export type TeamFrom = { title: string; /** Who pitched it. Null for a choice of the list. */ by: string | null; /** What the list says about a choice. */ about: string; pitch: PitchWords | null };
/** The same for whoever changes the team, with what its form starts with. */
export type StaffTeamFrom = TeamFrom & { key: Picked; /** Nobody saved the team's form yet, so it starts with these. */ fresh: boolean; /** Empty is none. */ repoUrl: string; repoLabels: string[]; /** By id. */ partners: string[] };

/** What staff can say that a team is for: what's on the lists of its track now. */
export type TeamChoice = Omit<StaffTeamFrom, "fresh"> & { track: TrackName; sectionId: string };

/** All that a fellow sees. Nothing in it says how others voted. */
export type PitchPage = {
  /** ISO dates. `open` is as of when the server answered. */
  pitches: { until: string | null; open: boolean };
  votes: { until: string | null; open: boolean };
  own: (PitchWords & { id: string; updatedAt: string; /** Null from before the form asked. */ credit: Credit | null; /** An instructor took it off the list. */ off: boolean; /** When an instructor last took it off or put it back. */ offChangedAt?: string | null }) | null;
  /** Null in `picks` is where a pitch was that's gone. */
  vote: { picks: (Picked | null)[]; reason: string; teammates: string; work: Work[]; credit: Credit; updatedAt: string } | null;
  /** The others' pitches. */
  others: (PitchToRead & { /** Its writer changed it after this fellow last saved a vote for it. */ changed: boolean })[];
  lines: Line[];
  /** What the list says about interview prep. */
  prepAbout: string;
  /** They have a team in this semester and track, so they don't have to rank. */
  onTeam?: boolean;
  /** For a new pitch, from an earlier exercise. */
  start: { title: string; body: string } | null;
};

/** The two dates of a page. */
export const untilOf = ({ pitches, votes }: Pick<PitchPage, "pitches" | "votes">): Dates => ({ pitches: pitches.until === null ? null : new Date(pitches.until), votes: votes.until === null ? null : new Date(votes.until) });

/** Who picked a line of the list. Only for an instructor. */
export type PickedBy = { name: string; /** From 1. */ rank: number; /** Not in the section now. */ away: boolean };
/** How big its team is, and what the form of that team starts with. */
export type LineStarts = { sizes: { min: number; max: number }; /** Empty is none. */ repoUrl: string; repoLabels: string[]; /** By id. */ partners: string[] };
export type ListLine = Line & { hidden: boolean; updatedAt: string; /** Null for a TA. */ pickedBy: PickedBy[] | null; /** Only for whoever changes the list. */ starts?: LineStarts };

/** A pitch of the section, also one that an instructor took off the list. */
export type ListedPitch = PitchToRead & { off: boolean; /** The teams that were put together for it, for whoever may take it off. */ teams?: string[]; /** Its writer has a team in this semester and track. For the same people. */ writerOnTeam?: boolean; credit?: Credit | null; /** Null for a TA. */ pickedBy: PickedBy[] | null };

/** A section's side of it, for its TA and its instructors. */
export type ProjectsPage = {
  section: { id: string; name: string; slug: string };
  mayChange: boolean;
  /** Null for whoever doesn't see votes. */
  picksHref: string | null;
  item: { title: string; week: number; slug: string; out: boolean } | null;
  dates: { pitches: string | null; votes: string | null; /** As of when the server answered. */ open: { pitches: boolean; votes: boolean }; /** False while both are the next class. */ set: boolean; /** For the boxes, on New York's clock. */ clocks: { pitches: string; votes: string } };
  lines: ListLine[];
  /** The EPL partners of the cohort, by name. Only for whoever changes the list. */
  partners?: { id: string; name: string }[];
  /** Interview prep, which is on every list. `saved` is the instructor's own words, or null for the usual ones. */
  prep: { about: string; saved: string | null; pickedBy: PickedBy[] | null };
  /** By title. `credit` isn't there for a TA. */
  pitches: ListedPitch[];
  /** Other sections with a list, for an instructor while this one is empty. */
  copyFrom: { id: string; name: string; count: number }[];
};

/** Why something they picked isn't on the list now. */
export type Off = "withdrawn" | "hidden" | "away" | "gone";
export type PickToRead = { key: Picked; title: string; /** Who pitched it. */ by: string | null; off: Off | null };
export type PersonsPicks = {
  userId: string;
  name: string;
  /** What they ranked, in order. Null where nothing is left of it. Only their own pitch when that's their project. */
  picks: (PickToRead | null)[];
  pitched: boolean;
  /** An instructor took their pitch off the list. */
  pitchOff: boolean;
  /** What they said on their pitch. Null without one, or from before the form asked. */
  pitchCredit: Credit | null;
  /** They pitched for class credit, so they do that project and rank nothing. */
  theirs: boolean;
  /** They need class credit and want interview prep most, and credit needs a project. */
  creditNeedsProject: boolean;
  vote: { reason: string; teammates: string; work: Work[]; credit: Credit } | null;
  /** The teams of this track they're on now, by name. */
  teams: string[];
};
/** `usual` is what the sizes are when nobody set them. `owner` is whoever pitched it for class credit, and they're always on it. */
export type DraftOption = { key: Picked; title: string; by: string | null; sizes: { min: number; max: number }; usual: { min: number; max: number }; owner: string | null; /** Whoever pitched it to build it alone. */ alone: string | null };
export type PicksPage = {
  /** When it was loaded. A draft says so when it's saved, because it goes by what everyone wanted then. */
  asOf: string;
  section: { id: string; name: string; slug: string };
  item: { title: string } | null;
  votesUntil: string | null;
  votesOpen: boolean;
  people: PersonsPicks[];
  /** What's on the list, and what's off it that someone ranked. `places` has how many put it first, second and so on. */
  totals: (PickToRead & { places: number[] })[];
  /** What teams can be drafted for: everything that's on the list now. */
  options: DraftOption[];
  teams: { id: string; name: string; members: number; noProject: boolean; /** What it was put together for. */ for?: Picked | null }[];
  /** This section's team for fellows without a project. Null until someone adds it. */
  unassigned: { name: string; members: number } | null;
  /** What a new team needs. */
  place: { cohortId: string; term: TermName; track: TrackName };
  /** Where teams are added and changed. */
  teamsHref: string;
  /** Where they came from. Null for staff who don't teach it. */
  listHref: string | null;
};
