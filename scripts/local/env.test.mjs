import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parse } from "dotenv";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { DATABASE_URL, fillEnv, prepareEnv, publicOrigin } from "./env.mjs";
import { isPractice, practiceSettings } from "./practice.mjs";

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

  describe("the router's settings", () => {
    const codespace = { CLASSROOM_ROUTER_URL: "https://codespace.example.com", CLASSROOM_ROUTER_KEY: "made-up", CLASSROOM_ROUTER_MODEL: "theirs" };

    it("come from a Codespace's secrets, and are written nowhere", () => {
      expect(prepareEnv(root, codespace)).toMatchObject(codespace);
      expect(readFileSync(join(root, ".dev.vars"), "utf8")).not.toContain("made-up");
    });

    it("are the practice router's when nothing says otherwise, and are written nowhere", () => {
      const values = prepareEnv(root, {});
      expect(isPractice(values)).toBe(true);
      expect(values).toMatchObject(practiceSettings());
      expect(Object.values(values).filter((value) => value.startsWith("http")).every((value) => /^http:\/\/(127\.0\.0\.1|localhost):/.test(value))).toBe(true);
      expect(readFileSync(join(root, ".dev.vars"), "utf8")).not.toContain("practice\n");
      // To see what happens when the AI has trouble.
      writeFileSync(join(root, ".dev.vars"), "CLASSROOM_ROUTER_MODEL=busy\n");
      expect(prepareEnv(root, {})).toMatchObject(practiceSettings(undefined, "busy"));
    });

    it("are left alone when a file has any of them, so a real token never goes to the practice router", () => {
      for (const line of ["CLASSROOM_ROUTER_KEY=off", "CLASSROOM_ROUTER_URL=https://mine.example.com/v1", "CLASSROOM_ROUTER_USAGE_TOKEN=made-up", "CLASSROOM_ROUTER_CREATE_TOKEN=made-up", "CLASSROOM_ROUTER_MODEL=mine"]) {
        writeFileSync(join(root, ".dev.vars"), `${line}\n`);
        const values = prepareEnv(root, {});
        expect(isPractice(values), line).toBe(false);
        // The rest stays as the file has it.
        expect(Object.keys(values).filter((name) => name.endsWith("_TOKEN")), line).toEqual([]);
        expect(readFileSync(join(root, ".dev.vars"), "utf8")).toContain(line);
      }
      expect(isPractice(prepareEnv(root, codespace))).toBe(false);
    });

    it("never mix, so a key only goes to the address it came with", () => {
      writeFileSync(join(root, ".dev.vars"), "CLASSROOM_ROUTER_URL=https://older.example.com\nCLASSROOM_ROUTER_MODEL=older\n");
      expect(prepareEnv(root, codespace)).toMatchObject(codespace);
      expect(prepareEnv(root, { CLASSROOM_ROUTER_KEY: "made-up" }).CLASSROOM_ROUTER_URL).toBe("");
      writeFileSync(join(root, ".dev.vars"), "CLASSROOM_ROUTER_URL=https://mine.example.com\nCLASSROOM_ROUTER_KEY=also-made-up\n");
      expect(prepareEnv(root, codespace)).toMatchObject({ CLASSROOM_ROUTER_URL: "https://mine.example.com", CLASSROOM_ROUTER_KEY: "also-made-up", CLASSROOM_ROUTER_MODEL: "" });
    });
  });

  it("sends no mail and shows no sign-in links, whatever the files say", () => {
    writeFileSync(join(root, ".dev.vars"), "DEV_OUTBOX=1\nRESEND_API_KEY=made-up\n");
    expect(prepareEnv(root, {})).toMatchObject({ DEV_OUTBOX: "", RESEND_API_KEY: "" });
  });
});
