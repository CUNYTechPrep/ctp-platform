import { expect, it } from "vitest";

import type { Db } from "../auth/store";
import { boardPlaces } from "./access";

const now = new Date("2027-03-01T12:00:00Z");

it("leaves out a semester whose cohort was deleted while the boards were read", async () => {
  const semesters = [
    { id: "gone:spring", term: "SPRING", cohort: null },
    { id: "here:spring", term: "SPRING", cohort: { name: "Here" } },
  ];
  const db = { semester: { findMany: async () => semesters } } as unknown as Db;
  const places = await boardPlaces(db, { userId: "staff", roles: [], places: [] } as unknown as Parameters<typeof boardPlaces>[1], true, now);
  expect(new Set(places.map(({ semesterId }) => semesterId))).toEqual(new Set(["here:spring"]));
  expect(places.length).toBeGreaterThan(0);
});
