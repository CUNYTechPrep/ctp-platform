import { describe, expect, it } from "vitest";

import { feedInWords, namesToMatch, NOT_A_FELLOW, NOT_LIVE, presenceInWords, presenceOf, withEvent, withPick, type Live, type LiveEvent } from "./live";
import { answered, madeUpSheet, MEETING } from "./made-up-meeting";
import { NO_MARK, type ClassPerson } from "./marks";

const person = (name: string, more: Partial<ClassPerson> = {}): ClassPerson => ({ userId: name.split(" ")[0]!.toLowerCase(), name, mark: NO_MARK, quiet: false, lastPart: null, cameraFree: false, cameraUntil: null, quietUntil: null, ...more });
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
    expect(play([{ kind: "left", seat: "x" }, { kind: "camera", seat: "x", on: true }])).toEqual(NOT_LIVE);
  });
});

describe("the made-up class", () => {
  const sheet = madeUpSheet("2027-02-12T20:00:00.000Z");
  it("plays everything the page can show, in order", () => {
    const live = MEETING.reduce((now, [seconds, event]) => withEvent(now, { ...event, at: new Date(Date.UTC(2027, 1, 12, 20, 0, seconds)).toISOString() } as LiveEvent, sheet.people), NOT_LIVE);
    expect(MEETING.map(([seconds]) => seconds)).toEqual(MEETING.map(([seconds]) => seconds).sort((a, b) => a - b));
    expect(live.state).toBe("ended");
    expect(new Set(live.feed.map(({ what }) => what))).toEqual(new Set(["came", "back", "left", "camera-on", "camera-off"]));
    expect(namesToMatch(live, sheet.people).unknown).toEqual(["Class TA", "iPhone"]);
    expect(presenceOf(live, sheet.people, "hana")).toBeNull();
    expect(live.feed.filter(({ name, what }) => name === "Fay Osei" && what === "came")).toHaveLength(1);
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
