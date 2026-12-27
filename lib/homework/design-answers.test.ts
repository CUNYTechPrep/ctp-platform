import { describe, expect, it } from "vitest";

import { designAnswersSchema, unfinishedDiagram, usesAllowedKinds, type DesignAnswer } from "./design-answers";
import { MAX_DIAGRAMS } from "./design-limits";
import { DIAGRAM_KINDS } from "./diagram";
import { kindsOf, ownType, type DiagramType } from "./diagram-types";

const answer = (data: Partial<DesignAnswer["diagram"]["nodes"][number]["data"]> = {}, explanation = "Why."): DesignAnswer => ({
  title: "",
  diagram: { nodes: [{ id: "a", position: { x: 0, y: 0 }, data: { label: "a", kind: "table", ...data } }], edges: [] },
  explanation,
});
const empty: DesignAnswer = { title: "", diagram: { nodes: [], edges: [] }, explanation: "" };

describe("the pieces a fellow can add", () => {
  it("is tables only, or everything except an app map's stored data", () => {
    expect([ownType("NONE"), ownType("TABLES"), ownType("ALL")]).toEqual([null, "tables", "system"]);
    expect(kindsOf("tables")).toEqual(["table"]);
    expect([...kindsOf("system")].sort()).toEqual(DIAGRAM_KINDS.filter((kind) => kind !== "store").sort());
  });

  it("goes by the diagram's own type, and by the exercise for one that has none", () => {
    const typed = (type: DiagramType, one: DesignAnswer): DesignAnswer => ({ ...one, diagram: { ...one.diagram, type } });
    const server = answer({ kind: "server" });
    expect(usesAllowedKinds([answer()], "TABLES")).toBe(true);
    expect(usesAllowedKinds([answer(), server], "TABLES")).toBe(false);
    expect(usesAllowedKinds([answer(), typed("system", server)], "TABLES")).toBe(true);
    expect(usesAllowedKinds([server], "ALL")).toBe(true);
    expect(usesAllowedKinds([server, typed("tables", server)], "ALL")).toBe(false);
    expect(usesAllowedKinds([typed("system", server)], "NONE")).toBe(false);
  });

  it("refuses marks that belong to an app map, and a type that isn't one", () => {
    expect(usesAllowedKinds([answer({ youAreHere: true })], "ALL")).toBe(false);
    expect(designAnswersSchema.safeParse([{ ...empty, diagram: { ...empty.diagram, type: "sequence" } }]).success).toBe(false);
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
