// Who was in class, and what it means. A meeting can mark who came, late or not, whose camera was on, and who spoke. Whoever
// teaches the class can change each of those, and an absence, or a camera that was off, stays open until they pick "Excused" or "Unexcused". A class counts for nothing until it's confirmed. Pure, for the pages,
// the service and the stories.

import { z } from "zod";

import type { AttendanceBy, AttendanceState, ExcuseStatus } from "../../generated/prisma/enums";
import type { TrackName } from "../permissions";
import { sprintWeeks } from "../team-badges/board";
import { TEAM_BADGES } from "../team-badges/sets";

export const MAX_REASON = 200;
/** How long before a class its marks can start, so a TA can get going while people come in. */
export const EARLY = 60 * 60 * 1000;
/** After it starts. A class is over by then, and whoever marked it had time to confirm it. */
export const OVER = 3 * 60 * 60 * 1000;

export type Mark = {
  state: AttendanceState | null;
  excused: boolean | null;
  reason: string;
  cameraOff: boolean;
  cameraExcused: boolean | null;
  tookPart: boolean;
  /** How much of the time their camera was on, in percent. Null when no meeting said so. */
  cameraShare: number | null;
  /** Who set it. The meeting never changes what a person tapped. */
  stateBy: AttendanceBy | null;
  cameraBy: AttendanceBy | null;
  partBy: AttendanceBy | null;
  /** They asked afterwards to be excused. */
  ask: { status: ExcuseStatus; reason: string; at: string } | null;
};
export const NO_MARK: Mark = { state: null, excused: null, reason: "", cameraOff: false, cameraExcused: null, tookPart: false, cameraShare: null, stateBy: null, cameraBy: null, partBy: null, ask: null };

/** An excuse that's there before the class: it's an absence unless they come after all. */
export const isExcusedAhead = ({ state, excused }: Pick<Mark, "state" | "excused">) => state === null && excused === true;
export const isInClass = ({ state }: Pick<Mark, "state">) => state === "HERE" || state === "LATE";

/** What a section says about late and cameras. `cameraShare` is in percent, and with 0 no camera counts as off. */
export const rulesSchema = z.object({ lateAfter: z.number().int().min(0).max(60), cameraShare: z.number().int().min(0).max(100) }).strict();
export type ClassRules = z.infer<typeof rulesSchema>;

/** What the meeting says about someone. Nothing about an absence: that's for whoever teaches the class. */
const seenSchema = z.object({ userId: z.string().min(1).max(64), state: z.enum(["HERE", "LATE"]).optional(), cameraOff: z.boolean().optional(), cameraShare: z.number().int().min(0).max(100).optional(), tookPart: z.literal(true).optional() }).strict();
export type Seen = z.infer<typeof seenSchema>;

/** What of it changes the mark. Never what a person tapped, and never the camera of someone whose camera can be off. */
export function fromMeeting(mark: Mark, seen: Omit<Seen, "userId">, { cameraFree, inPerson }: { cameraFree: boolean; inPerson: boolean }): Partial<Mark> {
  const state = mark.state === null && seen.state ? { state: seen.state, stateBy: "MEETING" as const } : {};
  if (!isInClass({ ...mark, ...state })) return {};
  const part = seen.tookPart && !mark.tookPart && mark.partBy === null ? { tookPart: true, partBy: "MEETING" as const } : {};
  if (cameraFree || inPerson) return { ...state, ...part };
  const share = seen.cameraShare !== undefined && seen.cameraShare !== mark.cameraShare ? { cameraShare: seen.cameraShare } : {};
  const theirs = mark.cameraBy === "MEETING" || (mark.cameraBy === null && !mark.cameraOff);
  const camera = theirs && seen.cameraOff !== undefined && (seen.cameraOff !== mark.cameraOff || mark.cameraBy === null) ? { cameraOff: seen.cameraOff, cameraExcused: null, cameraBy: "MEETING" as const } : {};
  return { ...state, ...part, ...share, ...camera };
}

/** Without what the meeting said, for a name that turned out to be someone else's. */
export const withoutMeeting = (mark: Mark): Partial<Mark> => ({
  cameraShare: null,
  ...(mark.stateBy === "MEETING" ? { state: null, stateBy: null } : {}),
  ...(mark.cameraBy === "MEETING" ? { cameraOff: false, cameraExcused: null, cameraBy: null } : {}),
  ...(mark.partBy === "MEETING" ? { tookPart: false, partBy: null } : {}),
});

/** "From the meeting: late, took part. Camera on 40% of the time." Null when it said nothing. */
export function meetingInWords(mark: Mark, inPerson: boolean): string | null {
  const parts = [mark.stateBy === "MEETING" && (mark.state === "LATE" ? "late" : "here"), !inPerson && mark.cameraBy === "MEETING" && mark.cameraOff && "camera off", mark.partBy === "MEETING" && mark.tookPart && "took part"].filter(Boolean);
  const share = !inPerson && isInClass(mark) && mark.cameraShare !== null ? shareInWords(mark.cameraShare) : null;
  return [parts.length > 0 && `From the meeting: ${parts.join(", ")}.`, share].filter(Boolean).join(" ") || null;
}
export const shareInWords = (share: number) => `Camera on ${share}% of the time.`;

export type Needs = "mark" | "absence" | "camera";
/** What's still open for one fellow before the class can be confirmed, or null. */
export function needs(mark: Mark, inPerson: boolean): Needs | null {
  if (mark.state === null) return isExcusedAhead(mark) ? null : "mark";
  if (mark.state === "ABSENT") return mark.excused === null ? "absence" : null;
  return !inPerson && mark.cameraOff && mark.cameraExcused === null ? "camera" : null;
}

/** What still has to happen before a class can be confirmed, in words. Null when nothing does. */
export function openInWords(marks: readonly Mark[], inPerson: boolean): string | null {
  const count = (what: Needs) => marks.filter((mark) => needs(mark, inPerson) === what).length;
  const [mark, absence, camera] = [count("mark"), count("absence"), count("camera")];
  const people = (number: number, one: string, more: string) => (number === 0 ? [] : [`${number} ${number === 1 ? one : more}`]);
  const open = [...people(mark, "person isn't marked", "people aren't marked"), ...people(absence, "absence needs Excused or Unexcused", "absences need Excused or Unexcused"), ...people(camera, "camera needs Excused or Unexcused", "cameras need Excused or Unexcused")];
  return open.length === 0 ? null : `${new Intl.ListFormat("en").format(open)}.`;
}

/** What a class that's confirmed says about someone. An absence says nothing until someone picks, and a camera isn't counted until then. */
export type Outcome = "here" | "late" | "excused" | "unexcused" | "camera-excused" | "camera-unexcused";
export function outcomeOf(mark: Mark, inPerson: boolean): Outcome | null {
  if (mark.state === "ABSENT" || isExcusedAhead(mark)) return mark.excused === null ? null : mark.excused ? "excused" : "unexcused";
  if (mark.state === null) return null;
  if (!inPerson && mark.cameraOff && mark.cameraExcused !== null) return mark.cameraExcused ? "camera-excused" : "camera-unexcused";
  return mark.state === "LATE" ? "late" : "here";
}
/** Only these two stand in the way of a level, and only from a class that's confirmed. */
export const isFlag = (outcome: Outcome | null) => outcome === "unexcused" || outcome === "camera-unexcused";

/** One class a week, from classes in order: the one that says something about them, over the one of a section they weren't in yet. */
export function onePerWeek<T extends { week: number; sectionId: string; outcome: Outcome | null }>(classes: readonly T[], sectionId: string): T[] {
  const counts = (one: T) => (one.outcome === null ? 0 : 2) + (one.sectionId === sectionId ? 1 : 0);
  const best = new Map<number, T>();
  for (const one of classes) {
    const there = best.get(one.week);
    if (!there || counts(one) > counts(there)) best.set(one.week, one);
  }
  return [...best.values()];
}

/** What a fellow sees of one class. */
export type OwnClass = { id: string; week: number; startsAt: Date; inPerson: boolean; /** Not marked until the class is confirmed. */ outcome: Outcome | null; /** They're excused, and the class isn't confirmed yet. */ excusedAhead: boolean; reason: string; ask: Mark["ask"]; /** Without an outcome they weren't marked, and won't be by itself. */ confirmed: boolean; /** Only once the class is confirmed. */ cameraShare: number | null };

const DAY = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "long", month: "long", day: "numeric" });
/** "Friday, February 5", always New York time. */
export const classDay = (date: Date) => DAY.format(date);

const OUTCOMES: Record<Outcome, string> = { here: "Here", late: "Late", excused: "Excused absence", unexcused: "Unexcused absence", "camera-excused": "Camera off, excused", "camera-unexcused": "Camera off, unexcused" };
export const outcomeInWords = (own: Pick<OwnClass, "outcome" | "excusedAhead" | "startsAt" | "confirmed">, now: Date) => (own.outcome ? OUTCOMES[own.outcome] : own.excusedAhead ? "Excused" : own.confirmed ? "No mark. Were you in this class? Tell your TA." : own.startsAt > now ? "Coming up" : "Not marked yet");

/**
 * The classes a level that's given after `sprint` looks at: that sprint's. An absence can't be made up, so it holds up
 * one sprint's promotion and not the ones after it.
 */
export const heldBack = (flagged: readonly number[], weeks: readonly number[]) => flagged.some((week) => weeks.includes(week));

/** The weeks whose flags matter now: the sprint that was over last, and the one that's running. All of them on a track without sprints. */
export function weeksThatMatter(track: TrackName, lastOver: readonly number[] | null): (week: number) => boolean {
  const sprints = TEAM_BADGES[track]?.sprints;
  if (!sprints) return () => true;
  const over = lastOver?.at(-1) ?? 0;
  const next = Array.from({ length: sprints.count }, (_, at) => sprintWeeks(sprints, at + 1)).find((weeks) => weeks.at(-1)! > over);
  const all = [...(lastOver ?? []), ...(next ?? [])];
  return (week) => all.includes(week);
}

// Taking part. It's there to call on people who haven't spoken, and counts for nothing.

export type InClass = { userId: string; name: string; mark: Mark; /** They aren't called on in this class. */ quiet: boolean; /** The last class before this one that they took part in. */ lastPart: number | null };

/** Who's here and hasn't taken part yet, whoever it's been longest for first. Never someone who's excused from speaking. */
export const yetToTakePart = <T extends InClass>(people: readonly T[]): T[] => people.filter(({ mark, quiet }) => isInClass(mark) && !mark.tookPart && !quiet).sort((a, b) => (a.lastPart ?? 0) - (b.lastPart ?? 0) || a.name.localeCompare(b.name));

/** First names for a screen that everyone sees. Two with the same one get as much of the last word as it takes to tell them apart. */
export function firstNames(people: readonly { userId: string; name: string }[]): { userId: string; name: string }[] {
  const parts = people.map(({ userId, name }) => ({ userId, words: name.trim().split(/\s+/) }));
  const first = (words: string[]) => words[0]!.toLowerCase();
  const last = (words: string[]) => (words.length > 1 ? [...words.at(-1)!] : []);
  return parts.map(({ userId, words }) => {
    const others = parts.filter((one) => one.userId !== userId && first(one.words) === first(words)).map((one) => last(one.words).join("").toLowerCase());
    const mine = last(words);
    if (others.length === 0 || mine.length === 0) return { userId, name: words[0]! };
    const at = mine.findIndex((_, index) => !others.some((other) => other.startsWith(mine.slice(0, index + 1).join("").toLowerCase())));
    const letters = at < 0 ? mine : mine.slice(0, at + 1);
    return { userId, name: `${words[0]} ${letters[0]!.toUpperCase()}${letters.slice(1).join("")}${letters.length < mine.length ? "." : ""}` };
  });
}

/** The first names on the wheel, from A to Z. They're told apart from everyone in the class, so nobody has the name of someone who isn't on it. */
export function onTheWheel(people: readonly InClass[]): { userId: string; name: string }[] {
  const on = new Set(yetToTakePart(people).map(({ userId }) => userId));
  return firstNames(people).filter(({ userId }) => on.has(userId)).sort((a, b) => a.name.localeCompare(b.name));
}

/** One of them, each as likely as the others. */
export function pickOne(count: number, random: () => number = () => crypto.getRandomValues(new Uint32Array(1))[0]!): number {
  const limit = 2 ** 32 - (2 ** 32 % count);
  let number = random();
  while (number >= limit) number = random();
  return number % count;
}

const userId = z.string().min(1).max(64);
/** One thing a TA or an instructor does on the page of a class. */
export const changeSchema = z.discriminatedUnion("do", [
  z.object({ do: z.literal("mark"), userId, state: z.enum(["HERE", "LATE", "ABSENT"]).nullable() }).strict(),
  z.object({ do: z.literal("excuse"), userId, excused: z.boolean().nullable(), reason: z.string().trim().max(MAX_REASON).optional() }).strict(),
  z.object({ do: z.literal("camera"), userId, off: z.boolean() }).strict(),
  z.object({ do: z.literal("camera-excuse"), userId, excused: z.boolean().nullable() }).strict(),
  z.object({ do: z.literal("took-part"), userId, tookPart: z.boolean() }).strict(),
  /** Until the end of this class, until a week, or until null, which is the rest of the semester. `off` takes it away. */
  z.object({ do: z.literal("exception"), userId, kind: z.enum(["CAMERA", "SPEAKING"]), off: z.boolean(), untilWeek: z.number().int().min(1).max(99).nullable() }).strict(),
  z.object({ do: z.literal("answer"), userId, approve: z.boolean(), askedAt: z.iso.datetime() }).strict(),
  /** From the page, while it follows the meeting. */
  z.object({ do: z.literal("meeting"), people: z.array(seenSchema).min(1).max(200) }).strict(),
  z.object({ do: z.literal("forget-meeting"), userId }).strict(),
  z.object({ do: z.literal("everyone-here") }).strict(),
  z.object({ do: z.literal("undo-here"), userIds: z.array(userId).max(200) }).strict(),
  z.object({ do: z.literal("in-person"), inPerson: z.boolean() }).strict(),
  z.object({ do: z.literal("confirm") }).strict(),
  z.object({ do: z.literal("open-again") }).strict(),
]);
export type ClassChange = z.infer<typeof changeSchema>;

export type ClassPerson = InClass & { /** Their camera can be off in this class. */ cameraFree: boolean; cameraFrom: number | null; cameraUntil: number | null; quietFrom: number | null; quietUntil: number | null };
/** The weeks someone's camera can be off, or that they aren't called on. Without an end it's the rest of the semester. */
export type Weeks = { fromWeek: number; untilWeek: number | null };

/** What picking an end on the page of one class leaves. One that starts later stays, with the weeks between: a pick in an older class never ends it. */
export function weeksAfter(there: Weeks | null, week: number, untilWeek: number | null): Weeks {
  if (!there) return { fromWeek: week, untilWeek };
  if (there.fromWeek > week) return { fromWeek: week, untilWeek: there.untilWeek === null || untilWeek === null ? null : Math.max(there.untilWeek, untilWeek) };
  const goesOn = there.untilWeek === null || there.untilWeek >= week - 1;
  return { fromWeek: goesOn ? there.fromWeek : week, untilWeek };
}

/** One that's set and starts after this class. The select says "No" for this one, so this is next to it. */
export const laterInWords = (from: number | null, until: number | null, week: number): string | null =>
  from === null || from <= week ? null : `Already set ${until === null ? `from Week ${from} on` : until === from ? `for Week ${from}` : `from Week ${from} until Week ${until}`}. Picking one here keeps that, and covers the weeks between.`;
export type ClassSheet = {
  id: string;
  week: number;
  startsAt: string;
  section: { name: string; slug: string };
  inPerson: boolean;
  rules: ClassRules;
  confirmed: { at: string; by: string | null } | null;
  /** The marks can start: the class is about to, or did. Until then only excuses can. */
  open: boolean;
  /** It can be confirmed once it started. */
  started: boolean;
  people: ClassPerson[];
  /** They were in this class, moved to another section since, and wait for an answer about it. */
  moved: Pick<ClassPerson, "userId" | "name" | "mark">[];
  /** In the section without an account yet, so there's nobody to mark. */
  notHereYet: string[];
  /** The last week with a class. */
  lastWeek: number;
};

/** Taking a mark away leaves it to the meeting again. */
export const byHand = { state: (state: AttendanceState | null) => ({ state, stateBy: state === null ? null : ("HAND" as const) }) };

/** The class right after a tap, before the server answers. What needs the server to know more stays as it is until then. */
export function withChange(sheet: ClassSheet, change: ClassChange): ClassSheet {
  const each = (update: (person: ClassPerson) => Partial<Mark> | null) => ({ ...sheet, people: sheet.people.map((person) => ({ ...person, mark: { ...person.mark, ...update(person) } })) });
  switch (change.do) {
    case "mark":
      return each(({ userId }) => (userId === change.userId ? byHand.state(change.state) : null));
    case "excuse":
      return each(({ userId, mark }) => (userId === change.userId ? { excused: change.excused, reason: change.excused ? (change.reason ?? mark.reason) : "" } : null));
    case "camera":
      return each(({ userId, cameraFree }) => (userId === change.userId ? { cameraOff: change.off, cameraExcused: change.off && cameraFree ? true : null, cameraBy: "HAND" } : null));
    case "camera-excuse":
      return each(({ userId }) => (userId === change.userId ? { cameraExcused: change.excused } : null));
    case "took-part":
      return each(({ userId }) => (userId === change.userId ? { tookPart: change.tookPart, partBy: "HAND" } : null));
    case "everyone-here":
      return each(({ mark }) => (mark.state === null && !isExcusedAhead(mark) ? byHand.state("HERE") : null));
    case "undo-here":
      return each(({ userId, mark }) => (change.userIds.includes(userId) && mark.state === "HERE" ? byHand.state(null) : null));
    case "meeting":
      if (sheet.confirmed) return sheet;
      return each(({ userId, mark, cameraFree }) => {
        const seen = change.people.find((one) => one.userId === userId);
        return seen ? fromMeeting(mark, seen, { cameraFree, inPerson: sheet.inPerson }) : null;
      });
    case "forget-meeting":
      return each(({ userId, mark }) => (userId === change.userId ? withoutMeeting(mark) : null));
    case "in-person":
      return { ...sheet, inPerson: change.inPerson };
    case "exception":
      return {
        ...sheet,
        people: sheet.people.map((person): ClassPerson => {
          if (person.userId !== change.userId) return person;
          const { mark, cameraFrom, cameraUntil, quietFrom, quietUntil } = person;
          const [from, until] = change.kind === "SPEAKING" ? [quietFrom, quietUntil] : [cameraFrom, cameraUntil];
          const { fromWeek, untilWeek } = change.off ? { fromWeek: null, untilWeek: null } : weeksAfter(from === null ? null : { fromWeek: from, untilWeek: until }, sheet.week, change.untilWeek);
          if (change.kind === "SPEAKING") return { ...person, quiet: !change.off, quietFrom: fromWeek, quietUntil: untilWeek };
          return { ...person, cameraFree: !change.off, cameraFrom: fromWeek, cameraUntil: untilWeek, mark: change.off ? mark : { ...mark, cameraShare: null, ...(mark.cameraOff && mark.cameraExcused === null && { cameraExcused: true }) } };
        }),
      };
    default:
      return sheet;
  }
}

/** One class in the table of weeks, for the fellow and whoever decides about their level. */
export type WeekClass = { week: number; outcome: Outcome | null; /** It was, so without an outcome it isn't marked. */ over: boolean; /** Only on the fellow's own page: how much their camera was on, in percent. */ cameraShare?: number | null };
export const toWeekClasses = (classes: readonly OwnClass[], now: Date): WeekClass[] => classes.map(({ week, outcome, startsAt }) => ({ week, outcome, over: startsAt <= now }));
export function classesSoFar(classes: readonly WeekClass[]): string {
  const marked = classes.filter(({ outcome }) => outcome !== null);
  return `${marked.filter(({ outcome }) => outcome !== "excused" && outcome !== "unexcused").length} of ${marked.length} attended`;
}
