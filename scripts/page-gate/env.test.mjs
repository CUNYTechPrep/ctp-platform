import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { loadLocalEnv } from "./env.mjs";

function repoWith(files) {
  const dir = mkdtempSync(join(tmpdir(), "gate-env-"));
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
  return dir;
}

describe("loadLocalEnv", () => {
  it("fills an empty .env value from a later non-empty .dev.vars value", () => {
    const root = repoWith({ ".env": "BETTER_AUTH_SECRET=\nDATABASE_URL=postgresql://localhost/a\n", ".dev.vars": "BETTER_AUTH_SECRET=from-dev-vars\n" });
    const env = loadLocalEnv(root, {});
    expect(env.BETTER_AUTH_SECRET).toBe("from-dev-vars");
    expect(env.DATABASE_URL).toBe("postgresql://localhost/a");
  });

  it("keeps the first non-empty file value when both files set one", () => {
    const root = repoWith({ ".env": "X=first\n", ".dev.vars": "X=second\n" });
    expect(loadLocalEnv(root, {}).X).toBe("first");
  });

  it("lets an explicit process environment value win, even an empty one", () => {
    const root = repoWith({ ".env": "BETTER_AUTH_SECRET=from-env-file\nDATABASE_URL=postgresql://localhost/a\n", ".dev.vars": "BETTER_AUTH_SECRET=from-dev-vars\n" });
    const env = loadLocalEnv(root, { BETTER_AUTH_SECRET: "", DATABASE_URL: "postgresql://localhost/b" });
    expect(env.BETTER_AUTH_SECRET).toBe("");
    expect(env.DATABASE_URL).toBe("postgresql://localhost/b");
  });

  it("does nothing when neither file exists", () => {
    expect(loadLocalEnv(repoWith({}), {})).toEqual({});
  });
});
