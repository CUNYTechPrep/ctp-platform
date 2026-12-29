import { execFileSync } from "node:child_process";
import { createPublicKey, generateKeyPairSync, verify } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { gzipSync } from "node:zlib";
import { afterAll, describe, expect, it } from "vitest";

import { appToken, readHomeworkRepo, repoSettings } from "./github";
import { readTarball, TooBig } from "./tar";

const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs1", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
const NOW = new Date("2027-02-01T12:00:00Z");
const SHA = "0123456789abcdef0123456789abcdef01234567";
const tmp = mkdtempSync(join(tmpdir(), "homework-repo-"));
afterAll(() => rmSync(tmp, { recursive: true }));

/** A .tar.gz like GitHub's: one folder around everything. */
function tarOf(files: Record<string, string>): Buffer {
  const root = mkdtempSync(join(tmp, "repo-"));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, "owner-repo-abc", path)), { recursive: true });
    writeFileSync(join(root, "owner-repo-abc", path), text);
  }
  return execFileSync("tar", ["--format=pax", "-czf", "-", "-C", root, "owner-repo-abc"]);
}
const stream = (bytes: Uint8Array) => new Response(new Uint8Array(bytes)).body!;
const LONG = `week-01/01-${"a".repeat(90)}/staff/${"b".repeat(90)}.md`;

describe("a repo in one file", () => {
  it("gives back every file, also with a long path or accents", async () => {
    const files = { "homework.json": "{}", "week-01/01-x/problem.md": "é".repeat(400), "week-01/01-x/empty.txt": "", [LONG]: "long" };
    const read = await readTarball(stream(tarOf(files)), 1024 * 1024);
    expect(Object.fromEntries([...read].map(([path, bytes]) => [path, new TextDecoder().decode(bytes)]))).toEqual(files);
  });
  it("stops at its limit, and at what isn't one", async () => {
    await expect(readTarball(stream(gzipSync(Buffer.alloc(2_000_000))), 1_000_000)).rejects.toBeInstanceOf(TooBig);
    await expect(readTarball(stream(Buffer.from("<html>")), 1000)).rejects.toThrow();
    await expect(readTarball(stream(gzipSync(Buffer.alloc(600, "x"))), 1000)).rejects.toThrow();
  });
});

describe("the settings", () => {
  const env = { HOMEWORK_APP_ID: "7", HOMEWORK_APP_PRIVATE_KEY: "a\\nb" };
  it("are off until both are there, and only this computer can be in GitHub's place", () => {
    expect(repoSettings({ HOMEWORK_APP_ID: "7" })).toBeNull();
    expect(repoSettings(env)).toEqual({ appId: "7", privateKey: "a\nb", base: "https://api.github.com" });
    expect(repoSettings({ ...env, HOMEWORK_GITHUB_URL: "http://localhost:8798" })?.base).toBe("http://localhost:8798");
    for (const url of ["https://github.example", "http://localhost.example", "localhost"]) expect(repoSettings({ ...env, HOMEWORK_GITHUB_URL: url }), url).toBeNull();
  });
  it("sign who the app is, the way GitHub checks it", () => {
    const [head, body, signature] = appToken({ appId: "7", privateKey }, NOW).split(".") as [string, string, string];
    expect(verify("RSA-SHA256", Buffer.from(`${head}.${body}`), createPublicKey(privateKey), Buffer.from(signature, "base64url"))).toBe(true);
    const { iss, iat, exp } = JSON.parse(Buffer.from(body, "base64url").toString()) as { iss: string; iat: number; exp: number };
    // GitHub takes ten minutes at most.
    expect([iss, exp - iat <= 600, iat < NOW.getTime() / 1000]).toEqual(["7", true, true]);
  });
});

describe("a semester's repo", () => {
  type Answers = { installed?: string; repos?: Record<string, string | null>; checks?: object[]; tarball?: number };
  const passed = { name: "Check homework", status: "completed", conclusion: "success", app: { slug: "github-actions" } };
  /** GitHub, with these repos and what their homework.json says. */
  function gitHub({ installed = "CUNYTechPrep", repos = { "CUNYTechPrep/spring": '{ "semester": "spring-2027" }', "CUNYTechPrep/fall": '{ "semester": "c13-fall" }', "CUNYTechPrep/other": null }, checks = [passed], tarball = 200 }: Answers = {}) {
    const asked: { path: string; method: string; body: string | null }[] = [];
    const fetcher = (async (input: string, init: RequestInit) => {
      const { pathname } = new URL(input);
      asked.push({ path: pathname, method: init.method ?? "GET", body: (init.body as string | undefined) ?? null });
      if (pathname === "/app/installations") return Response.json([{ id: 5, account: { login: "someone-else" } }, { id: 9, account: { login: installed } }]);
      if (pathname === "/app/installations/9/access_tokens") return Response.json({ token: "t" }, { status: 201 });
      if (pathname === "/installation/repositories") return Response.json({ repositories: Object.keys(repos).map((full_name) => ({ full_name, default_branch: "main" })) });
      const [, name, rest] = /^\/repos\/([^/]+\/[^/]+)(\/.*)$/.exec(pathname)!;
      if (rest === "/contents/homework.json") return repos[name!] == null ? new Response(null, { status: 404 }) : new Response(repos[name!]);
      if (rest === "/commits/main") return Response.json({ sha: SHA });
      if (rest === `/commits/${SHA}/check-runs`) return Response.json({ check_runs: checks });
      if (rest === `/tarball/${SHA}`) return new Response(new Uint8Array(tarOf({ "homework.json": "{}", from: name! })), { status: tarball });
      return new Response(null, { status: 500 });
    }) as unknown as typeof fetch;
    return { asked, read: (semester = "spring-2027") => readHomeworkRepo({ appId: "7", privateKey, base: "https://api.github.com" }, semester, { now: NOW, fetcher }) };
  }

  it("is the one whose homework.json names it, and reading is all we ask for", async () => {
    const { asked, read } = gitHub();
    const { sha, files } = await read();
    expect([sha, new TextDecoder().decode(files.get("from"))]).toEqual([SHA, "CUNYTechPrep/spring"]);
    const [post, ...more] = asked.filter(({ method }) => method !== "GET");
    expect(more).toEqual([]);
    expect(JSON.parse(post!.body!)).toEqual({ permissions: { contents: "read", checks: "read" } });
  });

  it("has to be one, in our organization", async () => {
    await expect(gitHub().read("c14-fall")).rejects.toThrow("No homework repo says it's for c14-fall");
    await expect(gitHub({ repos: { "CUNYTechPrep/a": '{ "semester": "spring-2027" }', "CUNYTechPrep/b": '{ "semester": "spring-2027" }' } }).read()).rejects.toThrow("More than one");
    await expect(gitHub({ installed: "another" }).read()).rejects.toThrow("isn't installed");
  });

  it("isn't read before its own check passed", async () => {
    const cases: [object[], string][] = [
      [[], "no “Check homework” result"],
      [[{ ...passed, status: "in_progress", conclusion: null }], "still running"],
      [[passed, { ...passed, conclusion: "failure" }], "didn't pass"],
      // Another app can't say it in place of the Action.
      [[{ ...passed, app: { slug: "another" } }], "no “Check homework” result"],
    ];
    for (const [checks, says] of cases) {
      const { asked, read } = gitHub({ checks });
      await expect(read()).rejects.toThrow(says);
      expect(asked.some(({ path }) => path.includes("tarball"))).toBe(false);
    }
  });

  it("says that GitHub didn't answer, and nothing about why", async () => {
    await expect(gitHub({ tarball: 503 }).read()).rejects.toMatchObject({ status: 503, message: expect.stringContaining("GitHub didn't answer") });
    const down = (() => Promise.reject(new Error("secret"))) as unknown as typeof fetch;
    await expect(readHomeworkRepo({ appId: "7", privateKey, base: "https://api.github.com" }, "x", { now: NOW, fetcher: down })).rejects.toThrow("GitHub didn't answer");
  });
});
