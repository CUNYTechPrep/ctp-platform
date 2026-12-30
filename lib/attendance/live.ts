// What a class's page shows while the class runs: who's in the meeting, whose camera is on, and what just happened. All of it
// comes from one LiveSource. Today that's the made-up class (made-up-class.ts), and a real meeting only has to be another one.
// None of the events are saved or sent. What's sent is the marks that come from them (meetingMarks), and they count once whoever
// teaches the class confirms it. Pure, for the page, the stories and the tests.

import { fromMeeting, type ClassPerson, type ClassSheet, type Seen } from "./marks";

type Moment = { /** When, as an ISO time. */ at: string };
export type LiveEvent = Moment &
  (
    /** From now on it's live. Whoever is there already comes right after it, with `before`. */
    | { kind: "connected" }
    /** Nothing comes after it, until it's connected again. */
    | { kind: "ended" }
    /** `seat` is one connection to the meeting. Someone with a laptop and a phone has two. `name` is what the meeting shows. */
    | { kind: "came"; seat: string; name: string; camera: boolean; before?: true }
    | { kind: "left"; seat: string }
    | { kind: "camera"; seat: string; on: boolean }
    /** They went to a breakout room or came back. Nobody sees their camera from here, so that time doesn't count. */
    | { kind: "room"; seat: string; in: boolean }
    /** They said something. Turning on a microphone isn't enough. */
    | { kind: "spoke"; seat: string }
    /** Nothing happened, and time went on. A source sends one now and then, or the page can't tell how long it has been. */
    | { kind: "tick" }
  );
/** Starts to listen, and gives back what stops it. The one place a page's events come from. */
export type LiveSource = (on: (event: LiveEvent) => void) => () => void;

type Named = Pick<ClassPerson, "userId" | "name">;
/** Someone in the meeting who isn't a fellow of this class, like the TA. */
export const NOT_A_FELLOW = "";
type Seat = { seat: string; name: string; in: boolean; camera: boolean; /** In a breakout room. */ room: boolean; /** When they came, and when they last came or left. */ came: string; moved: string; /** Until when the camera was on, if it was and isn't now. */ lit: string | null };
/** One connection for as long as nothing about it changed. `to` is null while it goes on. */
type Stretch = { seat: string; name: string; from: string; to: string | null; camera: boolean; room: boolean; /** They were there when the page came in, so maybe longer. */ before: boolean };
export type FeedLine = { id: number; at: string; /** What the meeting calls them. */ name: string; what: "came" | "back" | "left" | "camera-on" | "camera-off" | "spoke"; /** They came in without a camera. */ dark: boolean };
export type Live = { state: "waiting" | "on" | "ended"; /** Since when it's like that. */ at: string | null; seats: Seat[]; /** Who a name is, picked by the TA. By that name, so it holds when they come back. */ picked: Record<string, string>; /** The newest first. */ feed: FeedLine[]; /** When the last event was. */ now: string | null; stretches: Stretch[]; /** When the page was in the meeting. */ watched: { from: string; to: string | null }[]; /** The names of whoever spoke. */ spoke: string[] };
export const NOT_LIVE: Live = { state: "waiting", at: null, seats: [], picked: {}, feed: [], now: null, stretches: [], watched: [], spoke: [] };
const MAX_LINES = 200;

/** "Ana Lima (she/her)" and "ana  lima" are the same name. */
const plain = (name: string) => name.normalize("NFKC").replace(/\([^)]*\)/g, " ").trim().replace(/\s+/g, " ").toLowerCase();

/** The fellow with this name in the meeting: the one that was picked, or the only one who's called that. Null when nobody knows. */
export function fellowOf(live: Pick<Live, "picked">, people: readonly Named[], name: string): string | null {
  const key = plain(name);
  const picked = Object.hasOwn(live.picked, key) ? live.picked[key] : undefined;
  if (picked !== undefined) return picked;
  const same = people.filter((person) => plain(person.name) === key);
  return same.length === 1 ? same[0]!.userId : null;
}

const latest = (times: string[]) => times.reduce((a, b) => (a > b ? a : b));
const earliest = (times: string[]) => times.reduce((a, b) => (a < b ? a : b));
export type Presence = { in: boolean; camera: boolean; room: boolean; /** When they left, or since when the camera is off. */ since: string };
/** All the connections of one person together: they're in while one of them is, and the camera is on when any is. Null when they weren't there. */
function together(seats: readonly Seat[]): Presence | null {
  if (seats.length === 0) return null;
  const there = seats.filter((seat) => seat.in);
  if (there.length === 0) return { in: false, camera: false, room: false, since: latest(seats.map(({ moved }) => moved)) };
  // The camera is off since the last one went off, or since they came. Another connection without a camera changes nothing about that, whether it comes or goes.
  const from = [...seats].sort((a, b) => (a.came < b.came ? 1 : -1)).reduce((start, one) => (one.came < start && (one.in || one.moved >= start) ? one.came : start), earliest(there.map(({ came }) => came)));
  const since = latest([from, ...seats.flatMap(({ lit }) => lit ?? [])]);
  return { in: true, camera: there.some(({ camera }) => camera), room: there.every(({ room }) => room), since };
}
export const presenceOf = (live: Live, people: readonly Named[], userId: string) => together(live.seats.filter(({ name }) => fellowOf(live, people, name) === userId));

/** The page after one event. A line is about a person, so a second connection of someone who's there says nothing. */
export function withEvent(live: Live, event: LiveEvent, people: readonly Named[]): Live {
  const { at } = event;
  // Whatever goes on when the page loses the meeting stops at the last thing it heard.
  if (event.kind === "connected") return { ...stopped(live, live.now ?? at), state: "on", at, now: at, seats: [], watched: [...stopped(live, live.now ?? at).watched, { from: at, to: null }] };
  if (event.kind === "ended") return { ...stopped(live, at), state: "ended", at, now: at };
  if (event.kind === "tick") return { ...live, now: at };
  return { ...withSeat(live, event, people), now: at };
}

const stopped = (live: Live, at: string): Live => ({ ...live, stretches: live.stretches.map((one) => (one.to ? one : { ...one, to: at })), watched: live.watched.map((one) => (one.to ? one : { ...one, to: at })) });

type SeatEvent = Exclude<LiveEvent, { kind: "connected" | "ended" | "tick" }>;
function withSeat(live: Live, event: SeatEvent, people: readonly Named[]): Live {
  const { at } = event;
  const had = live.seats.find(({ seat }) => seat === event.seat);
  if (event.kind !== "came" && !had?.in) return live;
  const who = (name: string) => fellowOf(live, people, name) || plain(name);
  const line = (name: string, what: FeedLine["what"], dark = false) => [{ id: (live.feed[0]?.id ?? 0) + 1, at, name, what, dark }, ...live.feed].slice(0, MAX_LINES);
  if (event.kind === "spoke") {
    if (live.spoke.some((name) => who(name) === who(had!.name))) return live;
    return { ...live, spoke: [...live.spoke, had!.name], feed: line(had!.name, "spoke") };
  }
  const went = (on: boolean) => (on ? null : had?.camera ? at : (had?.lit ?? null));
  const seat: Seat =
    event.kind === "came"
      ? { seat: event.seat, name: event.name, in: true, camera: event.camera, room: false, came: at, moved: at, lit: went(event.camera) }
      : event.kind === "room"
        ? { ...had!, room: event.in }
        : event.kind === "left"
          ? { ...had!, in: false, camera: false, room: false, moved: at, lit: went(false) }
          : { ...had!, camera: event.on, lit: went(event.on) };
  const seats = had ? live.seats.map((one) => (one === had ? seat : one)) : [...live.seats, seat];
  const open = live.stretches.map((one) => (one.seat === event.seat && one.to === null ? { ...one, to: at } : one));
  const stretches = seat.in ? [...open, { seat: seat.seat, name: seat.name, from: at, to: null, camera: seat.camera, room: seat.room, before: event.kind === "came" && event.before === true }] : open;

  const now = (all: readonly Seat[]) => together(all.filter(({ name }) => who(name) === who(seat.name)));
  const [before, after] = [now(live.seats), now(seats)!];
  const what = !before?.in && after.in ? (before ? "back" : "came") : before?.in && !after.in ? "left" : before && before.camera !== after.camera ? (after.camera ? "camera-on" : "camera-off") : null;
  if (what === null || (event.kind === "came" && event.before)) return { ...live, seats, stretches };
  return { ...live, seats, stretches, feed: line(seat.name, what, after.in && !after.camera) };
}

/** Says who a name in the meeting is, or with null that nobody knows. */
export function withPick(live: Live, name: string, userId: string | null): Live {
  const { [plain(name)]: _before, ...others } = live.picked;
  return { ...live, picked: userId === null ? others : { ...others, [plain(name)]: userId } };
}

/** The names in the meeting that aren't anyone's yet, and the ones that were picked by hand. Each of them once. */
export function namesToMatch(live: Live, people: readonly Named[]): { unknown: string[]; picked: { name: string; userId: string }[] } {
  const names = live.seats.filter(({ name }, at) => live.seats.findIndex((one) => plain(one.name) === plain(name)) === at);
  return {
    unknown: names.filter(({ name }) => fellowOf(live, people, name) === null && live.seats.some((one) => one.in && plain(one.name) === plain(name))).map(({ name }) => name),
    picked: names.flatMap(({ name }) => (Object.hasOwn(live.picked, plain(name)) ? [{ name, userId: live.picked[plain(name)]! }] : [])),
  };
}

const MINUTE = 60_000;
/** A camera is only judged once someone was seen for this long, and the page was there for this much of the class. */
const ENOUGH = { seen: 5 * MINUTE, watched: 0.5 };

/** How long these are together, from `start` on. Two at the same time count once. */
function lengthOf(all: readonly { from: string; to: string | null }[], start: number, now: number): number {
  let [sum, until] = [0, start];
  for (const [from, to] of all.map(({ from, to }) => [Date.parse(from), to ? Date.parse(to) : now] as const).sort((a, b) => a[0] - b[0])) {
    if (to <= until) continue;
    sum += to - Math.max(from, until);
    until = to;
  }
  return sum;
}

type Class = Pick<ClassSheet, "startsAt" | "rules" | "people" | "inPerson" | "confirmed" | "open">;
/** What the page missed of the class, which counts against nobody. */
export function missed(live: Live, { startsAt, rules }: Pick<Class, "startsAt" | "rules">): { /** It came in after the time that someone would be late. */ start: boolean; /** How much of the class it was there for, in percent, when that's too little to judge a camera. */ watched: number | null } {
  const [start, now] = [Date.parse(startsAt), live.now ? Date.parse(live.now) : 0];
  const first = live.watched[0];
  if (!first || now <= start) return { start: false, watched: null };
  const share = lengthOf(live.watched, start, now) / (now - start);
  return { start: Date.parse(first.from) > start + rules.lateAfter * MINUTE, watched: share < ENOUGH.watched ? Math.round(share * 100) : null };
}

/**
 * The marks that the meeting gives and that aren't there yet: here or late, the camera, and whether they spoke. It says nothing about
 * someone who didn't come, or before the class starts. `now` are the ones that can't wait. The others only have a new camera share.
 */
export function meetingMarks(live: Live, sheet: Class): { now: Seen[]; later: Seen[] } {
  const { people, rules, inPerson, confirmed, open } = sheet;
  const [start, at] = [Date.parse(sheet.startsAt), live.now ? Date.parse(live.now) : 0];
  const all: { now: Seen[]; later: Seen[] } = { now: [], later: [] };
  if (live.watched.length === 0 || inPerson || confirmed || !open || at < start) return all;
  const gaps = missed(live, sheet);
  for (const { userId, mark, cameraFree } of people) {
    const theirs = live.stretches.filter(({ name, to }) => fellowOf(live, people, name) === userId && (to === null || Date.parse(to) > start));
    if (theirs.length === 0) continue;
    const first = theirs.reduce((a, b) => (a.from <= b.from ? a : b));
    const late = Date.parse(first.from) > start + rules.lateAfter * MINUTE && !first.before && !gaps.start;
    const inView = theirs.filter(({ room }) => !room);
    const seen = lengthOf(inView, start, at);
    // Rounded down, so 74.7% is under 75%, and says 74%.
    const share = seen >= ENOUGH.seen && gaps.watched === null ? Math.floor((lengthOf(inView.filter(({ camera }) => camera), start, at) * 100) / seen) : null;
    const said = { state: late ? ("LATE" as const) : ("HERE" as const), ...(share === null ? {} : { cameraShare: share, cameraOff: share < rules.cameraShare }), ...(live.spoke.some((name) => fellowOf(live, people, name) === userId) ? { tookPart: true as const } : {}) };
    const changes = fromMeeting(mark, said, { cameraFree, inPerson });
    if (Object.keys(changes).length === 0) continue;
    all[Object.keys(changes).every((key) => key === "cameraShare") ? "later" : "now"].push({ userId, ...said });
  }
  return all;
}

/** Whether anyone in the meeting is this fellow, or was. */
export const wasSeen = (live: Live, people: readonly Named[], userId: string) => live.stretches.some(({ name }) => fellowOf(live, people, name) === userId);

const TIME = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });
/** "3:12 PM", always New York time. */
export const clock = (at: string) => TIME.format(new Date(at));

/** Whether their camera can be off here: it always can in this class, or someone excused it. */
const isFree = ({ cameraFree, mark }: Pick<ClassPerson, "cameraFree" | "mark">) => cameraFree || (mark.cameraOff && mark.cameraExcused === true);

/** How someone is in the meeting, in words. `flag` is for a camera that's off and could be on. */
export function presenceInWords(presence: Presence | null, person: Pick<ClassPerson, "cameraFree" | "mark">): { text: string; flag: boolean } {
  if (!presence) return { text: "Not in the meeting", flag: false };
  if (!presence.in) return { text: `Left at ${clock(presence.since)}`, flag: false };
  if (presence.room) return { text: "In a breakout room", flag: false };
  if (presence.camera) return { text: "In, camera on", flag: false };
  return isFree(person) ? { text: "In, camera off is fine", flag: false } : { text: `In, camera off since ${clock(presence.since)}`, flag: true };
}

const WORDS = { came: "came in", back: "came back", left: "left", "camera-on": "turned their camera on", "camera-off": "turned their camera off", spoke: "spoke" } as const;
export type LineInWords = { id: number; at: string; what: FeedLine["what"]; text: string };
/** The feed, without anyone who isn't a fellow, and without the camera of someone whose camera can be off. */
export function feedInWords(live: Live, people: readonly ClassPerson[]): LineInWords[] {
  return live.feed.flatMap(({ id, at, name, what, dark }) => {
    const userId = fellowOf(live, people, name);
    const person = people.find((one) => one.userId === userId);
    const free = person !== undefined && isFree(person);
    if (userId === NOT_A_FELLOW || (free && what.startsWith("camera"))) return [];
    return [{ id, at, what, text: `${person?.name ?? name} ${WORDS[what]}${dark && !free && (what === "came" || what === "back") ? " with their camera off" : ""}` }];
  });
}
