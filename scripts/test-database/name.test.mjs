import { describe, expect, it } from "vitest";

import { testDatabase } from "./name.ts";

describe("testDatabase", () => {
  it("is a database of its own, on the same Postgres", () => {
    expect(testDatabase("postgresql://ctp:p%40ss@localhost:5432/ctp_dev?schema=public")).toEqual({ url: "postgresql://ctp:p%40ss@localhost:5432/ctp_dev_test?schema=public", name: "ctp_dev_test" });
    expect(testDatabase("postgresql://ctp@127.0.0.1/ctp_dev_test")).toMatchObject({ name: "ctp_dev_test" });
    expect(testDatabase("postgresql://ctp@[::1]:15432/ctp_dev")).toMatchObject({ name: "ctp_dev_test" });
  });

  it.each([
    "postgresql://u:p@ep-example-123456.us-east-2.aws.neon.tech/ctp",
    "postgresql://u:p@192.168.1.20/ctp_dev",
    "postgresql://u:p@localhost.example.com/ctp_dev",
    "postgresql://u:p@localhost/ctp_dev?host=db.example.com",
    "postgresql://u:p@localhost/ctp_dev?hostaddr=10.0.0.1",
  ])("is never one on another computer: %s", (url) => expect(testDatabase(url)).toEqual({ problem: "DATABASE_URL is a database on another computer." }));

  it("needs the name of a database", () => {
    expect(testDatabase(undefined)).toBeNull();
    expect(testDatabase("")).toBeNull();
    for (const url of ["nonsense", "postgresql://u@localhost", `postgresql://u@localhost/${"x".repeat(60)}`]) expect(testDatabase(url)).toHaveProperty("problem");
  });

  it("is what these tests run on", () => {
    if (process.env.DATABASE_URL) expect(new URL(process.env.DATABASE_URL).pathname).toMatch(/_test$/);
  });
});
