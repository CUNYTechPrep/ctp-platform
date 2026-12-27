import { describe, expect, it } from "vitest";

import { checkChanges } from "./describe-drawing";
import { usesAllowedKinds } from "./design-answers";
import { diagramSchema, type Diagram } from "./diagram";
import { diagramToText } from "./diagram-text";
import { readDrawChats } from "./kept-draw-chat";
import { applyChange, applyChanges, changeToText, type TableChange } from "./table-changes";
import type { Work } from "./work";
import { seeWork, workChanges } from "./work-changes";
import { describeWork } from "./work-text";

const EMPTY: Diagram = { type: "sequence", nodes: [], edges: [] };
const change = (some: Partial<TableChange> & Pick<TableChange, "do" | "table">): TableChange => ({ columns: [], to: "", label: "", from_column: "", to_column: "", ...some });
const joins = (table: string) => change({ do: "add_piece", table });
const arrow = (table: string, to: string, label = "", more: Partial<TableChange> = {}) => change({ do: "add_arrow", table, to, label, ...more });
const PHOTO = applyChanges(EMPTY, [joins("visitor"), joins("server"), joins("storage"), arrow("visitor", "server", "sends a photo"), arrow("server", "storage", "saves it"), arrow("server", "visitor", "a link", { reply: true })]);
const steps = (diagram: Diagram) => diagramToText(diagram).arrows;

describe("changes to a sequence", () => {
  it("keeps who takes part and the arrows in order, and it can be saved", () => {
    expect(PHOTO.type).toBe("sequence");
    expect(diagramToText(PHOTO).parts).toEqual(["visitor", "server", "storage"]);
    expect(steps(PHOTO)).toEqual(["1. visitor to server: sends a photo", "2. server to storage: saves it", "3. server to visitor, a reply: a link"]);
    expect(diagramSchema.parse(PHOTO)).toEqual(PHOTO);
  });

  it("has the same arrow twice, one to itself, and one put in between", () => {
    const again = applyChanges(PHOTO, [arrow("visitor", "server", "sends a photo"), arrow("server", "server", "shrinks it", { number: 2 })]);
    expect(steps(again)).toEqual(["1. visitor to server: sends a photo", "2. server to itself: shrinks it", "3. server to storage: saves it", "4. server to visitor, a reply: a link", "5. visitor to server: sends a photo"]);
    expect(new Set(again.edges.map(({ id }) => id)).size).toBe(5);
  });

  it("moves, changes and removes the arrow with that number", () => {
    expect(steps(applyChange(PHOTO, change({ do: "move_arrow", table: "server", to: "visitor", number: 3, new_number: 2 }))!).map((step) => step.slice(3))).toEqual(["visitor to server: sends a photo", "server to visitor, a reply: a link", "server to storage: saves it"]);
    expect(steps(applyChange(PHOTO, change({ do: "change_arrow", table: "server", to: "storage", label: "keeps it" }))!)[1]).toBe("2. server to storage: keeps it");
    expect(steps(applyChange(PHOTO, change({ do: "remove_arrow", table: "server", to: "storage", number: 2 }))!)).toHaveLength(2);
    expect(applyChange(PHOTO, change({ do: "remove_arrow", table: "server", to: "storage", number: 1 }))).toBeNull();
    expect(applyChange(PHOTO, change({ do: "move_arrow", table: "server", to: "storage", number: 2, new_number: 9 }))).toBeNull();
  });

  it("renames, and takes the arrows along with whoever goes", () => {
    expect(steps(applyChange(PHOTO, change({ do: "rename_piece", table: "storage", to: "bucket" }))!)[1]).toBe("2. server to bucket: saves it");
    expect(applyChange(PHOTO, change({ do: "rename_piece", table: "storage", to: "Server" }))).toBeNull();
    expect(steps(applyChange(PHOTO, change({ do: "remove_piece", table: "visitor" }))!)).toEqual(["1. server to storage: saves it"]);
    expect(applyChange(PHOTO, joins("Server"))).toBeNull();
  });

  it("reads as a line for each", () => {
    expect([arrow("server", "server", "shrinks it", { number: 2 }), arrow("server", "visitor", "a link", { reply: true }), change({ do: "move_arrow", table: "server", to: "visitor", number: 3, new_number: 1 }), change({ do: "change_arrow", table: "server", to: "storage", number: 2, label: "keeps it", reply: true }), change({ do: "remove_arrow", table: "server", to: "storage", number: 2 })].map(changeToText)).toEqual([
      "Add an arrow from server to itself, as number 2: “shrinks it”",
      "Add a reply from server to visitor: “a link”",
      "Move arrow 3, from server to visitor. It's number 1 then",
      "Change arrow 2, from server to storage: it says “keeps it”, and it's a reply",
      "Remove arrow 2, from server to storage",
    ]);
  });
});

describe("what the chat draws in a sequence", () => {
  const drawn = (text: string, changes: object[], diagram = EMPTY) => checkChanges({ changes, cant_draw: false }, diagram, text, [], "sequence")!;

  it("is what they said, with the one who does something alone", () => {
    const { changes, leftOut } = drawn("The visitor sends a photo to the server. The server shrinks the photo. The server replies to the visitor with a link.", [
      { do: "add_piece", table: "visitor" },
      { do: "add_piece", table: "server" },
      { do: "add_arrow", table: "visitor", to: "server", label: "sends a photo" },
      { do: "add_arrow", table: "server", to: "server", label: "shrinks the photo" },
      { do: "add_arrow", table: "server", to: "visitor", label: "a link", reply: true },
    ]);
    expect(leftOut).toBe(false);
    expect(steps(applyChanges(EMPTY, changes))).toEqual(["1. visitor to server: sends a photo", "2. server to itself: shrinks the photo", "3. server to visitor, a reply: a link"]);
  });

  it("leaves out anybody, any step and any reply they didn't say", () => {
    const { changes, leftOut } = drawn("The visitor sends a photo to the server", [
      { do: "add_piece", table: "visitor" },
      { do: "add_piece", table: "server" },
      { do: "add_piece", table: "database" },
      { do: "add_arrow", table: "visitor", to: "server", label: "sends a photo", reply: true, number: 1 },
      { do: "add_arrow", table: "server", to: "database", label: "saves it" },
      { do: "add_arrow", table: "server", to: "server", label: "checks the size" },
    ]);
    expect(leftOut).toBe(true);
    expect(applyChanges(EMPTY, changes).nodes).toHaveLength(2);
    expect(steps(applyChanges(EMPTY, changes))).toEqual(["1. visitor to server: sends a photo"]);
  });

  it("goes by the numbers in the drawing it read, also after an earlier change moved them", () => {
    const { changes } = drawn("remove arrow 1 and arrow 2", [{ do: "remove_arrow", table: "visitor", to: "server", number: 1 }, { do: "remove_arrow", table: "server", to: "storage", number: 2 }], PHOTO);
    expect(steps(applyChanges(PHOTO, changes))).toEqual(["1. server to visitor, a reply: a link"]);
    expect(drawn("remove arrow 2", [{ do: "remove_arrow", table: "visitor", to: "server", number: 2 }], PHOTO)).toMatchObject({ changes: [], leftOut: true });
  });

  it("puts a step where they said", () => {
    const { changes } = drawn("before arrow 2, the server checks the size", [{ do: "add_arrow", table: "server", to: "server", label: "checks the size", number: 2 }], PHOTO);
    expect(steps(applyChanges(PHOTO, changes))[1]).toBe("2. server to itself: checks the size");
  });

  it("stays in the browser with its numbers", () => {
    const { changes } = drawn("remove arrow 2", [{ do: "remove_arrow", table: "server", to: "storage", number: 2 }], PHOTO);
    const message = { text: "remove arrow 2", answer: { changes, leftOut: false }, state: "open" as const, type: "sequence" as const };
    expect(readDrawChats(JSON.stringify([[message]]))).toEqual([[message]]);
    expect(readDrawChats(JSON.stringify([[{ ...message, type: "loop" }]]))).toEqual([[]]);
  });
});

describe("a sequence in someone's work", () => {
  const work = (diagram: Diagram): Work => ({ body: "", language: null, drafts: {}, answers: [{ title: "", diagram, explanation: "" }] }) as unknown as Work;

  it("reads as who takes part and numbered steps", () => {
    expect(describeWork(work(PHOTO))).toBe("Diagram 1 (sequence)\nTaking part, from left to right: visitor, server, storage\nWhat happens, in order:\n- 1. visitor to server: sends a photo\n- 2. server to storage: saves it\n- 3. server to visitor, a reply: a link\nExplanation: none yet");
  });

  const between = (now: Diagram) => workChanges(seeWork(work(PHOTO)), seeWork(work(now)));
  it("says when the order changed, and not when nothing did", () => {
    expect(between(PHOTO)).toEqual([]);
    expect(between({ ...PHOTO, edges: [PHOTO.edges[1]!, PHOTO.edges[0]!, PHOTO.edges[2]!] })).toEqual(["Put the arrows in another order: 1. server to storage: saves it; 2. visitor to server: sends a photo; 3. server to visitor, a reply: a link"]);
    expect(between({ ...PHOTO, nodes: [...PHOTO.nodes].reverse() })).toEqual(["From left to right it's storage, server, visitor now"]);
  });
  it("says which one is new, also when it's there twice", () => {
    expect(between(applyChanges(PHOTO, [arrow("visitor", "server", "sends a photo")]))).toEqual(["Added as number 4: visitor to server: sends a photo"]);
    expect(between(applyChange(PHOTO, change({ do: "remove_piece", table: "storage" }))!)).toEqual(["Removed storage"]);
    expect(between(applyChange(PHOTO, change({ do: "remove_arrow", table: "server", to: "storage" }))!)).toEqual(["Removed the arrow server to storage: saves it"]);
  });

  it("fits every exercise with a drawing, and only a sequence has replies", () => {
    const answer = (diagram: Diagram) => [{ title: "", explanation: "", diagram }];
    expect(usesAllowedKinds(answer(PHOTO), "TABLES")).toBe(true);
    expect(usesAllowedKinds(answer({ ...PHOTO, type: undefined }), "SEQUENCE")).toBe(true);
    expect(usesAllowedKinds(answer(PHOTO), "NONE")).toBe(false);
    expect(usesAllowedKinds(answer({ ...PHOTO, type: "system" }), "SEQUENCE")).toBe(false);
    expect(usesAllowedKinds(answer({ ...PHOTO, edges: [{ ...PHOTO.edges[0]!, bothWays: true }] }), "SEQUENCE")).toBe(false);
  });
});
