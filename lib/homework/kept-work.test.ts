import { expect, it } from "vitest";

import { NO_CLAIMS } from "./entry";
import { buildsOn, dropOldWork, KEEP_DAYS, partFor, readWork, wasSaved, workKeeper, workKey, writeWork, type KeptWork, type Unsaved } from "./kept-work";

const [FIRST, LATER] = ["2027-02-01T12:00:00.000Z", "2027-02-01T12:30:00.000Z"];
const NOW = new Date("2027-02-01T13:00:00.000Z");
const unsaved: Unsaved = { patch: { body: "Mine." }, expectedUpdatedAt: FIRST, name: "save", tries: 2, sent: false };
const kept: KeptWork = { ...unsaved, at: NOW.toISOString() };

function fakeStore(start: Record<string, string> = {}) {
  const map = new Map(Object.entries(start));
  return { map, store: { getItem: (key: string) => map.get(key) ?? null, setItem: (key: string, value: string) => void map.set(key, value), removeItem: (key: string) => void map.delete(key), key: (index: number) => [...map.keys()][index] ?? null, get length() { return map.size; } } };
}

it("reads back what it wrote, and nothing else", () => {
  expect(readWork(writeWork(unsaved, NOW))).toEqual(kept);
  for (const stored of [null, "", "{", "[]", '"hi"', JSON.stringify({ ...kept, patch: { body: 3 } }), JSON.stringify({ ...kept, more: 1 })]) expect(readWork(stored)).toBeNull();
});

it("hides keys in an agent log before it keeps them", () => {
  const claims = { ...NO_CLAIMS, agents: { text: "", link: "", turns: "You: the password: hunter2" } };
  expect(writeWork({ ...unsaved, patch: { claims } }, NOW)).not.toContain("hunter2");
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

it("deletes its own copy once it's saved, and not another tab's", () => {
  const { map, store } = fakeStore();
  const [one, two] = [workKeeper("k", () => store, () => NOW), workKeeper("k", () => store, () => NOW)];
  expect(one.keep(unsaved)).toBe(true);
  expect(two.keep({ ...unsaved, name: "two" })).toBe(true);
  one.keep(null);
  expect(readWork(map.get("k")!)?.name).toBe("two");
  two.keep(null);
  expect(map.size).toBe(0);
});

it("says so when the browser won't keep it", () => {
  const refuses = () => {
    throw new Error("Storage is turned off.");
  };
  expect(workKeeper("k", refuses).keep(unsaved)).toBe(false);
});

it("clears out copies that are old or broken, and leaves everything else", () => {
  const old = new Date(NOW.getTime() - (KEEP_DAYS * 24 + 1) * 3_600_000);
  const { map, store } = fakeStore({ [workKey("a", "1")]: writeWork(unsaved, old), [workKey("a", "2")]: writeWork(unsaved, NOW), [workKey("b", "1")]: "?", "ctp-interview:a:1": "[]" });
  dropOldWork(store, NOW);
  expect([...map.keys()]).toEqual([workKey("a", "2"), "ctp-interview:a:1"]);
});
