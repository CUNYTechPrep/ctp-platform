import pg from "pg";
import { describe, expect, it } from "vitest";

describe("the tests' own database", () => {
  it("never spends seconds on compiling a short query (setup.ts)", async () => {
    const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await client.connect();
    try {
      expect((await client.query("show jit")).rows).toEqual([{ jit: "off" }]);
    } finally {
      await client.end();
    }
  });
});
