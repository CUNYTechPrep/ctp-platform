import { expect, it } from "vitest";

import { NO_CLAIMS } from "./entry";
import { buildsOn, copiesOf, dropCopy, dropOldWork, KEEP_DAYS, partFor, readWork, wasSaved, workKeeper, workKey, writeWork, type Copy, type KeptWork, type Store, type Unsaved } from "./kept-work";

const [FIRST, LATER] = ["2027-02-01T12:00:00.000Z", "2027-02-01T12:30:00.000Z"];
const NOW = new Date("2027-02-01T13:00:00.000Z");
const unsaved: Unsaved = { patch: { body: "Mine." }, expectedUpdatedAt: FIRST, name: "save", tries: 2, sent: false };
const kept: KeptWork = { ...unsaved, at: NOW.toISOString() };

function fakeStore(start: Record<string, string> = {}) {
  const map = new Map(Object.entries(start));
  return { map, store: { getItem: (key: string) => map.get(key) ?? null, setItem: (key: string, value: string) => void map.set(key, value), removeItem: (key: string) => void map.delete(key), key: (index: number) => [...map.keys()][index] ?? null, get length() { return map.size; } } };
}

it("reads back what it wrote, and nothing else", () => {
  expect(readWork(writeWork(kept))).toEqual(kept);
  for (const stored of [null, "", "{", "[]", '"hi"', JSON.stringify({ ...kept, patch: { body: 3 } }), JSON.stringify({ ...kept, more: 1 })]) expect(readWork(stored)).toBeNull();
});

it("hides keys in an agent log before it keeps them", () => {
  const claims = { ...NO_CLAIMS, agents: { text: "", link: "", turns: "You: the password: hunter2" } };
  expect(writeWork({ ...kept, patch: { claims } })).not.toContain("hunter2");
});

it("knows when the work was changed somewhere else", () => {
  expect(buildsOn(kept, { updatedAt: FIRST, saveId: "other.1" })).toBe(true);
  // An earlier try of ours got through, and only its answer was lost.
  expect(buildsOn(kept, { updatedAt: LATER, saveId: "save.2" })).toBe(true);
  expect(buildsOn(kept, { updatedAt: LATER, saveId: "other.1" })).toBe(false);
  expect(buildsOn(kept, { updatedAt: LATER, saveId: null })).toBe(false);
  expect(buildsOn({ ...kept, expectedUpdatedAt: null }, { updatedAt: null, saveId: null })).toBe(true);
});

it("knows when all of it was saved after all", () => {
  expect(wasSaved({ ...kept, sent: true }, "save.2")).toBe(true);
  expect(wasSaved({ ...kept, sent: true }, "save.1")).toBe(false);
  // They typed on after that try.
  expect(wasSaved(kept, "save.2")).toBe(false);
});

it("only puts back what the problem takes now", () => {
  expect(partFor({ body: "a", language: "python" }, "code")).toEqual({ language: "python" });
  expect(partFor({ body: "a" }, "drawing")).toBeNull();
  expect(partFor({ body: "" }, "text")).toEqual({ body: "" });
  expect(partFor({ claims: NO_CLAIMS, body: "a" }, "entry")).toEqual({ claims: NO_CLAIMS });
});

const KEY = workKey("me", "item");
/** A page that opened the problem, and goes on from `restored` when there is one. */
function openPage(store: Store, restored?: Copy, clock = () => NOW) {
  return workKeeper(KEY, restored, () => store, clock);
}

it("keeps a copy for each tab, so one tab saving doesn't lose what the other couldn't", () => {
  const { map, store } = fakeStore();
  const [stale, saving] = [openPage(store), openPage(store)];
  expect(stale.keep({ ...unsaved, name: "stale" })).toBe(true);
  // They type in the other tab, and that one saves.
  expect(saving.keep({ ...unsaved, name: "saving" })).toBe(true);
  expect(stale.has()).toBe(true);
  saving.keep(null);
  expect(saving.has()).toBe(false);
  expect(stale.has()).toBe(true);
  expect(copiesOf(store, "me", "item").map(({ work }) => work.name)).toEqual(["stale"]);
  stale.keep(null);
  expect(map.size).toBe(0);
});

it("finds every copy for one fellow and problem, the newest first", () => {
  const at = (hour: number) => writeWork({ ...kept, name: `at-${hour}`, at: `2027-02-01T1${hour}:00:00.000Z` });
  const { store } = fakeStore({ [KEY]: at(1), [`${KEY}:a`]: at(3), [`${KEY}:b`]: at(2), [`${KEY}:c`]: "?", [workKey("me", "item2")]: at(4), [`${workKey("you", "item")}:a`]: at(5) });
  expect(copiesOf(store, "me", "item").map(({ work }) => work.name)).toEqual(["at-3", "at-2", "at-1"]);
});

it("takes the place of the copy it goes on from, and knows when another page did that to its own", () => {
  const { map, store } = fakeStore();
  const first = openPage(store);
  first.keep(unsaved);
  const [copy] = copiesOf(store, "me", "item");
  const next = openPage(store, copy);
  next.keep(unsaved);
  expect(map.size).toBe(1);
  expect([first.has(), next.has()]).toEqual([false, true]);
  // The first page is still open, and they type there. Neither one loses anything.
  first.keep({ ...unsaved, patch: { body: "More." } });
  expect(copiesOf(store, "me", "item")).toHaveLength(2);
});

it("leaves a copy that changed since it was read", () => {
  const { map, store } = fakeStore();
  const page = openPage(store);
  page.keep(unsaved);
  const [copy] = copiesOf(store, "me", "item");
  page.keep({ ...unsaved, patch: { body: "More." } });
  dropCopy(store, copy!);
  expect(map.size).toBe(1);
});

it("has the time they changed it, and trying again leaves that", () => {
  const { store } = fakeStore();
  let now = NOW;
  const page = openPage(store, undefined, () => now);
  const when = () => copiesOf(store, "me", "item")[0]!.work.at;
  page.keep(unsaved);
  now = new Date("2027-02-01T15:00:00.000Z");
  page.keep({ ...unsaved, tries: 3, sent: true });
  expect(when()).toBe(NOW.toISOString());
  // Also after a reload.
  const next = openPage(store, copiesOf(store, "me", "item")[0], () => now);
  next.keep({ ...unsaved, tries: 4 });
  expect(when()).toBe(NOW.toISOString());
  next.keep({ ...unsaved, patch: { body: "More." } });
  expect(when()).toBe(now.toISOString());
});

it("says so when the browser won't keep it, and leaves the copy from before", () => {
  const refuses = () => {
    throw new Error("Storage is turned off.");
  };
  expect(workKeeper(KEY, undefined, refuses).keep(unsaved)).toBe(false);
  expect(workKeeper(KEY, undefined, refuses).has()).toBe(false);
  const { map, store } = fakeStore({ [KEY]: writeWork(kept) });
  const page = openPage({ ...store, length: 1, setItem: refuses }, copiesOf(store, "me", "item")[0]);
  expect(page.keep(unsaved)).toBe(false);
  expect(map.has(KEY)).toBe(true);
});

it("clears out copies that are old or broken, and leaves everything else", () => {
  const old = new Date(NOW.getTime() - (KEEP_DAYS * 24 + 1) * 3_600_000);
  const { map, store } = fakeStore({ [workKey("a", "1")]: writeWork({ ...kept, at: old.toISOString() }), [workKey("a", "2")]: writeWork(kept), [workKey("b", "1")]: "?", "ctp-interview:a:1": "[]" });
  dropOldWork(store, NOW);
  expect([...map.keys()]).toEqual([workKey("a", "2"), "ctp-interview:a:1"]);
});
