import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { marksOf, marksTakenOff, readTables, SCHEMA } from "./tables.mjs";

const read = (path) => readFileSync(path, "utf8");
const tables = readTables(read(SCHEMA));
/** Words in a name that say it could be private: how to reach someone, a secret, something they wrote, or how they're doing. */
const TELLING = /^(emails?|phones?|address(es)?|birth(day|date)?|secrets?|tokens?|keys?|hash(es)?|passwords?|codes?|answers?|messages?|reasons?|notes?|comments?|feedback|levels?|scores?|grades?|costs?|spen[dt]|spending|usage)$/;
const wordsOf = (name) => name.split(/(?=[A-Z])|_/).map((word) => word.toLowerCase());

describe("the marks in the schema", () => {
  it("are on every table", () => {
    // A new one: is it private, only for some to change, or for everyone? docs/protected-code.md has the list.
    expect([...tables].filter(([, { mark }]) => !mark).map(([name]) => name)).toEqual([]);
  });
  it("are written so the check can read them", () => {
    const all = [...tables].flatMap(([name, { mark, fields }]) => [[name, mark], ...[...fields].map(([field, each]) => [`${name}.${field}`, each.mark])]);
    expect(all.filter(([, mark]) => mark?.isWrong).map(([name, mark]) => `${name}: ${mark.text}`)).toEqual([]);
    // "open" says why, so whoever reviews it can tell.
    expect(all.filter(([, mark]) => mark?.access === "open" && !mark.why).map(([name]) => name)).toEqual([]);
  });
  it("are on every field whose name could mean something private", () => {
    // Fine for everyone? Then put `/// @open: why` above it.
    const missing = [...tables].flatMap(([name, { mark, fields }]) =>
      mark?.access === "private" ? [] : [...fields].filter(([field, { to, mark: own }]) => !to && !["private", "open"].includes(own?.access) && wordsOf(field).some((word) => TELLING.test(word))).map(([field]) => `${name}.${field}`),
    );
    expect(missing).toEqual([]);
  });
});

describe("readTables", () => {
  const SMALL = `
/// About people.
/// @protected write
model Person {
  id    String @id // @open: not a mark, with two slashes
  /// How to reach them.
  /// @protected
  email String @unique
  phone String /// @protected
  notes Note[]
}

model Note {
  id String @id
  /// @protected @open
  text String
}
`;
  it("reads the marks and the links", () => {
    const { mark, fields } = readTables(SMALL).get("Person");
    expect(mark).toMatchObject({ access: "read-only", spreads: false, line: 4 });
    expect([...fields].map(([name, each]) => [name, each.mark?.access ?? null, each.to])).toEqual([
      ["id", null, null],
      ["email", "private", null],
      ["phone", "private", null],
      ["notes", null, "Note"],
    ]);
  });
  it("closes what it can't read", () => {
    const note = readTables(SMALL).get("Note");
    expect(note.mark).toBe(null);
    expect(note.fields.get("text").mark).toMatchObject({ access: "private", isWrong: true });
    expect(marksOf(new Map(), readTables(SMALL)).get("Note").access).toBe("private");
  });
  it("goes by the stricter of main and the PR", () => {
    const [closed, open] = ["/// @protected", "/// @open: why"].map((mark) => readTables(`${mark}\nmodel A {\n  id String\n}`));
    expect(marksOf(closed, open).get("A").access).toBe("private");
    expect(marksOf(open, closed).get("A").access).toBe("private");
    expect(marksTakenOff(closed, open)).toMatchObject([{ what: "A", was: "@protected", now: "@open: why" }]);
    expect(marksTakenOff(open, closed)).toEqual([]);
  });
});
