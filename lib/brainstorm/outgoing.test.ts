import { describe, expect, it } from "vitest";

import { bodyWith, carriedFrom, isMade, newLabel, problemIn, rowsOf, sameList, writeOf, type ChangeItem, type NewItem } from "./outgoing";
import type { IssueNow } from "../github/write";

describe("the words that go out", () => {
  it.each(["Search by campus", "It finds a < b, and 5 > 3", "Snack bar ☕️ opens at 9:30 👩‍💻", "- one\n- two", "C# and F# files", "Ratio 3/4, 50%", "AT&T works", "It takes 1234567 readings", "A decade of data"])("lets %j through", (text) => expect(problemIn(text)).toBeNull());
  it.each([
    ["<b>bold</b>", "HTML"], ["<!-- hidden -->", "HTML"], ["&#64;someone", "HTML"], ["a &lt; b", "HTML"],
    ["see https://example.com", "link"], ["www.example.com", "link"], ["![x](y)", "link"], ["[text](y)", "link"], ["[text][ref]", "link"], ["[ref]: y", "link"],
    ["ask @someone", "@"], ["mail a@b.example", "@"],
    ["like #12", "number"], ["example/map#12", "number"], ["GH-12", "number"], ["in 1a2b3c4d", "number"],
    ["zero\u200bwidth", "nobody can see"], ["turned \u202e around", "nobody can see"], ["joined\u200dletters", "nobody can see"], ["tag \u{e0041}", "nobody can see"], ["null\u0000", "nobody can see"],
  ])("refuses %j", (text, why) => expect(problemIn(text)).toContain(why));
  it("wants a title on one line", () => {
    expect(problemIn("Two\nlines", true)).toContain("one line");
    expect(problemIn("Two\nlines")).toBeNull();
  });
});

const issue: IssueNow = { id: 1, number: 7, title: "Map", body: "Old words", state: "open", labels: ["type: feature", "Module: Owls", "size: small"], milestone: 1, assignees: [{ id: "1", login: "ana" }, { id: "9", login: "guest" }], pull: false };
const item = (set: ChangeItem["set"]): ChangeItem => ({ is: "change", card: "r#7", number: 7, title: "Map", seen: { title: "", labels: [], milestone: null, assignees: [], body: "" }, set, result: { is: "waiting" } });
const to = { sprint: 2, milestone: 3, login: null };

describe("the same list", () => {
  const photos = (mark: string, body = "It shows a photo"): NewItem => ({ is: "new", card: "d1", title: "Photos", body: `${body}\n\n(${mark})`, mark, labels: ["type: feature"], week: 5, who: null, result: { is: "waiting" } });
  it("is one that does the same, also with another mark, and however the database kept it", () => {
    expect(sameList([photos("aaaa"), item({ title: "New" })], [photos("bbbb"), item({ title: "New" })])).toBe(true);
    const { is, ...rest } = photos("aaaa");
    expect(sameList([{ ...rest, is } as NewItem], [photos("aaaa")])).toBe(true);
  });
  it("isn't one with other words, more in it, or an issue that's different on GitHub now", () => {
    expect(sameList([photos("aaaa")], [photos("bbbb", "It shows two")])).toBe(false);
    expect(sameList([photos("aaaa")], [photos("aaaa"), item({ title: "New" })])).toBe(false);
    const before = item({ title: "New" });
    expect(sameList([before], [{ ...before, seen: { ...before.seen, labels: ["help wanted"] } }])).toBe(false);
  });
});

describe("what a change sends", () => {
  it("is only what's different, and leaves every other label and person", () => {
    expect(writeOf(item({ size: "large", carried: 1 }), issue, to)).toEqual({ labels: ["type: feature", "Module: Owls", "size: large", "carried over: sprint 1"] });
    expect(writeOf(item({ week: 5, instead: ["1"], who: { member: "m", name: "Ben", accountId: "2" } }), issue, { ...to, login: "ben" })).toEqual({ milestone: 3, assignees: ["guest", "ben"] });
    expect(writeOf(item({ add: "More" }), issue, to)).toEqual({ body: "Old words\n\n## Added in the planning for Sprint 2\n\nMore" });
    expect(writeOf(item({ close: true, title: "Never both" }), issue, to)).toEqual({ state: "closed", state_reason: "not_planned" });
  });
  it("puts the label for live coding on and takes it off, and assigns nobody", () => {
    const given = item({ live: true, instead: ["1"], off: ["Ana"] });
    expect(writeOf(given, issue, to)).toEqual({ labels: ["type: feature", "Module: Owls", "size: small", "live coding"], assignees: ["guest"] });
    expect(rowsOf([given], 2, "")[0]!.does).toEqual(["Label: live coding. Your instructor codes it in class", "Takes Ana off it"]);
    expect(writeOf(item({ live: false, week: null }), { ...issue, labels: ["type: feature", "Live coding"] }, { ...to, milestone: null })).toEqual({ labels: ["type: feature"], milestone: null });
    expect(newLabel("live coding")).toMatchObject({ name: "live coding", description: "For the instructor to code live in class" });
  });
  it("can be found again on the issue", () => {
    const write = writeOf(item({ title: "New map", add: "More" }), issue, to);
    expect(isMade(write, issue)).toBe(false);
    expect(isMade(write, { ...issue, title: "New map", body: bodyWith(issue.body, 2, "More") })).toBe(true);
  });
  it("isn't done when someone closed the issue as finished", () => {
    const write = writeOf(item({ close: true }), issue, to);
    expect(isMade(write, { ...issue, state: "closed", state_reason: "completed" })).toBe(false);
    expect(isMade(write, { ...issue, state: "closed", state_reason: "not_planned" })).toBe(true);
  });
  it("says every word and every person of it before", () => {
    const does = (one: Parameters<typeof rowsOf>[0][number]) => rowsOf([one], 2, "")[0]!.does;
    expect(does(item({ instead: ["1"], off: ["Ana"], who: null }))).toEqual(["Takes Ana off it", "For nobody yet"]);
    expect(does(item({ instead: ["1"], off: ["Ana"] }))).toEqual(["Takes Ana off it"]);
    expect(does({ is: "label", name: "size: small", result: { is: "waiting" } })).toEqual(["Makes it in the repo, and says about it: “1 point”"]);
  });
  it("makes labels from its own list only", () => {
    expect([newLabel("size: small")?.name, newLabel("carried over: sprint 2")?.name, newLabel("module: owls"), newLabel("priority: high")]).toEqual(["size: small", "carried over: sprint 2", null, null]);
    expect([carriedFrom(["Carried over: sprint 1", "carried over: sprint 3"]), carriedFrom(["size: small"])]).toEqual([3, null]);
  });
});
