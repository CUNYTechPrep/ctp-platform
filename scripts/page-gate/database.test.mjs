import { describe, expect, it } from "vitest";

import { assertLocalDatabase } from "./database.mjs";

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

  it("refuses a remote hostname, and an empty one (pg would fall back to PGHOST)", () => {
    expect(() => assertLocalDatabase("postgresql://u:p@db.example.com:5432/db")).toThrow(/db\.example\.com/);
    expect(() => assertLocalDatabase("postgresql:///db")).toThrow(/local database/);
  });

  it("refuses URLs that are not postgres URLs or are not valid", () => {
    expect(() => assertLocalDatabase("socket:/var/run/postgresql?db=db")).toThrow(/postgresql:\/\//);
    expect(() => assertLocalDatabase("not a url")).toThrow(/not a valid URL/);
  });
});
