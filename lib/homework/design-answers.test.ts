import { describe, expect, it } from "vitest";

import { allowedKinds, designAnswersSchema, unfinishedDiagram, usesAllowedKinds, type DesignAnswer } from "./design-answers";
import { MAX_DIAGRAMS } from "./design-limits";

const answer = (data: Partial<DesignAnswer["diagram"]["nodes"][number]["data"]> = {}, explanation = "Why."): DesignAnswer => ({
  title: "",
  diagram: { nodes: [{ id: "a", position: { x: 0, y: 0 }, data: { label: "a", kind: "table", ...data } }], edges: [] },
  explanation,
});
const empty: DesignAnswer = { title: "", diagram: { nodes: [], edges: [] }, explanation: "" };

describe("the pieces a fellow can add", () => {
  it("is tables only, or everything except an app map's stored data", () => {
    expect(allowedKinds("NONE")).toEqual([]);
    expect(allowedKinds("TABLES")).toEqual(["table"]);
    expect(allowedKinds("ALL")).toEqual(expect.arrayContaining(["table", "server", "database", "queue"]));
    expect(allowedKinds("ALL")).not.toContain("store");
  });

  it("refuses the others, and marks that belong to an app map", () => {
    expect(usesAllowedKinds([answer()], "TABLES")).toBe(true);
    expect(usesAllowedKinds([answer(), answer({ kind: "server" })], "TABLES")).toBe(false);
    expect(usesAllowedKinds([answer({ kind: "server" })], "ALL")).toBe(true);
    expect(usesAllowedKinds([answer({ youAreHere: true })], "ALL")).toBe(false);
  });
});

it("designAnswersSchema limits how many and how big", () => {
  expect(designAnswersSchema.safeParse(Array.from({ length: MAX_DIAGRAMS }, () => answer())).success).toBe(true);
  expect(designAnswersSchema.safeParse(Array.from({ length: MAX_DIAGRAMS + 1 }, () => answer())).success).toBe(false);
  const columns = Array.from({ length: 40 }, () => "x".repeat(80));
  const big = { ...empty, diagram: { nodes: Array.from({ length: 60 }, (_, index) => ({ id: `${index}`, position: { x: 0, y: 0 }, data: { label: "a", kind: "table" as const, columns } })), edges: [] } };
  expect(designAnswersSchema.safeParse([big]).error!.issues[0]!.message).toBe("That diagram is too big to save.");
});

it("unfinishedDiagram names the first drawing that isn't done", () => {
  expect(unfinishedDiagram([answer()])).toBeNull();
  expect(unfinishedDiagram([empty])).toContain("nothing in your diagram");
  expect(unfinishedDiagram([answer(), empty])).toContain("nothing in diagram 2");
  expect(unfinishedDiagram([answer(), answer({}, " ")])).toContain("Write what diagram 2 shows");
});
