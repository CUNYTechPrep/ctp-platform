import { describe, expect, it } from "vitest";

import type { Diagram } from "@/lib/homework/diagram";
import { applyChanges, type TableChange } from "@/lib/homework/table-changes";

import { drawsInTurn } from "./replies";

const add = (table: string): TableChange => ({ do: "add_table", table, columns: ["id"], to: "", label: "", from_column: "", to_column: "" });

describe("written replies for a drawing", () => {
  it("each change something, and it says when there are no more", async () => {
    const ask = drawsInTurn([[add("pets")], [add("vets")]]);
    let diagram: Diagram = { nodes: [], edges: [] };
    for (const table of ["pets", "vets"]) {
      const answer = await ask("anything", diagram, []);
      expect(answer).toEqual({ changes: [add(table)], leftOut: false });
      diagram = applyChanges(diagram, [add(table)]);
    }
    expect(await ask("anything", diagram, [])).toEqual({ problem: expect.stringContaining("no more replies") });
  });
});
