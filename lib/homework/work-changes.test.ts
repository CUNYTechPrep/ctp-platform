import { describe, expect, it } from "vitest";

import type { Diagram } from "./diagram";
import { applyChange, type TableChange } from "./table-changes";
import { isChanges, isSeenWork, MAX_CHANGE_CHARS, MAX_CHANGES, moveSeen, seeWork, workChanges, type WorkOnPage } from "./work-changes";

const NOTHING: Diagram = { nodes: [], edges: [] };
const edit = (diagram: Diagram, change: Partial<TableChange> & Pick<TableChange, "do" | "table">) => applyChange(diagram, { columns: [], to: "", label: "", from_column: "", to_column: "", ...change })!;
const drawn = (...diagrams: (Diagram | { title: string; diagram: Diagram; explanation?: string })[]): WorkOnPage => ({ body: "", language: null, drafts: {}, answers: diagrams.map((one) => ({ title: "nodes" in one ? "" : one.title, explanation: "nodes" in one ? "" : (one.explanation ?? ""), diagram: "nodes" in one ? one : one.diagram })) });
const between = (before: WorkOnPage, now: WorkOnPage) => workChanges(seeWork(before), seeWork(now));

const pets = edit(NOTHING, { do: "add_table", table: "pets", columns: ["id", "name", "owner"] });
const both = edit(pets, { do: "add_table", table: "owners", columns: ["id", "phone"] });
const joined = edit(both, { do: "add_arrow", table: "pets", to: "owners", from_column: "owner", to_column: "id" });

describe("what changed in a drawing", () => {
  it("says what was added and what's gone, and an arrow goes with its table", () => {
    expect(between(drawn(pets), drawn(joined))).toEqual(["Added the table owners: id, phone", "Added an arrow from pets.owner to owners.id"]);
    expect(between(drawn(joined), drawn(pets))).toEqual(["Removed the table owners"]);
    expect(between(drawn(joined), drawn(both))).toEqual(["Removed the arrow from pets.owner to owners.id"]);
    expect(between(drawn(), drawn(pets))).toEqual(["Added the table pets: id, name, owner"]);
  });

  it("says a new name once, also when an arrow is on it", () => {
    expect(between(drawn(joined), drawn(edit(joined, { do: "rename_table", table: "owners", to: "people" })))).toEqual(["Renamed the table owners to people"]);
    expect(between(drawn(joined), drawn(edit(joined, { do: "rename_column", table: "pets", columns: ["owner"], to: "owner_id" })))).toEqual(["In pets, renamed owner to owner_id"]);
  });

  it("says what changed in a table, and on an arrow", () => {
    const more = edit(edit(pets, { do: "add_columns", table: "pets", columns: ["born", "color"] }), { do: "set_primary_key", table: "pets", columns: ["id"] });
    expect(between(drawn(pets), drawn(more))).toEqual(["Added to pets: born, color", "The primary key of pets is id now"]);
    expect(between(drawn(more), drawn(edit(more, { do: "remove_columns", table: "pets", columns: ["color"] })))).toEqual(["Removed from pets: color"]);
    expect(between(drawn(joined), drawn(edit(joined, { do: "add_arrow", table: "pets", to: "owners", label: "belongs to" })))).toEqual(["Changed what an arrow says, and it's now from pets.owner to owners.id: belongs to"]);
  });

  it("names the pieces of a system", () => {
    const api = edit(NOTHING, { do: "add_piece", table: "API", piece: "server" });
    expect(between(drawn(NOTHING), drawn(api))).toEqual(["Added API (server)"]);
    expect(between(drawn(api), drawn(edit(api, { do: "change_kind", table: "API", piece: "load-balancer" })))).toEqual(["Made API a different kind of piece: load balancer"]);
  });

  it("doesn't count a piece that only moved, or spaces", () => {
    const moved = { ...joined, nodes: joined.nodes.map((node) => ({ ...node, position: { x: 900, y: 900 } })) };
    expect(between(drawn({ title: "Pets", diagram: joined, explanation: "Who owns it" }), drawn({ title: "Pets ", diagram: moved, explanation: "Who  owns it\n" }))).toEqual([]);
  });

  it("says a change and its undo as one that's gone, and nothing when both came in between", () => {
    const undone = pets;
    expect(between(drawn(both), drawn(undone))).toEqual(["Removed the table owners"]);
    expect(between(drawn(pets), drawn(undone))).toEqual([]);
  });
});

describe("with a few diagrams", () => {
  const two = drawn({ title: "Clinic", diagram: pets }, { title: "Shop", diagram: NOTHING });

  it("says in which one", () => {
    expect(between(two, drawn({ title: "Clinic", diagram: pets }, { title: "Store", diagram: both, explanation: "Two tables" }))).toEqual(["Diagram 2: It's called Store now", "Diagram 2: Added the table pets: id, name, owner", "Diagram 2: Added the table owners: id, phone", "Diagram 2: Changed the explanation"]);
    expect(between(drawn(pets), drawn(pets, both))).toEqual(["Added Diagram 2", "Diagram 2: Added the table pets: id, name, owner", "Diagram 2: Added the table owners: id, phone"]);
  });

  it("knows which one was removed, and what the others are now", () => {
    const seen = moveSeen(seeWork(two), (at) => (at === 0 ? null : at - 1));
    expect(workChanges(seen, seeWork(drawn({ title: "Shop", diagram: NOTHING })))).toEqual(["Removed what was Diagram 1, Clinic, with pets", "What was Diagram 2, Shop is Diagram 1 now"]);
  });
});

it("says in one line that code or a written answer changed", () => {
  const code = (typescript: string): WorkOnPage => ({ body: "", language: "typescript", drafts: { typescript }, answers: [] });
  expect(between(code("let a = 1;"), code("let a = 2;"))).toEqual(["Changed what they wrote"]);
  expect(between(code("let a = 1;\nlet b = 2;"), code("let a = 1;  \r\nlet b = 2;\n\n"))).toEqual([]);
  // A space can be part of a text or of Python's blocks. In writing it's nothing.
  expect(between(code('"Mary Ann"'), code('"MaryAnn"'))).toEqual(["Changed what they wrote"]);
  expect(between(code("if a:\n    b()\n    c()"), code("if a:\n    b()\nc()"))).toEqual(["Changed what they wrote"]);
  expect(between({ ...code(""), language: null, body: "One  table" }, { ...code(""), language: null, body: "One table\n" })).toEqual([]);
});

it("stays short, whatever they drew", () => {
  const many = Array.from({ length: 30 }).reduce<Diagram>((now, _, at) => edit(now, { do: "add_table", table: `table ${at}`, columns: Array.from({ length: 20 }, (_none, column) => `a long column name ${column}`) }), NOTHING);
  const lines = between(drawn(NOTHING), drawn(many));
  expect(lines).toHaveLength(MAX_CHANGES + 1);
  expect(lines.at(-1)).toBe("And 22 more changes");
  expect(Math.max(...lines.map((line) => line.length))).toBe(MAX_CHANGE_CHARS);
  expect(isChanges(lines)).toBe(true);
});

it("reads back only what it kept", () => {
  const seen = seeWork(drawn(joined));
  expect(isSeenWork(JSON.parse(JSON.stringify(seen)))).toBe(true);
  for (const odd of [null, {}, { words: "", diagrams: [{}] }, { ...seen, diagrams: [{ ...seen.diagrams[0], pieces: [{ id: "a" }] }] }, { ...seen, diagrams: [{ ...seen.diagrams[0], arrows: [{ source: 1 }] }] }]) expect(isSeenWork(odd)).toBe(false);
  for (const odd of ["Added", [1], ["x".repeat(MAX_CHANGE_CHARS + 1)], Array(MAX_CHANGES + 2).fill("a")]) expect(isChanges(odd)).toBe(false);
});

it("says what a new diagram is for, and when an empty one becomes the other type", () => {
  const typed = (type: "tables" | "system") => ({ type, nodes: [], edges: [] });
  expect(workChanges(seeWork(drawn(typed("tables"))), seeWork(drawn(typed("tables"), typed("system"))))).toEqual(["Added Diagram 2, for a system"]);
  expect(workChanges(seeWork(drawn(typed("tables"))), seeWork(drawn(typed("system"))))).toEqual(["It's for a system now"]);
  expect(workChanges(seeWork(drawn({ nodes: [], edges: [] })), seeWork(drawn(typed("system"))))).toEqual([]);
});
