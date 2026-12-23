import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parse } from "dotenv";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { DATABASE_URL, fillEnv, prepareEnv, publicOrigin } from "./env.mjs";

describe("fillEnv", () => {
  it("fills in what's empty or missing, and keeps the rest as it was", () => {
    expect(fillEnv("# mine\nA=\nB=kept", { A: "1", B: "2", C: "3" })).toBe("# mine\nA=1\nB=kept\nC=3\n");
  });

  it("works with the line ends of Windows", () => {
    expect(parse(fillEnv("A=\r\nB=kept\r\n", { A: "$1", B: "2" }))).toEqual({ A: "$1", B: "kept" });
  });
});

describe("publicOrigin", () => {
  it("is this computer, or the address GitHub gives a Codespace", () => {
    expect(publicOrigin({})).toBe("http://localhost:8787");
    expect(publicOrigin({ CODESPACES: "true", CODESPACE_NAME: "fluffy-space-1234" })).toBe("https://fluffy-space-1234-8787.app.github.dev");
  });
});

describe("prepareEnv", () => {
  let root;
  const read = (name) => parse(readFileSync(join(root, name), "utf8"));
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "ctp-local-"));
    for (const name of [".env.example", ".dev.vars.example"]) writeFileSync(join(root, name), readFileSync(name));
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it("writes both files for a fresh clone, with a secret of its own, and the same one next time", () => {
    const values = prepareEnv(root, {});
    expect(values.BETTER_AUTH_SECRET.length).toBeGreaterThanOrEqual(32);
    expect(read(".env").DATABASE_URL).toBe(DATABASE_URL);
    expect(read(".dev.vars")).toMatchObject({ DATABASE_URL, BETTER_AUTH_SECRET: values.BETTER_AUTH_SECRET });
    expect(prepareEnv(root, {})).toEqual(values);
  });

  it("never changes a value that's already there", () => {
    const [mine, vars] = ["DATABASE_URL=postgresql://me@localhost/mine\n", "BETTER_AUTH_SECRET=mine-mine-mine-mine-mine-mine-mine\nDATABASE_URL=postgresql://me@localhost/mine\nBETTER_AUTH_URL=http://127.0.0.1:9000\n"];
    writeFileSync(join(root, ".env"), mine);
    writeFileSync(join(root, ".dev.vars"), vars);
    expect(prepareEnv(root, {})).toMatchObject({ DATABASE_URL, BETTER_AUTH_SECRET: "mine-mine-mine-mine-mine-mine-mine", BETTER_AUTH_URL: "http://localhost:8787" });
    expect(readFileSync(join(root, ".env"), "utf8")).toBe(mine);
    expect(readFileSync(join(root, ".dev.vars"), "utf8")).toBe(vars);
  });

  it("takes the router's settings from a Codespace's secrets, and writes them nowhere", () => {
    expect(prepareEnv(root, { CLASSROOM_ROUTER_KEY: "made-up" }).CLASSROOM_ROUTER_KEY).toBe("made-up");
    expect(readFileSync(join(root, ".dev.vars"), "utf8")).not.toContain("made-up");
  });
});
