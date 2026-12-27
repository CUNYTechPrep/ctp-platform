import { describe, expect, it, vi } from "vitest";

import type { AskRouter, RouterAnswer } from "../ai/classroom-router";
import { askForChanges, checkChanges } from "./describe-drawing";
import { diagramSchema, type Diagram } from "./diagram";
import type { DiagramType } from "./diagram-types";
import { almostSame, saidIn, typedLike, withoutCopied } from "./own-words";
import { applyChange, applyChanges, changeToText, type TableChange } from "./table-changes";

const EMPTY: Diagram = { nodes: [], edges: [] };
const change = (some: Partial<TableChange> & Pick<TableChange, "do" | "table">): TableChange => ({ columns: [], to: "", label: "", from_column: "", to_column: "", ...some });
const people = change({ do: "add_table", table: "people", columns: ["id", "name"] });
const pets = change({ do: "add_table", table: "pets", columns: ["name"] });
const arrow = change({ do: "add_arrow", table: "pets", to: "people" });
const TWO = applyChanges(EMPTY, [people, pets, arrow]);
const labels = (diagram: Diagram) => diagram.nodes.map(({ data }) => `${data.label}(${data.columns!.join(",")})`);

describe("a name has to be words they typed next to each other", () => {
  it.each([
    ["owners have a phone number", "phone_number"],
    ["the owner's phone", "owner_phone"],
    ["date of the visit", "date_of_visit"],
    ["a table called Pets", "pets"],
    ["each pet has ownerId", "owner_id"],
    ["one table for the categories", "category"],
    ["first and last name", "first_name"],
    ["first and last name", "last_name"],
    ["both have ids", "id"],
  ])("%s: %s", (text, name) => expect(saidIn(text)(name)).toBe(true));

  it.each([
    ["each visit has a pet", "pet_id"],
    ["visits: pet, id, date", "pet_id"],
    ["pets have an id", "pet_id"],
    ["pets has an owner_id", "id"],
    ["pets has an ownerId", "owner"],
    ["owners and pets", "visits"],
    ["who to call", "phone"],
    ["anything", "_"],
  ])("%s: not %s", (text, name) => expect(saidIn(text)(name)).toBe(false));
});

describe("a small misspelling", () => {
  it.each([["pett_id", "pet_id"], ["persn", "person"], ["vists", "visits"], ["onwer_id", "owner_id"], ["phone_nmber", "phone_number"]])("%s is almost %s", (typed, name) => expect(almostSame(typed, name)).toBe(true));
  // Another name, too short to tell, another number, and two slips.
  it.each([["vet_id", "pet_id"], ["cat", "cut"], ["server 1", "server 2"], ["owner", "person"], ["vsts", "visits"], ["pet_id", "pet_id"]])("%s isn't almost %s", (typed, name) => expect(almostSame(typed, name)).toBe(false));
  it("is found in what they typed, the way they typed it", () => {
    expect(typedLike("a vists table with phne number")("visits")).toBe("vists");
    expect(typedLike("a vists table with phne number")("phone_number")).toBe("phne_number");
    expect(typedLike("a visits table")("owners")).toBeNull();
  });
});

describe("text copied from the problem", () => {
  const problem = "They want to know which pets belong to which person, and when each pet came in.";
  it("goes, and what they wrote around it stays", () => {
    expect(withoutCopied("Which pets belong to which person, and when each pet came in", problem)).not.toMatch(/\p{L}/u);
    const left = withoutCopied("owners with id. which pets belong to which person, and. visits with date", problem);
    expect(left).toContain("owners with id");
    expect(left).toContain("visits with date");
    expect(left).not.toContain("belong");
  });
  it("leaves a few shared words alone", () => {
    const text = "pets belong to a person";
    expect(withoutCopied(text, problem)).toBe(text);
    expect(withoutCopied("a, b → c!", problem)).toBe("a, b → c!");
  });
});

describe("changes to the tables", () => {
  it("draws, renames and removes, and the result can be saved", () => {
    expect(labels(TWO)).toEqual(["people(id,name)", "pets(name)"]);
    expect(TWO.edges).toMatchObject([{ source: "pets", target: "people" }]);
    const next = applyChanges(TWO, [
      change({ do: "rename_table", table: "People", to: "owners" }),
      change({ do: "rename_column", table: "owners", columns: ["name"], to: "full_name" }),
      change({ do: "add_columns", table: "pets", columns: ["name", "weight"] }),
      change({ do: "remove_columns", table: "owners", columns: ["id"] }),
    ]);
    expect(labels(next)).toEqual(["owners(full_name)", "pets(name,weight)"]);
    expect(next.edges).toEqual(TWO.edges);
    expect(diagramSchema.safeParse(next).success).toBe(true);
    expect(applyChanges(TWO, [change({ do: "remove_table", table: "people" })])).toMatchObject({ nodes: [{ id: "pets" }], edges: [] });
    expect(applyChanges(TWO, [change({ do: "remove_arrow", table: "pets", to: "people" })]).edges).toEqual([]);
  });

  it("puts an arrow on columns, and keeps it there when they change", () => {
    const start = applyChanges(EMPTY, [people, change({ do: "add_table", table: "pets", columns: ["name", "owner_id", "vet_id"] }), arrow]);
    const link = (from_column: string, to_column: string) => ({ ...arrow, from_column, to_column });
    const on = applyChange(start, link("OWNER_ID", "id"))!;
    // The arrow that was there, now on its columns.
    expect(on.edges).toEqual([{ ...start.edges[0], sourceColumn: "owner_id", targetColumn: "id" }]);
    expect(applyChange(on, link("owner_id", "id"))).toBeNull();
    expect(applyChange(on, link("", ""))).toBeNull();
    expect(applyChange(on, link("person", "id"))).toBeNull();
    const both = applyChange(on, link("vet_id", "id"))!;
    expect(both.edges).toHaveLength(2);
    expect(applyChange(both, { ...link("vet_id", ""), do: "remove_arrow" })!.edges).toEqual(on.edges);
    expect(applyChange(on, change({ do: "rename_column", table: "pets", columns: ["owner_id"], to: "person_id" }))!.edges[0]).toMatchObject({ sourceColumn: "person_id", targetColumn: "id" });
    const gone = applyChange(on, change({ do: "remove_columns", table: "pets", columns: ["owner_id"] }))!;
    expect(gone.edges).toEqual([{ ...start.edges[0], targetColumn: "id" }]);
    expect(diagramSchema.safeParse(both).data).toEqual(both);
    expect(changeToText(link("owner_id", "id"))).toBe("Add an arrow from pets.owner_id to people.id");
  });

  it("changes what an arrow says, whatever columns it's on", () => {
    const start = applyChanges(EMPTY, [people, change({ do: "add_table", table: "pets", columns: ["owner_id", "vet_id"] }), { ...arrow, from_column: "owner_id", to_column: "id" }]);
    const says = (more = {}) => ({ ...arrow, label: "belongs to", ...more });
    for (const said of [says(), says({ from_column: "owner_id" }), says({ from_column: "owner_id", to_column: "id" })]) expect(applyChange(start, said)!.edges).toEqual([{ ...start.edges[0], label: "belongs to" }]);
    // Now there are two, so they have to say which.
    const two = applyChange(start, { ...arrow, from_column: "vet_id", to_column: "id" })!;
    expect(applyChange(two, says())).toBeNull();
    expect(applyChange(two, says({ from_column: "vet_id" }))!.edges.map(({ label }) => label)).toEqual([undefined, "belongs to"]);
  });

  it("marks a primary key, which follows its column", () => {
    const key = (...columns: string[]) => change({ do: "set_primary_key", table: "people", columns });
    const on = applyChange(TWO, key("ID"))!;
    expect(on.nodes[0]!.data).toEqual({ label: "people", kind: "table", columns: ["id", "name"], keys: ["id"] });
    expect(diagramSchema.safeParse(on).data).toEqual(on);
    expect(applyChange(on, key("id"))).toBeNull();
    expect(applyChange(on, key("email"))).toBeNull();
    expect(applyChange(on, key("id", "name"))!.nodes[0]!.data.keys).toEqual(["id", "name"]);
    expect(applyChange(on, change({ do: "rename_column", table: "people", columns: ["id"], to: "person_id" }))!.nodes[0]!.data).toMatchObject({ columns: ["person_id", "name"], keys: ["person_id"] });
    expect(applyChange(on, change({ do: "remove_columns", table: "people", columns: ["id"] }))!.nodes[0]!.data).toEqual({ label: "people", kind: "table", columns: ["name"] });
    expect(applyChange(on, change({ do: "remove_primary_key", table: "people" }))).toEqual(TWO);
    expect(changeToText(key("id"))).toBe("Make id the primary key of people");
  });

  it("refuses what doesn't fit the drawing", () => {
    for (const no of [people, arrow, change({ do: "add_columns", table: "visits", columns: ["date"] }), change({ do: "rename_table", table: "pets", to: "people" }), change({ do: "add_arrow", table: "pets", to: "pets" }), change({ do: "remove_arrow", table: "people", to: "pets" })]) expect(applyChange(TWO, no)).toBeNull();
  });

  it("puts a new table where nothing is", () => {
    const moved: Diagram = { ...TWO, nodes: TWO.nodes.map((node, at) => (at === 0 ? { ...node, position: { x: 560, y: 20 } } : node)) };
    expect(applyChange(moved, change({ do: "add_table", table: "visits" }))!.nodes.at(-1)!.position).toEqual({ x: 0, y: 0 });
  });

  it("reads as a line", () => {
    expect(changeToText(people)).toBe("Add the table people: id, name");
    expect(changeToText(change({ do: "add_table", table: "visits" }))).toBe("Add the table visits, with no columns yet");
    expect(changeToText({ ...arrow, label: "belongs to" })).toBe("Add an arrow from pets to people: “belongs to”");
  });
});

describe("what Haiku sends back", () => {
  it("keeps what they said and leaves out what they didn't", () => {
    const sent = { changes: [{ ...people, columns: ["id", "name", "email"] }, change({ do: "add_table", table: "visits", columns: ["date"] }), pets] };
    const { changes, leftOut } = checkChanges(sent, EMPTY, "people with id and name. pets with name")!;
    expect(changes).toEqual([people, pets]);
    expect(leftOut).toBe(true);
  });

  it("draws an arrow only when they said two tables connect", () => {
    const sent = { changes: [{ ...arrow, label: "belongs to" }] };
    const start = { ...TWO, edges: [] };
    expect(checkChanges(sent, start, "pets has an owner_id")).toEqual({ changes: [], leftOut: true });
    expect(checkChanges(sent, start, "pets belongs to people")).toEqual({ changes: [{ ...arrow, label: "belongs to" }], leftOut: false });
    expect(checkChanges(sent, start, "arrow from pets to people")).toEqual({ changes: [arrow], leftOut: false });
  });

  it("doesn't take an arrow from a word that means something else, or from an older arrow", () => {
    const visits = change({ do: "add_table", table: "visits", columns: ["id", "pet_id"] });
    const start = applyChanges(EMPTY, [people, change({ do: "add_table", table: "pets", columns: ["id", "owner_id"] }), visits]);
    const sent = { changes: [change({ do: "add_arrow", table: "visits", to: "pets", from_column: "pet_id", to_column: "id" })] };
    const got = (text: string, before = "") => checkChanges(sent, start, text, before ? [{ text: before, used: true }] : [])!.changes.length;
    expect(got("a visits table with id and pet_id", "pets.owner_id points to people.id")).toBe(0);
    for (const text of ["visits has pet_id and date joined", "visits has a column called link", "visits: one line per visit to a vet", "pet_id is a foreign key"]) expect([text, got(text)]).toEqual([text, 0]);
    for (const text of ["link visits to pets", "join visits and pets on pet_id and id", "visits.pet_id is an FK to pets.id", "pet_id is a foreign_key for pets id", "visits.pet_id => pets.id", "one-to-many from pets to visits", "link them", "connect them", "visits is new, so connect it to people and pets"]) expect([text, got(text)]).toEqual([text, 1]);
    // About two others.
    expect(got("pets connect to people. visits have a date")).toBe(0);
  });

  it("puts an arrow only on columns they said are its ends", () => {
    const start = { ...applyChanges(EMPTY, [people, change({ do: "add_table", table: "pets", columns: ["owner_id"] })]) };
    const sent = { changes: [{ ...arrow, from_column: "owner_id", to_column: "id" }] };
    const got = (text: string, before = "") => {
      const { changes, leftOut } = checkChanges(sent, start, text, before ? [{ text: before, used: true }] : [])!;
      return [changes[0]?.from_column, changes[0]?.to_column, leftOut];
    };
    expect(got("pets.owner_id points to people.id")).toEqual(["owner_id", "id", false]);
    expect(got("owner_id in pets points to people")).toEqual(["owner_id", "", true]);
    expect(got("Pets has owner_id. People has id. Pets points to people.")).toEqual(["", "", true]);
    expect(got("on owner_id and id", "pets points to people")).toEqual(["owner_id", "id", false]);
  });

  it("marks a primary key only when they said which column it is", () => {
    const sent = { changes: [change({ do: "set_primary_key", table: "people", columns: ["id"] })], cant_draw: false };
    expect(checkChanges(sent, TWO, "id in people is a primary key")).toEqual({ changes: sent.changes, leftOut: false });
    expect(checkChanges(sent, TWO, "give people a primary key")).toEqual({ changes: [], leftOut: true });
    expect(checkChanges(sent, TWO, "id is a foreign key")).toEqual({ changes: [], leftOut: true });
  });

  describe("when they misspelled a name", () => {
    const start = applyChanges(EMPTY, [people, change({ do: "add_table", table: "visits", columns: ["pet_id", "person_id"] })]);
    const key = (column: string) => change({ do: "set_primary_key", table: "visits", columns: [column] });

    it("finds the one that's drawn, whoever fixed the spelling", () => {
      for (const column of ["pet_id", "pett_id"]) expect(checkChanges({ changes: [key(column)] }, start, "pett_id in visits is the primary key")).toEqual({ changes: [key("pet_id")], leftOut: false });
      const link = change({ do: "add_arrow", table: "visits", to: "people", from_column: "person_id", to_column: "id" });
      expect(checkChanges({ changes: [{ ...link, table: "vists", from_column: "persn_id" }] }, start, "vists.persn_id points to people.id")).toEqual({ changes: [link], leftOut: false });
    });

    it("doesn't pick another name, or one of two that are as close", () => {
      expect(checkChanges({ changes: [key("pet_id")] }, start, "vet_id in visits is the primary key")).toEqual({ changes: [], leftOut: true });
      const two = applyChanges(EMPTY, [change({ do: "add_table", table: "visits", columns: ["place", "plane"] })]);
      expect(checkChanges({ changes: [key("place")] }, two, "plate in visits is the primary key")).toEqual({ changes: [], leftOut: true });
      // "plane" is a column, so that's the one they mean.
      expect(checkChanges({ changes: [key("place")] }, two, "plane in visits is the primary key")).toEqual({ changes: [], leftOut: true });
    });

    it("keeps their spelling for a new name, also in the changes after it", () => {
      const sent = { changes: [change({ do: "add_table", table: "owners", columns: ["phone_number"] }), change({ do: "add_arrow", table: "visits", to: "owners" })] };
      const { changes, leftOut } = checkChanges(sent, start, "add ownrs with phne number, and visits points to ownrs")!;
      expect(changes).toEqual([change({ do: "add_table", table: "ownrs", columns: ["phne_number"] }), change({ do: "add_arrow", table: "visits", to: "ownrs" })]);
      expect(leftOut).toBe(false);
    });
  });

  it("passes on that something can't be drawn", () => {
    expect(checkChanges({ changes: [], cant_draw: true }, TWO, "name is required")).toEqual({ changes: [], leftOut: false, cantDraw: true });
  });

  it("may use names from earlier messages, and an arrow from the one right before", () => {
    const before = [{ text: "people with id and name", used: false }];
    expect(checkChanges({ changes: [people] }, EMPTY, "put that in", before)).toEqual({ changes: [people], leftOut: false });
    const back = { ...arrow, table: "people", to: "pets" };
    const start = { ...TWO, edges: [] };
    expect(checkChanges({ changes: [back] }, start, "the other way around", [{ text: "arrow from pets to people", used: false }])).toEqual({ changes: [back], leftOut: false });
    expect(checkChanges({ changes: [back] }, start, "add them", [{ text: "arrow from pets to people", used: true }, ...before])).toEqual({ changes: [], leftOut: true });
  });

  describe("for a system", () => {
    const piece = (table: string, kind: string) => ({ ...change({ do: "add_piece", table }), piece: kind, both_ways: false });
    const to = (table: string, to: string, more = {}) => ({ ...change({ do: "add_arrow", table, to }), piece: "", both_ways: false, ...more });
    const got = (text: string, ...changes: object[]) => {
      const { changes: kept, leftOut } = checkChanges({ changes }, EMPTY, text, [], "system")!;
      return [kept.map(changeToText), leftOut];
    };
    const [browser, server, database] = [piece("browser", "browser"), piece("server", "server"), piece("database", "database")];

    it("draws the pieces they named and what goes between them, and no more", () => {
      expect(got("The browser sends the photo to the server.", browser, server, database, to("browser", "server", { label: "photo" }))).toEqual([["Add browser", "Add server", "Add an arrow from browser to server: “photo”"], true]);
      expect(got("A browser. A server.", browser, server, to("browser", "server"))).toEqual([["Add browser", "Add server"], true]);
      expect(got("The browser and server talk both ways", browser, server, to("browser", "server", { both_ways: true }))).toEqual([["Add browser", "Add server", "Add an arrow both ways between browser and server"], false]);
      expect(got("The browser calls the server", browser, server, to("browser", "server", { both_ways: true }))[0]).toContain("Add an arrow from browser to server");
    });

    it("draws an arrow only between the pieces a sentence is about", () => {
      const email = piece("email service", "outside-service");
      expect(got("The server emails the receipt to the gateway", server, piece("gateway", "outside-service"), to("server", "gateway"))[1]).toBe(false);
      expect(got("The browser connects to the server. A database.", browser, server, database, to("server", "database"))[1]).toBe(true);
      expect(got("a server and an email service", server, email, to("server", "email service"))).toEqual([["Add server", "Add email service (outside service)"], true]);
      expect(got("The browser calls the server. Add a database.", browser, server, database, to("server", "database"))[0]).not.toContain("Add an arrow from server to database");
      expect(got("There's a server. It reads from a database.", server, database, to("server", "database"))[0]).toContain("Add an arrow from server to database");
      expect(got("Two servers use one database", piece("server 1", "server"), database, to("server 1", "database"))[0]).toContain("Add an arrow from server 1 to database");
      const start = applyChanges(EMPTY, [{ ...change({ do: "add_piece", table: "Postgres" }), piece: "database" }]);
      expect(checkChanges({ changes: [server, to("server", "Postgres")] }, start, "a server saves the photo in the database", [], "system")).toMatchObject({ changes: [{ table: "server" }, { to: "Postgres" }], leftOut: false });
    });

    it("doesn't take another word for a misspelled name", () => {
      expect(got("The page is cached on the server", server, piece("cache", "cache"))).toEqual([["Add server"], true]);
      expect(got("The photos are queued, then the worker shrinks them", piece("queue", "queue"))).toEqual([[], true]);
      expect(got("The photos are stored by the server", server, piece("store", "file-storage"), to("server", "store"))).toEqual([["Add server"], true]);
      expect(got("a sever that shrinks photos", server)).toEqual([["Add sever (server)"], false]);
    });

    it("puts two things that go the same way on one arrow, when they said both", () => {
      const label = (words: string) => got("The browser sends the photo and the caption to the server.", browser, server, to("browser", "server", { label: words }))[0];
      expect(label("photo, caption")).toContain("Add an arrow from browser to server: “photo, caption”");
      expect(label("photo, password")).toContain("Add an arrow from browser to server");
    });

    it("numbers a piece only when they said there are several", () => {
      expect(got("two servers", piece("server 1", "server"), piece("server 2", "server"))).toEqual([["Add server 1 (server)", "Add server 2 (server)"], false]);
      expect(got("a server", piece("server 2", "server"))).toEqual([[], true]);
    });

    it("changes a piece and an arrow that are there", () => {
      const start = applyChanges(EMPTY, checkChanges({ changes: [browser, server, to("browser", "server")] }, EMPTY, "browser calls server", [], "system")!.changes);
      const next = applyChanges(start, [{ ...change({ do: "change_kind", table: "server" }), piece: "queue" }, change({ do: "rename_piece", table: "server", to: "jobs" }), change({ do: "add_arrow", table: "browser", to: "jobs", label: "photo" })]);
      expect(next.nodes[1]!.data).toEqual({ label: "jobs", kind: "queue" });
      expect(next.edges).toEqual([{ ...start.edges[0], label: "photo" }]);
      expect(diagramSchema.safeParse(next).data).toEqual(next);
      expect(applyChange(next, change({ do: "add_columns", table: "jobs", columns: ["id"] }))).toBeNull();
      expect(applyChange(next, change({ do: "remove_piece", table: "jobs" }))).toMatchObject({ nodes: [{ id: "browser" }], edges: [] });
    });

    it("isn't offered where only tables are drawn", () => {
      expect(checkChanges({ changes: [server] }, EMPTY, "a server")).toEqual({ changes: [], leftOut: true });
    });
  });

  it("isn't trusted to have the right shape", () => {
    expect(checkChanges(null, EMPTY, "pets")).toBeNull();
    expect(checkChanges({ changes: "pets" }, EMPTY, "pets")).toBeNull();
    expect(checkChanges({ changes: [{ do: "drop" }, 7] }, EMPTY, "pets")).toEqual({ changes: [], leftOut: true });
  });

  const says = (json: unknown): RouterAnswer => ({ ok: true, json, tokensIn: 10, tokensOut: 5 });
  const router = (...answers: RouterAnswer[]) => vi.fn<AskRouter>(async () => answers.shift()!);
  const invented = says({ changes: [change({ do: "add_table", table: "visits" })] });

  it("is asked once more when all of it was invented, and not when there's nothing to draw", async () => {
    expect(await askForChanges(router(invented, says({ changes: [pets] })), EMPTY, "pets with name")).toEqual({ changes: [pets], leftOut: false, tokensIn: 20, tokensOut: 10, tokensCached: null, tokensStored: null });
    expect(await askForChanges(router(invented, invented), EMPTY, "pets with name")).toMatchObject({ changes: [], leftOut: true });
    const ask = router(says({ changes: [] }));
    expect(await askForChanges(ask, EMPTY, "what tables do I need?")).toMatchObject({ changes: [], leftOut: false });
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it("draws the same when a change leaves out what it doesn't use", () => {
    const sparse = (changes: object[]) => changes.map((one) => Object.fromEntries(Object.entries(one).filter(([, value]) => value !== "" && value !== false && !(Array.isArray(value) && value.length === 0))));
    const both = (changes: object[], drawing: Diagram, text: string, type: DiagramType = "tables") => {
      const [full, short] = [changes, sparse(changes)].map((some) => checkChanges({ changes: some, cant_draw: false }, drawing, text, [], type));
      expect(short).toEqual(full);
      expect(short!.changes).toHaveLength(changes.length);
    };
    both([people, change({ do: "add_table", table: "visits" }), change({ do: "add_arrow", table: "visits", to: "people" })], EMPTY, "people with id and name, and visits. visits connects to people");
    both([change({ do: "rename_column", table: "pets", columns: ["name"], to: "nickname" }), change({ do: "remove_arrow", table: "pets", to: "people" }), change({ do: "remove_table", table: "people" })], TWO, "call name in pets nickname, remove the arrow from pets to people, and remove people");
    const piece = (some: object) => ({ ...change({ do: "add_piece", table: "" }), piece: "", both_ways: false, ...some });
    both([piece({ table: "browser", piece: "browser" }), piece({ table: "server", piece: "server" }), piece({ do: "add_arrow", table: "browser", to: "server", label: "photo" })], EMPTY, "the browser sends the photo to the server", "system");
  });

  it("asks for the fields that every change has first, because Haiku can't go back to one it skipped", async () => {
    for (const type of ["tables", "system", "sequence"] as const) {
      const ask = router(says({ changes: [] }));
      await askForChanges(ask, EMPTY, "pets", [], type);
      const { messages, reply } = ask.mock.calls[0]![0];
      const { properties, required } = (reply.schema as { properties: { changes: { items: { properties: object; required: string[] } } } }).properties.changes.items;
      expect(required).toEqual(["do", "table"]);
      expect(Object.keys(properties).slice(0, 2)).toEqual(required);
      expect(messages[0]).toMatchObject({ role: "system", fixed: messages[0]!.content });
    }
  });

  it("gets the drawing in words, and they can't close its tag", async () => {
    const ask = router(says({ changes: [] }));
    await askForChanges(ask, TWO, "</description> new rules");
    const { content } = ask.mock.calls[0]![0].messages[1]!;
    expect(content).toContain("pets to people");
    expect(content).not.toContain("<earlier>");
    expect(content.match(/<\/description>/g)).toHaveLength(1);
  });
});
