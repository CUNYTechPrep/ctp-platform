import { describe, expect, it } from "vitest";

import { feedInWords, meetingMarks, missed, namesToMatch, NOT_A_FELLOW, NOT_LIVE, presenceInWords, presenceOf, withEvent, withPick, type Live, type LiveEvent } from "./live";
import { answered, madeUpSheet, madeUpTime, MEETING } from "./made-up-meeting";
import { NO_MARK, withChange, type ClassPerson, type ClassSheet } from "./marks";

const person = (name: string, more: Partial<ClassPerson> = {}): ClassPerson => ({ userId: name.split(" ")[0]!.toLowerCase(), name, mark: NO_MARK, quiet: false, lastPart: null, cameraFree: false, cameraFrom: null, cameraUntil: null, quietFrom: null, quietUntil: null, ...more });
const people = [person("Ana Lima"), person("Bo Chen"), person("Dee Moss", { cameraFree: true })];
type Step = LiveEvent extends infer E ? (E extends LiveEvent ? Omit<E, "at"> : never) : never;
/** One event a minute, from 3:00 PM in New York. */
const play = (steps: Step[], from: Live = NOT_LIVE) => steps.reduce((live, step, minute) => withEvent(live, { ...step, at: new Date(Date.UTC(2027, 1, 12, 20, minute)).toISOString() } as LiveEvent, people), from);
const said = (live: Live, all = people) => feedInWords(live, all).map(({ text }) => text).reverse();
const how = (live: Live, userId: string) => presenceInWords(presenceOf(live, people, userId), people.find((one) => one.userId === userId)!);
const came = (seat: string, name: string, camera = true) => ({ kind: "came", seat, name, camera }) as const;

describe("the live part of a class", () => {
  it("says who came, left and turned their camera off, and how everyone is now", () => {
    const live = play([{ kind: "connected" }, { ...came("1", "Ana Lima"), before: true }, came("2", "bo  chen (he/him)", false), { kind: "camera", seat: "1", on: false }, { kind: "left", seat: "2" }, came("3", "Bo Chen")]);
    expect(said(live)).toEqual(["Bo Chen came in with their camera off", "Ana Lima turned their camera off", "Bo Chen left", "Bo Chen came back"]);
    expect(how(live, "ana")).toEqual({ text: "In, camera off since 3:03 PM", flag: true });
    expect(how(live, "bo")).toEqual({ text: "In, camera on", flag: false });
    expect(how(live, "dee").text).toBe("Not in the meeting");
    expect(how(play([came("2", "Bo Chen"), { kind: "left", seat: "2" }]), "bo").text).toBe("Left at 3:01 PM");
  });

  it("counts someone with two connections once", () => {
    const live = play([came("1", "Ana Lima"), came("2", "Ana Lima", false), { kind: "left", seat: "2" }]);
    expect(said(live)).toEqual(["Ana Lima came in"]);
    // The one with the camera goes, and the other stays.
    const phone = play([came("1", "Ana Lima"), came("2", "Ana Lima", false), { kind: "left", seat: "1" }]);
    expect(said(phone)).toEqual(["Ana Lima came in", "Ana Lima turned their camera off"]);
    expect(how(phone, "ana").text).toBe("In, camera off since 3:02 PM");
    // A second one without a camera doesn't start the time again, and leaving with it doesn't either.
    const dark = play([came("1", "Ana Lima", false), { kind: "tick" }, came("2", "Ana Lima", false)]);
    expect(how(dark, "ana").text).toBe("In, camera off since 3:00 PM");
    expect(how(play([came("1", "Ana Lima"), { kind: "camera", seat: "1", on: false }, came("2", "Ana Lima", false), { kind: "left", seat: "2" }]), "ana").text).toBe("In, camera off since 3:01 PM");
    // Nor when the one that came first leaves. Someone who was away in between starts again.
    expect(how(play([came("1", "Ana Lima", false), came("2", "Ana Lima", false), { kind: "left", seat: "1" }]), "ana").text).toBe("In, camera off since 3:00 PM");
    expect(how(play([came("1", "Ana Lima", false), { kind: "left", seat: "1" }, { kind: "tick" }, came("2", "Ana Lima", false)]), "ana").text).toBe("In, camera off since 3:03 PM");
  });

  it("doesn't flag a camera that can be off", () => {
    const live = play([came("1", "Dee Moss", false), { kind: "camera", seat: "1", on: true }, { kind: "camera", seat: "1", on: false }]);
    expect(said(live)).toEqual(["Dee Moss came in"]);
    expect(how(live, "dee")).toEqual({ text: "In, camera off is fine", flag: false });
    // Also when it was excused for this class alone, and not while it's unexcused.
    for (const [cameraExcused, flag] of [[true, false], [false, true], [null, true]] as const) expect(presenceInWords(presenceOf(play([came("1", "Ana Lima", false)]), people, "ana"), { cameraFree: false, mark: { ...NO_MARK, cameraOff: true, cameraExcused } }).flag).toBe(flag);
  });

  it("asks who a name is, and remembers it when they come back", () => {
    const live = play([came("1", "iPhone"), came("2", "Class TA")]);
    expect(namesToMatch(live, people)).toEqual({ unknown: ["iPhone", "Class TA"], picked: [] });
    const known = withPick(withPick(live, "iPhone", "bo"), "Class TA", NOT_A_FELLOW);
    expect(namesToMatch(known, people)).toEqual({ unknown: [], picked: [{ name: "iPhone", userId: "bo" }, { name: "Class TA", userId: NOT_A_FELLOW }] });
    expect(said(play([{ kind: "left", seat: "1" }, came("9", "iPhone")], known))).toEqual(["Bo Chen came in", "Bo Chen left", "Bo Chen came back"]);
    expect(namesToMatch(withPick(known, "iPhone", null), people).unknown).toEqual(["iPhone"]);
    // Two fellows with one name: nobody guesses. A name can be anything, also one that every object has.
    expect(namesToMatch(live, [...people, person("iPhone"), { ...person("iPhone"), userId: "other" }]).unknown).toContain("iPhone");
    expect(namesToMatch(play([came("1", "constructor"), came("2", "__proto__")]), people).unknown).toEqual(["constructor", "__proto__"]);
  });

  it("starts from who's there when it's connected again, and says when it stopped", () => {
    const ended = play([{ kind: "connected" }, came("1", "Ana Lima"), { kind: "ended" }]);
    expect(ended).toMatchObject({ state: "ended", at: "2027-02-12T20:02:00.000Z" });
    const again = play([{ kind: "connected" }, { ...came("5", "Bo Chen"), before: true }], ended);
    expect([how(again, "ana").text, how(again, "bo").text]).toEqual(["Not in the meeting", "In, camera on"]);
    expect(said(again)).toEqual(["Ana Lima came in"]);
    // Something about a connection that isn't there is nothing.
    expect(play([{ kind: "left", seat: "x" }, { kind: "camera", seat: "x", on: true }, { kind: "spoke", seat: "x" }])).toEqual({ ...NOT_LIVE, now: "2027-02-12T20:02:00.000Z" });
  });
});

describe("the marks from a meeting", () => {
  const START = Date.UTC(2027, 1, 12, 20);
  const sheet = { ...madeUpSheet(new Date(START).toISOString()), people } as ClassSheet;
  /** Each at a minute of the class. */
  const at = (steps: [number, Step][], from: Live = NOT_LIVE) => steps.reduce((live, [minute, step]) => withEvent(live, { ...step, at: new Date(START + minute * 60_000).toISOString() } as LiveEvent, people), from);
  const all = (live: Live, of = sheet) => {
    const { now, later } = meetingMarks(live, of);
    return [...now, ...later];
  };
  const of = (live: Live, userId: string) => all(live).find((one) => one.userId === userId);
  const on: [number, Step] = [-5, { kind: "connected" }];

  it("says here and late by when someone came, and nothing about whoever didn't", () => {
    expect(all(at([on, [-4, came("1", "Ana Lima")], [-1, { kind: "tick" }]]))).toEqual([]);
    const live = at([on, [-4, came("1", "Ana Lima")], [10, came("2", "Bo Chen")], [11, came("3", "Dee Moss")]]);
    expect([of(live, "ana")?.state, of(live, "bo")?.state, of(live, "dee")?.state]).toEqual(["HERE", "HERE", "LATE"]);
    expect(meetingMarks(at([on, [-4, came("1", "Ana Lima")], [1, { kind: "tick" }]]), sheet).now.map(({ userId }) => userId)).toEqual(["ana"]);
    // They came back, and the first time counts. Someone who left before it began wasn't there.
    expect(of(at([on, [1, came("1", "Ana Lima")], [5, { kind: "left", seat: "1" }], [40, came("4", "Ana Lima")]]), "ana")?.state).toBe("HERE");
    expect(of(at([on, [-4, came("1", "Ana Lima")], [-2, { kind: "left", seat: "1" }], [20, { kind: "tick" }]]), "ana")).toBeUndefined();
  });

  it("calls nobody late when the page itself came in late", () => {
    const live = at([[20, { kind: "connected" }], [20, { ...came("1", "Ana Lima"), before: true }], [25, came("2", "Bo Chen")]]);
    expect([of(live, "ana")?.state, of(live, "bo")?.state, missed(live, sheet).start]).toEqual(["HERE", "HERE", true]);
  });

  it("counts how long a camera was on, of the time they were in the meeting", () => {
    const steps: [number, Step][] = [on, [-4, came("1", "Ana Lima", false)], [10, { kind: "camera", seat: "1", on: true }]];
    // Too short to say anything.
    expect(of(at([...steps.slice(0, 2), [4, { kind: "tick" }]]), "ana")).toEqual({ userId: "ana", state: "HERE" });
    expect(of(at([...steps, [20, { kind: "tick" }]]), "ana")).toMatchObject({ cameraShare: 50, cameraOff: true });
    expect(of(at([...steps, [40, { kind: "tick" }]]), "ana")).toMatchObject({ cameraShare: 75, cameraOff: false });
    // Gone for a while, or in a breakout room: that time is nothing.
    expect(of(at([...steps, [20, { kind: "left", seat: "1" }], [60, { kind: "tick" }]]), "ana")).toMatchObject({ cameraShare: 50 });
    expect(of(at([...steps, [20, { kind: "room", seat: "1", in: true }], [30, { kind: "camera", seat: "1", on: false }], [50, { kind: "room", seat: "1", in: false }], [50, { kind: "camera", seat: "1", on: true }], [60, { kind: "tick" }]]), "ana")).toMatchObject({ cameraShare: 66 });
    // A laptop and a phone at once: the time counts once, and one camera is enough.
    expect(of(at([...steps, [20, came("2", "Ana Lima", false)], [30, { kind: "left", seat: "2" }], [40, { kind: "tick" }]]), "ana")).toMatchObject({ cameraShare: 75 });
    // After it's over, nothing goes on.
    expect(of(at([...steps, [40, { kind: "ended" }], [80, { kind: "tick" }]]), "ana")).toMatchObject({ cameraShare: 75 });
  });

  it("says nothing about cameras when it saw too little of the class", () => {
    const live = at([on, [0, came("1", "Ana Lima", false)], [10, { kind: "tick" }], [40, { kind: "connected" }], [40, { ...came("5", "Ana Lima", false), before: true }], [41, { kind: "tick" }]]);
    expect(missed(live, sheet)).toEqual({ start: false, watched: 27 });
    expect(of(live, "ana")).toEqual({ userId: "ana", state: "HERE" });
    // The time in between isn't time that their camera was off.
    const longer = at([[80, { kind: "tick" }]], live);
    expect(missed(longer, sheet).watched).toBeNull();
    expect(of(longer, "ana")).toMatchObject({ cameraShare: 0, cameraOff: true });
  });

  it("marks whoever spoke, once, and never someone's free camera", () => {
    const live = at([on, [0, came("1", "Dee Moss", false)], [3, { kind: "spoke", seat: "1" }], [4, { kind: "spoke", seat: "1" }], [30, { kind: "tick" }]]);
    expect(said(live)).toEqual(["Dee Moss came in", "Dee Moss spoke"]);
    const after = withChange(sheet, { do: "meeting", people: all(live) });
    expect(after.people[2]!.mark).toEqual({ ...NO_MARK, state: "HERE", stateBy: "MEETING", tookPart: true, partBy: "MEETING" });
    expect(all(live, after)).toEqual([]);
  });

  it("waits with a share that only moved a little, and has nothing for a class in a room or a confirmed one", () => {
    const live = at([on, [0, came("1", "Ana Lima")], [30, { kind: "tick" }]]);
    const after = withChange(sheet, { do: "meeting", people: all(live) });
    const next = at([[30, { kind: "camera", seat: "1", on: false }], [31, { kind: "tick" }]], live);
    expect(meetingMarks(next, after)).toMatchObject({ now: [], later: [{ userId: "ana", cameraShare: 96 }] });
    expect(all(next, { ...after, inPerson: true })).toEqual([]);
    expect(all(next, { ...after, confirmed: { at: sheet.startsAt, by: null } })).toEqual([]);
  });
});

describe("the made-up class", () => {
  const sheet = madeUpSheet("2027-02-12T20:00:00.000Z");
  it("plays everything the page can show, in order", () => {
    const live = MEETING.reduce((now, [seconds, event]) => withEvent(now, { ...event, at: new Date(Date.UTC(2027, 1, 12, 20, 0, seconds)).toISOString() } as LiveEvent, sheet.people), NOT_LIVE);
    expect(MEETING.map(([seconds]) => seconds)).toEqual(MEETING.map(([seconds]) => seconds).sort((a, b) => a - b));
    expect(live.state).toBe("ended");
    expect(new Set(live.feed.map(({ what }) => what))).toEqual(new Set(["came", "back", "left", "camera-on", "camera-off", "spoke"]));
    expect(namesToMatch(live, sheet.people).unknown).toEqual(["Class TA", "iPhone"]);
    expect(presenceOf(live, sheet.people, "hana")).toBeNull();
    expect(live.feed.filter(({ name, what }) => name === "Fay Osei" && what === "came")).toHaveLength(1);
  });

  it("ends with someone late, someone whose camera was off for long, and people who spoke", () => {
    let after = sheet;
    let live = NOT_LIVE;
    for (let second = 0; second <= 90; second += 1) {
      const at = madeUpTime(sheet.startsAt, second);
      for (const [when, event] of MEETING) if (when === second) live = withEvent(live, { ...event, at } as LiveEvent, sheet.people);
      const { now, later } = meetingMarks(live, after);
      if (now.length + later.length > 0) after = answered(after, { do: "meeting", people: [...now, ...later] });
    }
    const of = (userId: string) => after.people.find((one) => one.userId === userId)!.mark;
    expect(after.people.map(({ userId, mark }) => [userId, mark.state])).toEqual([["ana", "HERE"], ["bo", "HERE"], ["cy", null], ["dee", "HERE"], ["eli", null], ["fay", "LATE"], ["gus", "LATE"], ["hana", null]]);
    expect(after.people.filter(({ mark }) => mark.cameraOff).map(({ userId }) => userId)).toEqual(["gus"]);
    expect(after.people.filter(({ mark }) => mark.tookPart).map(({ userId }) => userId)).toEqual(["ana", "bo"]);
    expect(of("gus").cameraShare).toBeLessThan(75);
    expect(of("dee").cameraShare).toBeNull();
  });

  it("answers a tap like the server does", () => {
    const at = new Date("2027-02-12T21:00:00.000Z");
    expect(answered(answered(sheet, { do: "confirm" }, at), { do: "open-again" }).confirmed).toBeNull();
    const off = answered(answered(sheet, { do: "mark", userId: "bo", state: "HERE" }), { do: "camera", userId: "bo", off: true });
    const free = answered(off, { do: "exception", userId: "bo", kind: "CAMERA", off: false, untilWeek: 5 }).people.find(({ userId }) => userId === "bo");
    expect(free).toMatchObject({ cameraFree: true, cameraUntil: 5, mark: { cameraOff: true, cameraExcused: true } });
    const unexcused = answered(answered(off, { do: "camera-excuse", userId: "bo", excused: false }), { do: "exception", userId: "bo", kind: "CAMERA", off: false, untilWeek: 5 });
    expect(unexcused.people.find(({ userId }) => userId === "bo")!.mark.cameraExcused).toBe(false);
    // Whoever said ahead that they can't come is absent once it's confirmed.
    expect(answered(sheet, { do: "confirm" }, at).people.find(({ userId }) => userId === "cy")!.mark).toMatchObject({ state: "ABSENT", excused: true });
    expect(answered(sheet, { do: "exception", userId: "fay", kind: "SPEAKING", off: true, untilWeek: null }).people.find(({ userId }) => userId === "fay")!.quiet).toBe(false);
  });
});
