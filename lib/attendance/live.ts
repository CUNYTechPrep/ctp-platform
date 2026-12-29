// What a class's page shows while the class runs: who's in the meeting, whose camera is on, and what just happened. All of it
// comes from one LiveSource. Today that's the made-up class (made-up-class.ts), and a real meeting only has to be another one.
// Nothing here is saved or sent, and nothing here marks anyone. Pure, for the page, the stories and the tests.

import type { ClassPerson } from "./marks";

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
  );
/** Starts to listen, and gives back what stops it. The one place a page's events come from. */
export type LiveSource = (on: (event: LiveEvent) => void) => () => void;

type Named = Pick<ClassPerson, "userId" | "name">;
/** Someone in the meeting who isn't a fellow of this class, like the TA. */
export const NOT_A_FELLOW = "";
type Seat = { seat: string; name: string; in: boolean; camera: boolean; /** When they came or left, and when the camera changed. */ moved: string; turned: string };
export type FeedLine = { id: number; at: string; /** What the meeting calls them. */ name: string; what: "came" | "back" | "left" | "camera-on" | "camera-off"; /** They came in without a camera. */ dark: boolean };
export type Live = { state: "waiting" | "on" | "ended"; /** Since when it's like that. */ at: string | null; seats: Seat[]; /** Who a name is, picked by the TA. By that name, so it holds when they come back. */ picked: Record<string, string>; /** The newest first. */ feed: FeedLine[] };
export const NOT_LIVE: Live = { state: "waiting", at: null, seats: [], picked: {}, feed: [] };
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
export type Presence = { in: boolean; camera: boolean; /** When they left, or since when the camera is off. */ since: string };
/** All the connections of one person together: they're in while one of them is, and the camera is on when any is. Null when they weren't there. */
function together(seats: readonly Seat[]): Presence | null {
  if (seats.length === 0) return null;
  const there = seats.filter((seat) => seat.in);
  if (there.length === 0) return { in: false, camera: false, since: latest(seats.map(({ moved }) => moved)) };
  return { in: true, camera: there.some(({ camera }) => camera), since: latest(seats.map(({ turned }) => turned)) };
}
export const presenceOf = (live: Live, people: readonly Named[], userId: string) => together(live.seats.filter(({ name }) => fellowOf(live, people, name) === userId));

/** The page after one event. A line is about a person, so a second connection of someone who's there says nothing. */
export function withEvent(live: Live, event: LiveEvent, people: readonly Named[]): Live {
  if (event.kind === "connected") return { ...live, state: "on", at: event.at, seats: [] };
  if (event.kind === "ended") return { ...live, state: "ended", at: event.at };
  const { at } = event;
  const had = live.seats.find(({ seat }) => seat === event.seat);
  if (event.kind !== "came" && !had?.in) return live;
  const seat: Seat =
    event.kind === "came" ? { seat: event.seat, name: event.name, in: true, camera: event.camera, moved: at, turned: at } : event.kind === "left" ? { ...had!, in: false, camera: false, moved: at, turned: had!.camera ? at : had!.turned } : { ...had!, camera: event.on, turned: had!.camera === event.on ? had!.turned : at };
  const seats = had ? live.seats.map((one) => (one === had ? seat : one)) : [...live.seats, seat];

  const who = (name: string) => fellowOf(live, people, name) || plain(name);
  const now = (all: readonly Seat[]) => together(all.filter(({ name }) => who(name) === who(seat.name)));
  const [before, after] = [now(live.seats), now(seats)!];
  const what = !before?.in && after.in ? (before ? "back" : "came") : before?.in && !after.in ? "left" : before && before.camera !== after.camera ? (after.camera ? "camera-on" : "camera-off") : null;
  if (what === null || (event.kind === "came" && event.before)) return { ...live, seats };
  const line: FeedLine = { id: (live.feed[0]?.id ?? 0) + 1, at, name: seat.name, what, dark: after.in && !after.camera };
  return { ...live, seats, feed: [line, ...live.feed].slice(0, MAX_LINES) };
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

const TIME = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });
/** "3:12 PM", always New York time. */
export const clock = (at: string) => TIME.format(new Date(at));

/** Whether their camera can be off here: it always can in this class, or someone excused it. */
const isFree = ({ cameraFree, mark }: Pick<ClassPerson, "cameraFree" | "mark">) => cameraFree || (mark.cameraOff && mark.cameraExcused === true);

/** How someone is in the meeting, in words. `flag` is for a camera that's off and could be on. */
export function presenceInWords(presence: Presence | null, person: Pick<ClassPerson, "cameraFree" | "mark">): { text: string; flag: boolean } {
  if (!presence) return { text: "Not in the meeting", flag: false };
  if (!presence.in) return { text: `Left at ${clock(presence.since)}`, flag: false };
  if (presence.camera) return { text: "In the meeting, camera on", flag: false };
  return isFree(person) ? { text: "In the meeting, camera off is fine", flag: false } : { text: `In the meeting, camera off since ${clock(presence.since)}`, flag: true };
}

const WORDS = { came: "came in", back: "came back", left: "left", "camera-on": "turned their camera on", "camera-off": "turned their camera off" } as const;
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
