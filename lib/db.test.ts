import { describe, expect, it } from "vitest";
import { pickAdapterKind } from "./db";

describe("pickAdapterKind", () => {
  it.each([
    ["postgresql://u:p@ep-cool-name-123.us-east-2.aws.neon.tech/db?sslmode=require", "neon"],
    ["postgres://u:p@NEON.TECH/db", "neon"],
    ["postgresql://ctp:ctp@localhost:5432/ctp_dev", "pg"],
    ["postgresql://u:p@db.example.com:5432/app", "pg"],
    ["postgresql://u:p@neon.tech.example.com/db", "pg"],
    ["postgresql://u:p@notneon.tech/db", "pg"],
  ])("%s -> %s", (url, expected) => {
    expect(pickAdapterKind(url)).toBe(expected);
  });

  it("rejects a value that is not a URL without echoing it", () => {
    expect(() => pickAdapterKind("not a url")).toThrow("DATABASE_URL is not a valid URL");
  });
});
