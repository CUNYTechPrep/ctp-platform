// The count before the filters, without a database: it asks for exactly the people that the list without filters has.
// Who that is for each viewer is in profiles.test.ts and visibility.test.ts.

import { describe, expect, it } from "vitest";

import type { Db } from "../auth/store";
import { listDirectory, type DirectoryFilters } from "./service";
import type { Viewer } from "./visibility";

const NOW = new Date("2027-03-10T17:00:00Z");
const VIEWERS: [string, Viewer][] = [
  ["a fellow", { userId: "me", roles: ["FELLOW"], dropped: false }],
  ["a partner", { userId: "me", roles: ["EPL_PARTNER"], dropped: false }],
  ["staff", { userId: "me", roles: ["STAFF"], dropped: false }],
  ["someone without a role", { userId: "me", roles: [], dropped: false }],
];

/** What was counted, and what the page gets. Each count answers with a number of its own. */
async function counted(viewer: Viewer, filters: DirectoryFilters) {
  const asked: unknown[] = [];
  const db = { profile: { count: async ({ where }: { where: unknown }) => asked.push(where) * 10, findMany: async () => [] } };
  const { total, everyone } = await listDirectory(db as unknown as Db, viewer, filters, NOW);
  return { asked, total, everyone };
}

describe("the count before the filters", () => {
  it.each(VIEWERS)("is the list without filters for %s, never a wider one", async (_, viewer) => {
    const plain = await counted(viewer, { page: 2 });
    for (const filters of [{ q: "ana" }, { role: "MENTOR" as const }, { cohort: "c12" }]) {
      const { asked, total, everyone } = await counted(viewer, filters);
      expect(asked).toHaveLength(2);
      expect(asked[1]).toEqual(plain.asked[0]);
      expect(asked[0]).not.toEqual(plain.asked[0]);
      expect({ total, everyone }).toEqual({ total: 10, everyone: 20 });
    }
  });

  it("isn't asked for twice when there are no filters", async () => {
    const { asked, total, everyone } = await counted(VIEWERS[0]![1], { q: "" });
    expect(asked).toHaveLength(1);
    expect(everyone).toBe(total);
  });
});
