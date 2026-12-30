import { expect, it } from "vitest";

import type { CodeUse } from "./code-use";
import { nearLimits } from "./near-limit";

const NOW = new Date("2027-02-10T17:00:00Z");
const part = (name: "code" | "image" | "speak", used: number, limit = 3) => ({ name, used, limit, unit: "usd" as const, period: "month" as const });
const near = (use: Partial<CodeUse & { state: "ok" }>) => nearLimits({ state: "ok", keys: [], models: [], ...use }, NOW).map(({ keyName, part }) => [keyName, part]);

it("lists a part that only one of the keys with the same limits works for", () => {
  const first = { id: "a", name: "Laptop", used: 0, limit: 10, parts: [part("code", 0, 10), part("image", 0)] };
  const second = { id: "b", name: "Voices", shares: "a", parts: [part("speak", 3)] };
  expect(near({ keys: [first], models: [second] })).toEqual([["Voices", "Speech"]]);
  expect(near({ keys: [first, { ...second, used: 0, limit: 10 }] })).toEqual([["Voices", "Speech"]]);
  // A key that's off can't use more.
  expect(near({ keys: [first], models: [{ ...second, state: "off" }] })).toEqual([]);
});

it("lists what several keys share once", () => {
  const key = (id: string) => ({ id, name: id, shares: "a", parts: [part("image", 3)] });
  expect(near({ models: [key("a"), key("b")] })).toEqual([["a", "Making images"]]);
});
