import { describe, expect, it } from "vitest";

import { assertLocalDatabase, closeSessions, fillClasses, fillSections, fillUsers, fillWork, openSessions } from "./database.mjs";

describe("assertLocalDatabase", () => {
  it("accepts loopback URLs, including ones that name the host in the query string", () => {
    expect(() => assertLocalDatabase("postgresql://ctp:ctp@localhost:5432/ctp_dev")).not.toThrow();
    expect(() => assertLocalDatabase("postgres://ctp:ctp@127.0.0.1/ctp_dev")).not.toThrow();
    expect(() => assertLocalDatabase("postgresql://ctp:ctp@[::1]:5432/ctp_dev")).not.toThrow();
    expect(() => assertLocalDatabase("postgresql://ctp:ctp@127.0.0.1:5432/ctp_dev?host=localhost")).not.toThrow();
    expect(() => assertLocalDatabase("postgresql://ctp@127.0.0.1/ctp_dev?host=/var/run/postgresql")).not.toThrow();
  });

  it("refuses a remote ?host= that overrides a local hostname (the gate must not touch a remote database)", () => {
    expect(() => assertLocalDatabase("postgresql://u:p@localhost/db?host=db.example.com")).toThrow(/"db\.example\.com"/);
    expect(() => assertLocalDatabase("postgresql://u:p@localhost/db?host=localhost,db.example.com")).toThrow(/only runs against a local database/);
    expect(() => assertLocalDatabase("postgresql://u:p@localhost/db?host=")).toThrow(/local database/);
  });

  it("refuses a remote ?hostaddr=", () => {
    expect(() => assertLocalDatabase("postgresql://u:p@localhost/db?hostaddr=203.0.113.5")).toThrow(/203\.0\.113\.5/);
  });

  it("refuses a remote value when ?host= or ?hostaddr= is repeated, whichever position it is in", () => {
    // pg keeps the last value of a repeated parameter, so a remote value must be caught in either position.
    expect(() => assertLocalDatabase("postgresql://u:p@localhost/db?host=localhost&host=db.example.com")).toThrow(/"db\.example\.com"/);
    expect(() => assertLocalDatabase("postgresql://u:p@localhost/db?host=db.example.com&host=localhost")).toThrow(/"db\.example\.com"/);
    expect(() => assertLocalDatabase("postgresql://u:p@localhost/db?hostaddr=127.0.0.1&hostaddr=203.0.113.5")).toThrow(/203\.0\.113\.5/);
    expect(() => assertLocalDatabase("postgresql://u:p@localhost/db?hostaddr=203.0.113.5&hostaddr=127.0.0.1")).toThrow(/203\.0\.113\.5/);
    expect(() => assertLocalDatabase("postgresql://u:p@localhost/db?host=localhost&host=localhost")).not.toThrow();
  });

  it("refuses a remote hostname, and an empty one (pg would fall back to PGHOST)", () => {
    expect(() => assertLocalDatabase("postgresql://u:p@db.example.com:5432/db")).toThrow(/db\.example\.com/);
    expect(() => assertLocalDatabase("postgresql:///db")).toThrow(/local database/);
  });

  it("refuses URLs that are not postgres URLs or are not valid", () => {
    expect(() => assertLocalDatabase("socket:/var/run/postgresql?db=db")).toThrow(/postgresql:\/\//);
    expect(() => assertLocalDatabase("not a url")).toThrow(/not a valid URL/);
  });
});

describe("openSessions", () => {
  const viewers = [
    { id: "fellow", email: "fellow@example.com" },
    { id: "staff", email: "staff@example.com" },
    { id: "signed-out" },
  ];
  const users = new Map([
    ["fellow@example.com", { id: "u1" }],
    ["staff@example.com", { id: "u2" }],
  ]);

  /** A client that records statements and fails the insert with the given number (1-based). */
  function fakeClient(failInsert = 0) {
    const statements = [];
    let inserts = 0;
    return {
      statements,
      async query(text) {
        statements.push(text.split(" ")[0]);
        if (text.startsWith("insert")) {
          inserts += 1;
          if (inserts === failInsert) throw new Error("insert failed");
        }
        return { rows: [] };
      },
    };
  }

  it("runs the inserts in one transaction and commits", async () => {
    const client = fakeClient();
    const sessions = await openSessions(client, viewers, users, "x".repeat(40), "ctp-page-gate run=1");
    expect(client.statements).toEqual(["BEGIN", "insert", "insert", "COMMIT"]);
    expect([...sessions.keys()]).toEqual(["fellow", "staff"]);
  });

  it("rolls back every insert when one fails, and does not commit", async () => {
    const client = fakeClient(2);
    await expect(openSessions(client, viewers, users, "x".repeat(40), "ctp-page-gate run=1")).rejects.toThrow("insert failed");
    expect(client.statements).toEqual(["BEGIN", "insert", "insert", "ROLLBACK"]);
  });
});

describe("closeSessions", () => {
  const sessions = new Map([
    ["fellow", { token: "tok-fellow-0123456789" }],
    ["staff", { token: "tok-staff-9876543210" }],
    ["other", { token: "tok-other-abcdefghij" }],
  ]);

  /** A client that records each delete's token and fails the delete for the given token. */
  function fakeClient(failToken) {
    const deleted = [];
    return {
      deleted,
      async query(text, params) {
        deleted.push(params[0]);
        if (params[0] === failToken) {
          const error = new Error(`terminating connection (${params[0]})`);
          error.code = "57P01";
          throw error;
        }
        return { rows: [] };
      },
    };
  }

  it("deletes every session row", async () => {
    const client = fakeClient();
    await closeSessions(client, sessions);
    expect(client.deleted).toEqual(["tok-fellow-0123456789", "tok-staff-9876543210", "tok-other-abcdefghij"]);
  });

  it("still tries every row after one delete fails, then throws once, without any token", async () => {
    const client = fakeClient("tok-staff-9876543210");
    const error = await closeSessions(client, sessions).then(
      () => null,
      (e) => e,
    );
    expect(client.deleted).toEqual(["tok-fellow-0123456789", "tok-staff-9876543210", "tok-other-abcdefghij"]);
    expect(error).toBeInstanceOf(Error);
    expect(error.message).toMatch(/1 of 3 gate test session row\(s\) could not be deleted \(database error: 57P01\)/);
    for (const { token } of sessions.values()) expect(error.message).not.toContain(token);
  });
});

describe("fillUsers", () => {
  const client = { query: async (_sql, [emails]) => ({ rows: [{ id: "m1", email: "maya@example.com" }].filter(({ email }) => emails.includes(email)) }) };

  it("puts the ids of accounts into the paths", async () => {
    expect(await fillUsers(client, [{ path: "/admin/badges/{user:maya@example.com}?by=week" }, { path: "/me" }])).toEqual([{ path: "/admin/badges/m1?by=week" }, { path: "/me" }]);
  });

  it("says what to run when the account isn't there", async () => {
    await expect(fillUsers(client, [{ path: "/x/{user:nobody@example.com}" }])).rejects.toThrow(/nobody@example\.com.*pnpm db:seed/);
  });
});

describe("fillClasses", () => {
  const client = { query: async (_sql, [slug, week]) => ({ rows: slug === "friday" && week === 1 ? [{ id: "c1" }] : [] }) };

  it("puts the ids of classes into the paths, or says what to run", async () => {
    expect(await fillClasses(client, [{ path: "/teaching/attendance/{class:friday 1}/wheel" }, { path: "/me" }])).toEqual([{ path: "/teaching/attendance/c1/wheel" }, { path: "/me" }]);
    await expect(fillClasses(client, [{ path: "/x/{class:friday 9}" }])).rejects.toThrow(/friday 9.*pnpm db:seed/);
  });
});

describe("fillSections", () => {
  const client = { query: async (_sql, [slug]) => ({ rows: slug === "friday" ? [{ id: "s1" }] : [] }) };

  it("puts the ids of sections into the paths, or says what to run", async () => {
    expect(await fillSections(client, [{ path: "/teaching/projects/picks/{section:friday}" }, { path: "/me" }])).toEqual([{ path: "/teaching/projects/picks/s1" }, { path: "/me" }]);
    await expect(fillSections(client, [{ path: "/x/{section:monday}" }])).rejects.toThrow(/monday.*pnpm db:seed/);
  });
});

describe("fillWork", () => {
  const jobs = [{ name: "a", path: "/homework/review/{work:somebody else}" }, { name: "b", path: "/homework" }];

  it("puts the ids into the paths", () => {
    expect(fillWork(jobs, new Map([["somebody else", "s1"]]))).toEqual([{ name: "a", path: "/homework/review/s1" }, { name: "b", path: "/homework" }]);
  });

  it("says what to run when the work isn't there", () => {
    expect(() => fillWork(jobs, new Map())).toThrow(/somebody else.*pnpm db:seed/);
  });
});
