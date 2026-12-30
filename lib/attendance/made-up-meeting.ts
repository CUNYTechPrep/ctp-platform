// The people and the meeting of the made-up class, and what the server would answer to a tap. Pure, for the browser.

import type { LiveEvent, LiveSource } from "./live";
import { isInClass, NO_MARK, withChange, type ClassChange, type ClassPerson, type ClassSheet } from "./marks";

const person = (userId: string, name: string, more: Partial<ClassPerson> = {}): ClassPerson => ({ userId, name, mark: NO_MARK, quiet: false, lastPart: null, cameraFree: false, cameraUntil: null, quietUntil: null, ...more });

export const madeUpSheet = (startsAt: string): ClassSheet => ({
  id: "made-up",
  week: 3,
  startsAt,
  section: { name: "made-up section", slug: "made-up" },
  inPerson: false,
  rules: { lateAfter: 10, cameraShare: 75 },
  confirmed: null,
  open: true,
  started: true,
  people: [
    person("ana", "Ana Lima", { lastPart: 2 }),
    person("bo", "Bo Chen"),
    person("cy", "Cy Patel", { mark: { ...NO_MARK, excused: true, reason: "A trip" } }),
    person("dee", "Dee Moss", { cameraFree: true }),
    person("eli", "Eli Ward", { lastPart: 1 }),
    person("fay", "Fay Osei", { quiet: true }),
    person("gus", "Gus Romano", { lastPart: 2 }),
    person("hana", "Hana Sato"),
  ],
  moved: [],
  notHereYet: [],
  lastWeek: 13,
});

type Told<E> = E extends LiveEvent ? Omit<E, "at"> : never;
const came = (seat: string, name: string, camera = true, before?: true) => ({ kind: "came", seat, name, camera, ...(before ? { before } : {}) }) as const;
const left = (seat: string) => ({ kind: "left", seat }) as const;
const camera = (seat: string, on: boolean) => ({ kind: "camera", seat, on }) as const;
const room = (seat: string, inside: boolean) => ({ kind: "room", seat, in: inside }) as const;
const spoke = (seat: string) => ({ kind: "spoke", seat }) as const;
/** The class starts this many seconds after the first ones come. A second of the meeting is a minute of the class. */
export const STARTS = 5;
export const CLASS_MINUTES = 85;
/** What happens, and after how many seconds. Eli's name is only a phone's, Fay comes late and is there twice for a while, Gus is late too and turns the camera off for long, and Hana never comes. */
export const MEETING: readonly (readonly [number, Told<LiveEvent>])[] = [
  [1, { kind: "connected" }],
  [1, came("ta", "Class TA", true, true)],
  [1, came("ana", "Ana Lima", true, true)],
  [4, came("bo", "Bo Chen", false)],
  [7, came("dee", "Dee Moss (she/her)", false)],
  [10, came("phone", "iPhone")],
  [13, camera("bo", true)],
  [17, came("fay", "Fay Osei")],
  [21, came("fay-2", "Fay Osei", false)],
  [25, camera("ana", false)],
  [28, spoke("ana")],
  [30, left("fay")],
  [34, camera("fay-2", true)],
  [39, came("gus", "gus romano")],
  [44, camera("ana", true)],
  [49, left("bo")],
  [54, camera("gus", false)],
  [56, room("ana", true)],
  [60, came("bo-2", "Bo Chen")],
  [62, room("ana", false)],
  [64, spoke("bo-2")],
  [72, camera("phone", false)],
  [73, camera("gus", true)],
  [80, left("dee")],
  [90, { kind: "ended" }],
];

/** When it is in the class, after so many seconds of the meeting. */
export const madeUpTime = (startsAt: string, seconds: number) => new Date(Date.parse(startsAt) + (seconds - STARTS) * 60_000).toISOString();

/** Plays the meeting of a class once. */
export const madeUpMeeting =
  (startsAt: string): LiveSource =>
  (on) => {
    const last = MEETING.at(-1)![0];
    const timers = Array.from({ length: last + 1 }, (_, second) =>
      setTimeout(() => {
        const at = madeUpTime(startsAt, second);
        for (const [seconds, event] of MEETING) if (seconds === second) on({ ...event, at } as LiveEvent);
        if (second > 0 && second < last) on({ kind: "tick", at });
      }, second * 1000),
    );
    return () => timers.forEach(clearTimeout);
  };

/** The class after a tap, the way the server answers it. */
export function answered(sheet: ClassSheet, change: ClassChange, now = new Date()): ClassSheet {
  if (change.do === "confirm") {
    // Whoever said ahead that they can't come is absent, and whoever came after all has no excuse to keep.
    const people = sheet.people.map((one) => ({ ...one, mark: isInClass(one.mark) ? { ...one.mark, excused: null, reason: "" } : one.mark.state === null && one.mark.excused ? { ...one.mark, state: "ABSENT" as const } : one.mark }));
    return { ...sheet, people, confirmed: { at: now.toISOString(), by: null } };
  }
  if (change.do === "open-again") return { ...sheet, confirmed: null };
  if (change.do !== "exception") return withChange(sheet, change);
  const { kind, off, untilWeek, userId } = change;
  const until = off ? null : untilWeek;
  return { ...sheet, people: sheet.people.map((one) => (one.userId !== userId ? one : kind === "SPEAKING" ? { ...one, quiet: !off, quietUntil: until } : { ...one, cameraFree: !off, cameraUntil: until, mark: { ...one.mark, cameraShare: off ? one.mark.cameraShare : null, cameraExcused: one.mark.cameraOff && !off ? (one.mark.cameraExcused ?? true) : one.mark.cameraExcused } })) };
}
