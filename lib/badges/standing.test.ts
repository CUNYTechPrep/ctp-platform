import { describe, expect, it } from "vitest";

import type { Progress } from "../homework/fellow";
import { fellowsHref, fellowHref, NO_FILTERS, readFilters, readOrder, isPlain, oldAddress } from "./filters";
import { countEntries, entriesInWords, names, type EntryWeek } from "./standing";

const NOW = new Date("2027-03-01T12:00:00Z");
const [PAST, LATER] = [new Date("2027-02-20T20:00:00Z"), new Date("2027-03-05T20:00:00Z")];
const week = (progress: Progress, due = PAST): EntryWeek => ({ week: 1, progress, due });
const say = (...weeks: EntryWeek[]) => entriesInWords(countEntries(weeks, NOW));

describe("how someone stands with their entries", () => {
  it("counts what's due, and what came in before that", () => {
    expect(say(week("turned-in"), week("turned-in-late"), week("past-due"), week("started", LATER))).toBe("2 of 3 turned in");
    expect(say(week("turned-in"), week("turned-in", LATER))).toBe("2 of 2 turned in");
    expect(say(week("not-started", LATER))).toBe("None due yet");
    expect(say()).toBe("None due yet");
  });

  it("leaves out what's excused, and says so", () => {
    expect(say(week("turned-in"), week("excused"))).toBe("1 of 1 turned in, 1 excused");
    expect(say(week("excused"))).toBe("None due, 1 excused");
  });

  it("has one they asked about as missing until someone says yes, once it's due", () => {
    expect(countEntries([week("excuse-asked"), week("excuse-asked", LATER)], NOW)).toEqual({ of: 1, turnedIn: 0, missing: 1, excused: 0 });
  });
});

describe("whose name someone wrote", () => {
  const maya = { name: "Maya Okafor", login: "example-maya", sameName: false };
  it.each(["Maya Okafor", " maya  okafor. ", "Maya Okafor (example-maya)", "example-maya"])("finds %s", (who) => expect(names({ who }, maya)).toBe(true));
  it.each(["Maya", "Maya Okafor-Lee", "Maya Okafor (someone-else)", "", "."])("doesn't guess for “%s”", (who) => expect(names({ who }, maya)).toBe(false));

  it("needs the login when another fellow has the same name", () => {
    expect(names({ who: "Maya Okafor" }, { ...maya, sameName: true })).toBe(false);
    expect(names({ who: "Maya Okafor (Example-Maya)" }, { ...maya, sameName: true })).toBe(true);
    // The name box writes the whole name, also one with a period at the end.
    for (const who of ["Maya Okafor Jr. (example-maya)", "Maya Okafor Jr (example-maya)"]) expect(names({ who }, { ...maya, name: "Maya Okafor Jr.", sameName: true })).toBe(true);
  });

  it("finds nobody without a name", () => {
    expect(names({ who: "" }, { name: " ", login: null, sameName: false })).toBe(false);
  });
});

describe("the address", () => {
  it("keeps the filters from the list to a fellow and back", () => {
    const filters = { q: "ana & co", section: "s1", missing: false, ready: false, shown: false, check: false, noStar: false, role: "TPM" as const };
    const read = (href: string) => readFilters(Object.fromEntries(new URL(href, "https://ctp.example").searchParams));
    expect(read(fellowsHref(filters, 3))).toEqual({ ...filters, page: 3 });
    expect(read(fellowHref("u1", filters, "week"))).toEqual({ ...filters, page: 1 });
    // Everyone, with an address that says so. Without anything the list opens on who's ready to review.
    expect(fellowsHref(NO_FILTERS)).toBe("/fellows?show=all");
    expect(fellowsHref({ ...NO_FILTERS, section: "s1" })).toBe("/fellows?section=s1&show=all");
    expect([{}, { section: "s1" }, { show: "all" }, { q: "" }, { page: "2" }].map(isPlain)).toEqual([true, true, false, false, true]);
    expect(fellowsHref(NO_FILTERS, 2)).toBe("/fellows?page=2&show=all");
    // What the page picked by itself isn't in the address, so a search from there is still for everyone.
    expect(fellowsHref({ ...NO_FILTERS, section: "s1", ready: true }, 2, true)).toBe("/fellows?section=s1&page=2");
    expect(fellowsHref({ ...NO_FILTERS, ready: true }, 1, true)).toBe("/fellows");
    expect(oldAddress("/fellows/u1", { ready: "2", by: "part", q: "" })).toBe("/fellows/u1?ready=2&by=part");
    expect(oldAddress("/fellows", {})).toBe("/fellows");
    expect(fellowHref("u/1", NO_FILTERS, "week")).toBe("/fellows/u%2F1");
    expect(readOrder({ by: "part" })).toBe("part");
    expect(readOrder({ by: "gate" })).toBe("week");
    expect(readFilters({ page: "-2", missing: "yes", q: ["a", "b"] })).toEqual({ q: "a", section: "", missing: false, ready: false, shown: false, check: false, noStar: false, role: "", page: 1 });
    expect(read(fellowsHref({ ...NO_FILTERS, ready: true }))).toMatchObject({ ready: true, missing: false });
    expect(read(fellowsHref({ ...NO_FILTERS, ready: true, shown: true }))).toMatchObject({ ready: true, shown: true });
    expect(readFilters({ missing: "1", check: "1" })).toMatchObject({ check: true, missing: false });
    expect(readFilters({ missing: "1", star: "0", role: "tpm" })).toMatchObject({ noStar: true, missing: false, role: "" });
    expect(fellowsHref({ ...NO_FILTERS, noStar: true })).toBe("/fellows?star=0");
    expect(readFilters({ missing: "1", role: "devops" })).toMatchObject({ role: "DEVOPS", missing: false });
    expect(readFilters({ role: "any" }).role).toBe("ANY");
    expect(readFilters({ role: "boss" }).role).toBe("");
    expect(readFilters({ role: "tpm", ready: "1" })).toMatchObject({ role: "", ready: true });
    expect(readFilters({ missing: "1", ready: "1" })).toMatchObject({ ready: true, missing: false });
  });
});
