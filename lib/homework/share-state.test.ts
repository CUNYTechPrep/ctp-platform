import { expect, it } from "vitest";

import { canBeShared, flagFilter } from "./share-state";

it("shows everything without a filter it knows", () => {
  expect([undefined, "all", "problems", "exercises", "3"].map((id) => flagFilter(id).kind)).toEqual([null, null, "CODE", "WRITING", null]);
});

it("leaves out self-advocacy and what is only ticked off", () => {
  expect((["CODE", "WRITING", "ENTRY", "TICK"] as const).map(canBeShared)).toEqual([true, true, false, false]);
});
