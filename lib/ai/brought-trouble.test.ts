import { expect, it } from "vitest";

import { troubleOf, troublesOf } from "./brought-trouble";

const fine = { status: "ready", lastCheck: { at: "2027-03-02T15:00:00.000Z", works: true }, used: 5, limit: 10, ownerLimit: null };

it("is quiet about a backend that works, or that nobody has tried", () => {
  for (const one of [fine, { ...fine, lastCheck: null }, { ...fine, lastCheck: { at: null, works: null } }, { ...fine, limit: null, used: 1e12 }]) expect(troubleOf(one)).toBeNull();
  // These say what's missing themselves.
  for (const status of ["no_models", "needs_approval", "deleting", "deleted"]) expect(troubleOf({ ...fine, status, lastCheck: { at: null, works: false } })).toBeNull();
});

it("says since when the provider refuses the key, in New York's days", () => {
  expect(troubleOf({ ...fine, lastCheck: { at: "2027-03-03T02:00:00.000Z", works: false } })).toEqual({ kind: "key", since: "2027-03-02" });
  expect(troubleOf({ ...fine, used: 10, lastCheck: { at: null, works: false } })).toEqual({ kind: "key", since: null });
});

it("goes by the lower limit", () => {
  expect(troubleOf({ ...fine, used: 10 })).toEqual({ kind: "limit", since: null });
  expect(troubleOf({ ...fine, ownerLimit: 5 })).toEqual({ kind: "limit", since: null });
  expect(troubleOf({ ...fine, limit: null, ownerLimit: 6 })).toBeNull();
});

it("says when CTP turned it off, and names only the ones with something wrong", () => {
  expect(troublesOf([{ ...fine, short: "acme", name: "Example" }, { ...fine, status: "off", short: "lab", name: "Lab" }])).toEqual([{ short: "lab", name: "Lab", kind: "off", since: null }]);
});
