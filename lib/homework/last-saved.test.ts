import { expect, it } from "vitest";

import { isOld, lastSaveOver, leftWork } from "./last-saved";

const [ONE, TWO] = ["2027-02-01T12:00:00.000Z", "2027-02-01T12:00:05.000Z"];

it("knows work that's older than the last save, for that person and that problem", () => {
  expect(isOld("maya", "a", null)).toBe(false);
  leftWork("maya", "a", () => ONE, Promise.resolve());
  expect(isOld("maya", "a", null)).toBe(true);
  expect(isOld("maya", "a", ONE)).toBe(false);
  expect(isOld("maya", "a", TWO)).toBe(false);
  expect(isOld("maya", "b", null)).toBe(false);
  expect(isOld("priya", "a", null)).toBe(false);
});

it("waits for a save that was on its way when they left", async () => {
  let at = ONE;
  let finish = () => {};
  leftWork("maya", "c", () => at, new Promise<void>((resolve) => (finish = resolve)));
  expect(isOld("maya", "c", ONE)).toBe(false);
  at = TWO;
  finish();
  await lastSaveOver("maya", "c");
  expect(isOld("maya", "c", ONE)).toBe(true);
});

it("isn't old when nothing was ever saved, or the last save failed", async () => {
  leftWork("maya", "d", () => null, Promise.reject(new Error("offline")));
  await lastSaveOver("maya", "d");
  expect(isOld("maya", "d", null)).toBe(false);
});
