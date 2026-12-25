import { describe, expect, it } from "vitest";

import { diagramSchema } from "./diagram";
import { MAX_COLUMNS, MAX_NAME_CHARS, readTableForm } from "./table-form";

const lines = (count: number) => Array.from({ length: count }, (_, index) => `c${index}`).join("\n");

describe("readTableForm", () => {
  it("reads one column on each line, and the key the way the column is written", () => {
    expect(readTableForm(" id \n\nName\n", "NAME, id,")).toEqual({ ok: true, columns: ["id", "Name"], keys: ["id", "Name"] });
    expect(readTableForm("", "")).toEqual({ ok: true, columns: [], keys: [] });
  });

  it.each([
    ["a column that's there twice", "id\nname\nid", "", "“id” is there twice"],
    ["too many columns", lines(MAX_COLUMNS + 1), "", "That's 41 columns. A table can have 40."],
    ["a column that's too long", "x".repeat(MAX_NAME_CHARS + 1), "", "is 81 characters. A column can have 80."],
    ["a key that isn't a column", "id\nname", "id, nmae", "“nmae” is in the primary key"],
  ])("says so for %s", (_what, columns, keys, message) => {
    expect(readTableForm(columns, keys)).toEqual({ ok: false, message: expect.stringContaining(message) });
  });

  it("takes as much as a drawing can hold", () => {
    const table = (columns: string[]) => diagramSchema.safeParse({ nodes: [{ id: "t", position: { x: 0, y: 0 }, data: { label: "t", kind: "table", columns } }], edges: [] }).success;
    expect(table(lines(MAX_COLUMNS).split("\n"))).toBe(true);
    expect(table(lines(MAX_COLUMNS + 1).split("\n"))).toBe(false);
    expect([table(["x".repeat(MAX_NAME_CHARS)]), table(["x".repeat(MAX_NAME_CHARS + 1)])]).toEqual([true, false]);
  });
});
