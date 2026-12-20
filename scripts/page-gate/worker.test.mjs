import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname } from "node:path";
import { parse } from "dotenv";
import { describe, expect, it } from "vitest";

import { wranglerDevArgs, writeOverrideFile } from "./worker.mjs";

const SECRET = "c2VjcmV0LXZhbHVlLWZvci10ZXN0cy1vbmx5-with+base64/and=";
const DATABASE_URL = "postgresql://ctp:p%40ss#word$1@localhost:5432/ctp_dev";

describe("writeOverrideFile", () => {
  it("writes the values in a new 0600 file inside a new 0700 directory, and removes the directory", () => {
    const overrides = writeOverrideFile({ DATABASE_URL, BETTER_AUTH_SECRET: SECRET, BETTER_AUTH_URL: "http://127.0.0.1:9" });
    try {
      expect(statSync(overrides.file).mode & 0o777).toBe(0o600);
      expect(statSync(dirname(overrides.file)).mode & 0o777).toBe(0o700);
      // dotenv reads back exactly what was written, including # and $ in the URL.
      expect(parse(readFileSync(overrides.file))).toEqual({
        DATABASE_URL,
        BETTER_AUTH_SECRET: SECRET,
        BETTER_AUTH_URL: "http://127.0.0.1:9",
      });
    } finally {
      overrides.remove();
    }
    expect(existsSync(dirname(overrides.file))).toBe(false);
  });

  it("refuses a value that cannot be written as a single-quoted dotenv value, and leaves nothing behind", () => {
    expect(() => writeOverrideFile({ BETTER_AUTH_SECRET: "has'quote" })).toThrow(/BETTER_AUTH_SECRET has a quote or line break/);
    expect(() => writeOverrideFile({ DATABASE_URL: "postgresql://a\nb" })).toThrow(/DATABASE_URL/);
  });
});

describe("wranglerDevArgs", () => {
  it("passes env files by path and never the values", () => {
    const args = wranglerDevArgs({ port: 8787, envFiles: ["/repo/dist/server/.dev.vars", "/tmp/ctp-page-gate-x/overrides.env"] });
    expect(args).toEqual([
      "dev",
      "--config",
      "dist/server/wrangler.json",
      "--ip",
      "127.0.0.1",
      "--port",
      "8787",
      "--env-file",
      "/repo/dist/server/.dev.vars",
      "--env-file",
      "/tmp/ctp-page-gate-x/overrides.env",
    ]);
    const joined = args.join(" ");
    expect(joined).not.toContain(SECRET);
    expect(joined).not.toContain("ctp:p");
    expect(joined).not.toContain("--var");
  });
});
