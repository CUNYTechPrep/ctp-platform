import { expect, it } from "vitest";

import { sprintsOver } from "../badges/ready";
import { waitingFor } from "../badges/waiting";
import type { HomeworkWeek, Progress } from "../homework/fellow";
import { fromMeeting, meetingInWords, onTheWheel, withoutMeeting, firstNames, NO_MARK, onePerWeek, openInWords, outcomeInWords, outcomeOf, pickOne, toWeekClasses, weeksThatMatter, withChange, yetToTakePart, type ClassPerson, type ClassSheet, type Mark, type OwnClass, laterInWords, weeksAfter } from "./marks";

const mark = (more: Partial<Mark> = {}): Mark => ({ ...NO_MARK, ...more });

it("asks for Excused or Unexcused, and never picks one", () => {
  const all = [mark({ state: "HERE" }), mark({ state: "ABSENT" }), mark({ state: "ABSENT", excused: false }), mark({ state: "HERE", cameraOff: true }), mark(), mark({ excused: true })];
  expect(openInWords(all, false)).toBe("1 person isn't marked, 1 absence needs Excused or Unexcused, and 1 camera needs Excused or Unexcused.");
  // No cameras in person.
  expect(openInWords(all, true)).toBe("1 person isn't marked and 1 absence needs Excused or Unexcused.");
  expect(openInWords([mark({ state: "LATE" }), mark({ excused: true })], false)).toBeNull();
});

it("says how a class went for someone", () => {
  expect(outcomeOf(mark({ state: "HERE" }), false)).toBe("here");
  expect(outcomeOf(mark({ state: "LATE" }), false)).toBe("late");
  expect(outcomeOf(mark({ state: "ABSENT", excused: true }), false)).toBe("excused");
  expect(outcomeOf(mark({ state: "ABSENT", excused: false, cameraOff: true }), false)).toBe("unexcused");
  expect(outcomeOf(mark({ state: "LATE", cameraOff: true, cameraExcused: false }), false)).toBe("camera-unexcused");
  expect(outcomeOf(mark({ state: "HERE", cameraOff: true, cameraExcused: false }), true)).toBe("here");
  // Excused ahead, and here after all.
  expect(outcomeOf(mark({ state: "HERE", excused: true }), false)).toBe("here");
  expect(outcomeOf(mark(), false)).toBeNull();
  // Nobody picked, like for someone who moved to another section before that.
  expect(outcomeOf(mark({ state: "ABSENT" }), false)).toBeNull();
  expect(outcomeOf(mark({ state: "LATE", cameraOff: true }), false)).toBe("late");
});

it("counts one class a week for someone who changed sections", () => {
  const one = (week: number, sectionId: string, outcome: OwnClass["outcome"]) => ({ week, sectionId, outcome });
  const all = [one(1, "old", "unexcused"), one(1, "new", null), one(2, "old", "unexcused"), one(2, "new", "here"), one(3, "old", null), one(3, "new", null)];
  expect(onePerWeek(all, "new")).toEqual([all[0], all[3], all[5]]);
});

const day = (week: number, hours = 0) => new Date(Date.UTC(2027, 0, 29 + (week - 1) * 7, 20 + hours));
const own = (week: number, more: Partial<OwnClass> = {}): OwnClass => ({ id: `class-${week}`, week, startsAt: day(week), inPerson: false, outcome: "here", excusedAhead: false, reason: "", ask: null, confirmed: false, cameraShare: null, ...more });

it("says that a class isn't marked, and never that someone missed it", () => {
  expect(outcomeInWords(own(2, { outcome: null }), day(3))).toBe("Not marked yet");
  expect(outcomeInWords(own(2, { outcome: null }), day(1))).toBe("Coming up");
  expect(outcomeInWords(own(2, { outcome: null, confirmed: true }), day(3))).toBe("No mark. Were you in this class? Tell your TA.");
  expect(toWeekClasses([own(2, { outcome: null })], day(3))).toEqual([{ week: 2, outcome: null, over: true }]);
});

const week = (number: number, ...progress: Progress[]): HomeworkWeek => ({ week: number, due: day(number + 1), current: false, waiting: [], items: progress.map((one, at) => ({ id: `${number}-${at}`, itemId: `${number}-${at}`, slug: `item-${number}-${at}`, title: `Item ${number}.${at}`, kind: "CODE", progress: one })) as unknown as HomeworkWeek["items"] });
const classes = (flagged: number[]) => Array.from({ length: 13 }, (_, at) => own(at + 1, flagged.includes(at + 1) ? { outcome: "unexcused" } : {}));

it("looks at the sprint that was over last and the one that's running", () => {
  const over = (now: Date) => sprintsOver("WEB_DEV", classes([]), now).at(-1)?.weeks ?? null;
  const matters = (now: Date) => Array.from({ length: 13 }, (_, at) => at + 1).filter(weeksThatMatter("WEB_DEV", over(now)));
  expect(matters(day(4))).toEqual([3, 4]);
  expect(matters(day(7))).toEqual([5, 6, 7, 8]);
  expect(matters(day(13, 1))).toEqual([11, 12, 13]);
  expect(weeksThatMatter("DATA_SCIENCE", null)(1)).toBe(true);
});

it("tells a fellow what a promotion waits for, by the rules of the list", () => {
  const now = day(7);
  const weeks = [week(2, "past-due"), week(5, "turned-in-late", "turned-in-late"), week(6, "turned-in-late", "excused"), week(7, "not-started")];
  const waiting = waitingFor({ track: "WEB_DEV", weeks, classes: classes([1, 5]), now });
  expect(waiting.classes.map(({ week: of }) => of)).toEqual([5]);
  expect(waiting.missing).toEqual([{ title: "Item 2.0", week: 2, href: "/homework/week/2/item-2-0", asked: false }]);
  expect(waiting.late).toHaveLength(3);
  // Two late ones are fine.
  expect(waitingFor({ track: "WEB_DEV", weeks: weeks.slice(1, 2), classes: classes([]), now })).toEqual({ ladder: true, classes: [], missing: [], late: [] });
  // A track without the ladder only has the classes.
  expect(waitingFor({ track: "DATA_SCIENCE", weeks, classes: classes([1, 5]), now })).toMatchObject({ ladder: false, missing: [], late: [], classes: [{ week: 1 }, { week: 5 }] });
});

const person = (name: string, more: Partial<ClassPerson> = {}): ClassPerson => ({ userId: name, name, mark: mark({ state: "HERE" }), quiet: false, lastPart: null, cameraFree: false, cameraFrom: null, cameraUntil: null, quietFrom: null, quietUntil: null, ...more });

it("has who's here and hasn't taken part, the longest ago first", () => {
  const people = [person("Ana", { lastPart: 3 }), person("Bo", { lastPart: 1 }), person("Cy"), person("Dee", { quiet: true }), person("Eli", { mark: mark({ state: "ABSENT" }) }), person("Fay", { mark: mark({ state: "LATE", tookPart: true }) }), person("Gus", { mark: mark() })];
  expect(yetToTakePart(people).map(({ name }) => name)).toEqual(["Cy", "Bo", "Ana"]);
});

it("shows first names only, and tells two of the same apart", () => {
  expect(firstNames([person("Maya Okafor"), person("Omar Reyes"), person("maya Lee"), person("Zed")]).map(({ name }) => name)).toEqual(["Maya O.", "Omar", "maya L.", "Zed"]);
  // As much of the last name as it takes.
  const anas = ["Ana Lima", "Ana Lopez", "Ana Lo", "Ana"].map((name) => ({ userId: name, name }));
  expect(firstNames(anas).map(({ name }) => name)).toEqual(["Ana Li.", "Ana Lop.", "Ana Lo", "Ana"]);
});

it("tells someone on the wheel apart from someone who isn't on it", () => {
  expect(onTheWheel([person("Zed"), person("Alex Smith"), person("Alex Jones", { mark: mark({ state: "ABSENT" }) })]).map(({ name }) => name)).toEqual(["Alex S.", "Zed"]);
});

it("gives everyone on the wheel the same chance", () => {
  // The numbers past the last whole round would favor whoever is first, so they're drawn again.
  const draws = [2 ** 32 - 1, 7];
  expect(pickOne(3, () => draws.shift()!)).toBe(1);
  expect(pickOne(1)).toBe(0);
});

it("shows a tap before the server answers", () => {
  const sheet: ClassSheet = { id: "c", week: 1, startsAt: day(1).toISOString(), section: { name: "Friday", slug: "friday" }, inPerson: false, rules: { lateAfter: 10, cameraShare: 75 }, confirmed: null, open: true, started: true, people: [person("Ana", { mark: mark() }), person("Bo", { mark: mark({ excused: true }) }), person("Cy", { cameraFree: true })], moved: [], notHereYet: [], lastWeek: 13 };
  const states = (after: ClassSheet) => after.people.map(({ mark: { state } }) => state);
  const everyone = withChange(sheet, { do: "everyone-here" });
  expect(states(everyone)).toEqual(["HERE", null, "HERE"]);
  expect(states(withChange(everyone, { do: "undo-here", userIds: ["Ana"] }))).toEqual([null, null, "HERE"]);
  expect(withChange(sheet, { do: "camera", userId: "Cy", off: true }).people[2]!.mark).toMatchObject({ cameraOff: true, cameraExcused: true });
  // What's picked for longer shows right away too, and a camera that waits for an answer has one then.
  const { userId } = sheet.people[0]!;
  const off = withChange(withChange(sheet, { do: "mark", userId, state: "HERE" }), { do: "camera", userId, off: true });
  expect(withChange(off, { do: "exception", userId, kind: "CAMERA", off: false, untilWeek: 4 }).people[0]).toMatchObject({ cameraFree: true, cameraUntil: 4, mark: { cameraExcused: true } });
  expect(withChange(sheet, { do: "exception", userId, kind: "SPEAKING", off: false, untilWeek: null }).people[0]).toMatchObject({ quiet: true, quietUntil: null });
});

it("takes from the meeting what nobody tapped, and says where a mark is from", () => {
  const how = { cameraFree: false, inPerson: false };
  const seen = { state: "LATE", cameraOff: true, cameraShare: 40, tookPart: true } as const;
  const from = { ...mark(), ...fromMeeting(mark(), seen, how) };
  expect(from).toMatchObject({ state: "LATE", stateBy: "MEETING", cameraOff: true, cameraExcused: null, cameraBy: "MEETING", cameraShare: 40, tookPart: true, partBy: "MEETING" });
  expect(meetingInWords(from, false)).toBe("From the meeting: late, camera off, took part. Camera on 40% of the time.");
  // The camera comes on again, and the state stays what it was.
  expect(fromMeeting(from, { ...seen, state: "HERE", cameraOff: false, cameraShare: 80 }, how)).toEqual({ cameraShare: 80, cameraOff: false, cameraExcused: null, cameraBy: "MEETING" });
  expect(withoutMeeting(from)).toEqual({ state: null, stateBy: null, cameraOff: false, cameraExcused: null, cameraBy: null, cameraShare: null, tookPart: false, partBy: null });

  // Someone tapped all of it, or did before a meeting could.
  const tapped = mark({ state: "HERE", stateBy: "HAND", cameraBy: "HAND", partBy: "HAND" });
  expect(fromMeeting(tapped, seen, how)).toEqual({ cameraShare: 40 });
  expect(fromMeeting(mark({ state: "HERE", cameraOff: true, cameraExcused: false }), { ...seen, cameraOff: false }, how)).toMatchObject({ cameraShare: 40, tookPart: true });
  expect(fromMeeting(mark({ state: "HERE", cameraOff: true, cameraExcused: false }), { ...seen, cameraOff: false }, how)).not.toHaveProperty("cameraOff");
  expect(withoutMeeting({ ...tapped, tookPart: true })).toEqual({ cameraShare: null });
  expect(fromMeeting(mark({ state: "ABSENT", stateBy: "HAND" }), seen, how)).toEqual({});
  // They said they wouldn't come, and did.
  expect(fromMeeting(mark({ excused: true, reason: "A trip" }), { state: "HERE" }, how)).toEqual({ state: "HERE", stateBy: "MEETING" });
  // Nothing about a camera that can be off, or in a room.
  for (const free of [{ ...how, cameraFree: true }, { ...how, inPerson: true }]) expect(Object.keys(fromMeeting(mark(), seen, free))).toEqual(["state", "stateBy", "tookPart", "partBy"]);
});

it("keeps the weeks someone is excused for when a pick in another class adds to them", () => {
  expect(weeksAfter(null, 3, 5)).toEqual({ fromWeek: 3, untilWeek: 5 });
  // It starts later: the end stays, with the weeks between.
  expect(weeksAfter({ fromWeek: 4, untilWeek: null }, 3, 3)).toEqual({ fromWeek: 3, untilWeek: null });
  expect(weeksAfter({ fromWeek: 6, untilWeek: 8 }, 3, 3)).toEqual({ fromWeek: 3, untilWeek: 8 });
  // It's for this class: the pick is the new end.
  expect(weeksAfter({ fromWeek: 2, untilWeek: null }, 3, 3)).toEqual({ fromWeek: 2, untilWeek: 3 });
  // It was over: it goes on when it ended the week before, and starts again when it didn't.
  expect(weeksAfter({ fromWeek: 1, untilWeek: 2 }, 3, 4)).toEqual({ fromWeek: 1, untilWeek: 4 });
  expect(weeksAfter({ fromWeek: 1, untilWeek: 2 }, 5, 5)).toEqual({ fromWeek: 5, untilWeek: 5 });
});

it("says what's set for later classes, and nothing about this one", () => {
  expect(laterInWords(null, null, 3)).toBeNull();
  expect(laterInWords(3, null, 3)).toBeNull();
  expect(laterInWords(4, null, 3)).toMatch(/^Already set from Week 4 on\./);
  expect(laterInWords(4, 4, 3)).toMatch(/^Already set for Week 4\./);
  expect(laterInWords(4, 6, 3)).toMatch(/^Already set from Week 4 until Week 6\./);
});
