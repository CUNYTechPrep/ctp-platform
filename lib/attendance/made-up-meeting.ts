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
/** What happens, and after how many seconds. Eli's name is only a phone's, Fay is there twice for a while, and Hana never comes. */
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
  [30, left("fay")],
  [34, camera("fay-2", true)],
  [39, came("gus", "gus romano")],
  [44, camera("ana", true)],
  [49, left("bo")],
  [54, camera("gus", false)],
  [60, came("bo-2", "Bo Chen")],
  [66, camera("phone", false)],
  [73, camera("gus", true)],
  [80, left("dee")],
  [90, { kind: "ended" }],
];

/** Plays the meeting once. */
export const madeUpMeeting: LiveSource = (on) => {
  const timers = MEETING.map(([seconds, event]) => setTimeout(() => on({ ...event, at: new Date().toISOString() } as LiveEvent), seconds * 1000));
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
  return { ...sheet, people: sheet.people.map((one) => (one.userId !== userId ? one : kind === "SPEAKING" ? { ...one, quiet: !off, quietUntil: until } : { ...one, cameraFree: !off, cameraUntil: until, mark: { ...one.mark, cameraExcused: one.mark.cameraOff && !off ? (one.mark.cameraExcused ?? true) : one.mark.cameraExcused } })) };
}
