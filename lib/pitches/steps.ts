// Pitching and ranking in steps, each with an address of its own, and the choices the way they show them.
// Pure, shared by the pages, the bar and the tests (docs/homework.md).

import { leastRanked, pickIsGone, placeInWords, PREP, type Picked, type PitchPage, type PitchWords } from "./rules";

export type Step = "pitch" | "read" | "rank" | "about-you";
/** Where the steps are. `inSection` is "?section=friday" for staff who can pick one, or empty. */
export type Flow = { week: number; slug: string; inSection: string };

const start = ({ week, slug }: Flow) => `/homework/week/${week}/${slug}`;

/** The first step is the page of the homework itself. `show` is what to read there. */
export function stepHref(flow: Flow, step: Step, show?: Picked): string {
  const search = new URLSearchParams(flow.inSection);
  if (show) search.set("show", show);
  return `${start(flow)}${step === "pitch" ? "" : `/${step}`}${search.size > 0 ? `?${search}` : ""}`;
}

/** Whether a page is one of the steps, so it has what they filled in. */
export const isAStep = (flow: Flow, { pathname }: Pick<URL, "pathname">) => pathname === start(flow) || pathname.startsWith(`${start(flow)}/`);

export type StepOfBar = { text: string; is: "done" | "here" | "ahead"; href?: string };
export type Along = {
  /** There's a ranking to make, or one to look back at. Not for staff, and not for whoever pitched for class credit. */
  ranks: boolean;
  /** What they ranked is enough to go on with. */
  ranked: boolean;
  /** The platform has their ranking. */
  turnedIn: boolean;
  /** Staff, who aren't put on a team. */
  looking: boolean;
};

/** The line in the bar. A step they can't open yet has no address, and one that isn't for them isn't there. */
export function stepsOfBar(flow: Flow, here: Step, { ranks, ranked, turnedIn, looking }: Along): StepOfBar[] {
  const all: { step: Step; text: string; opens: boolean }[] = [
    { step: "pitch", text: "Pitch", opens: true },
    { step: "read", text: "Read", opens: true },
    ...(ranks ? [{ step: "rank" as const, text: "Rank", opens: true }, { step: "about-you" as const, text: "About you", opens: ranked }] : []),
  ];
  const at = all.findIndex(({ step }) => step === here);
  /** They went past it. The ranking only counts when it's long enough, because the questions can be opened by their address. */
  const past = (step: Step, index: number) => index < at && (step !== "rank" || ranked);
  return [
    ...all.map(({ step, text, opens }, index): StepOfBar => ({ text, is: index === at ? "here" : past(step, index) || turnedIn ? "done" : "ahead", ...((opens || index === at) && { href: stepHref(flow, step) }) })),
    // The platform doesn't say here who's on which team. That's on their dashboard, once someone put them on one.
    ...(looking ? [] : [{ text: "Your team", is: "ahead" as const }]),
  ];
}

/** One thing to rank. */
export type Option = {
  key: Picked;
  title: string;
  /** Said out loud, because two pitches can have the same title. */
  name: string;
  /** Who pitched it. Null for a line of the list. */
  by: string | null;
  /** Somebody else's, who wants to build it alone. */
  alone: boolean;
  /** The whole pitch, or else what the instructor wrote about it. */
  pitch: PitchWords | null;
  about: string;
  /** Its writer changed it after they ranked it. */
  changed: boolean;
};

/** Everything on their list, in the order that the steps show it. Their own pitch is first, and nobody picks it for them. */
export function optionsOf({ own, others, lines, prepAbout }: Pick<PitchPage, "own" | "others" | "lines" | "prepAbout">): Option[] {
  return [
    ...(own ? [{ key: `pitch:${own.id}` as const, title: own.title, name: `${own.title}, your pitch`, by: "Your own pitch", alone: false, pitch: own, about: "", changed: false }] : []),
    ...others.map((pitch) => ({ key: `pitch:${pitch.id}` as const, title: pitch.title, name: `${pitch.title}, by ${pitch.by}`, by: `Pitched by ${pitch.by}`, alone: pitch.solo, pitch, about: "", changed: pitch.changed })),
    ...lines.map(({ id, title, about }) => ({ key: `choice:${id}` as const, title, name: title, by: null, alone: false, pitch: null, about, changed: false })),
    { key: PREP.key, title: PREP.title, name: PREP.title, by: null, alone: false, pitch: null, about: prepAbout, changed: false },
  ];
}

/** Adds a choice at the end, or in a place that's empty now, because that's the one they have to fill. `place` is where it went, from 1. */
export function addPick(picks: readonly (Picked | null)[], key: Picked, list: readonly Picked[]): { picks: (Picked | null)[]; place: number } {
  const empty = picks.findIndex((one) => one === null || !list.includes(one));
  return empty === -1 ? { picks: [...picks, key], place: picks.length + 1 } : { picks: picks.map((one, index) => (index === empty ? key : one)), place: empty + 1 };
}

/** "Garden map is your third choice now." */
export const isNow = (name: string, place: number) => `${name} is your ${placeInWords(place)} choice now.`;

const NUMBERS = ["no", "one", "two", "three", "four"];
/** The title of the step where they rank. */
export function howManyToRank(list: readonly Picked[]): string {
  const least = leastRanked(list);
  return least < list.length ? `Rank at least ${NUMBERS[least]} choices.` : least === 1 ? "There's one choice to rank." : `Rank all ${NUMBERS[least]} choices.`;
}

/** What the step with the ranking says about one that they turned in before. Null when it's fine as it is. */
export function rankAgain(saved: readonly (Picked | null)[] | null, list: readonly Picked[]): string | null {
  if (saved === null) return null;
  const still = "Your homework still counts as turned in.";
  if (pickIsGone(saved, list)) return `Something you ranked isn't on the list anymore. Put another choice there, and save it on the next step. ${still}`;
  return saved.length < leastRanked(list) ? `The list is longer now. Rank at least ${leastRanked(list)}, and save it on the next step. ${still}` : null;
}
