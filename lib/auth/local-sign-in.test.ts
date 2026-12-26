import "dotenv/config";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { PrismaClient } from "../../generated/prisma-node/client";
import { createAdapter } from "../db";
import type { RuntimeEnv } from "../env";
import { localSignInOn, signInAsSample } from "./local-sign-in";
import type { Db } from "./store";

const LOCAL: RuntimeEnv = {
  LOCAL_SIGN_IN: "1",
  BETTER_AUTH_URL: "http://localhost:8787",
  BETTER_AUTH_SECRET: "only-for-this-test-only-for-this-test",
  DATABASE_URL: "postgresql://ctp:ctp@127.0.0.1:15432/ctp_dev",
};
const CODESPACE = { ...LOCAL, BETTER_AUTH_URL: "https://fluffy-space-1234-8787.app.github.dev" };
const NEON = "postgresql://user:made-up@ep-made-up.us-east-2.aws.neon.tech/ctp";

describe("signing in as a made-up person", () => {
  it("is on for your own computer and your own Codespace", () => {
    expect(localSignInOn(LOCAL)).toBe(true);
    expect(localSignInOn(CODESPACE)).toBe(true);
  });

  it.each<[string, RuntimeEnv]>([
    ["nothing turns it on", { ...LOCAL, LOCAL_SIGN_IN: undefined }],
    ["it's turned on in some other way", { ...LOCAL, LOCAL_SIGN_IN: "true" }],
    ["staging has it by mistake", { ...LOCAL, BETTER_AUTH_URL: "https://ctp-platform-staging.example.workers.dev", DATABASE_URL: NEON, AI: {}, VECTORIZE: {} }],
    ["production has it by mistake", { ...LOCAL, BETTER_AUTH_URL: "https://ctp.example.org", DATABASE_URL: NEON }],
    ["only the database is somewhere else", { ...LOCAL, DATABASE_URL: NEON }],
    ["the database is somewhere else for pg", { ...LOCAL, DATABASE_URL: `${LOCAL.DATABASE_URL}?host=db.example.org` }],
    ["only the address is somewhere else", { ...LOCAL, BETTER_AUTH_URL: "https://ctp.example.org" }],
    ["the address only looks like a Codespace", { ...LOCAL, BETTER_AUTH_URL: "https://app.github.dev.example.org" }],
    ["it has what only staging and production have", { ...LOCAL, AI: {} }],
    ["it can send real email", { ...LOCAL, RESEND_API_KEY: "made-up" }],
    ["there's no database", { ...LOCAL, DATABASE_URL: undefined }],
    ["there's no address", { ...LOCAL, BETTER_AUTH_URL: "not one" }],
  ])("is off when %s", async (_why, env) => {
    expect(localSignInOn(env)).toBe(false);
    // It stops before it reads the database.
    expect(await signInAsSample(null as unknown as Db, env, "maya.okafor@example.com")).toBeNull();
  });

  it("isn't in any file that a deploy or a copied example reads", () => {
    for (const file of ["wrangler.jsonc", ".env.example", ".dev.vars.example", ".github/workflows/ci.yml"]) expect(readFileSync(file, "utf8")).not.toContain("LOCAL_SIGN_IN");
  });
});

describe("the session", () => {
  const db = new PrismaClient({ adapter: createAdapter(process.env.DATABASE_URL!) }) as unknown as Db;
  const email = "daniel.park@example.com";
  let userId: string;
  const tokens: string[] = [];
  const signIn = async (env: RuntimeEnv) => {
    const cookie = (await signInAsSample(db, env, email))!;
    tokens.push(/session_token=([\w-]+)\./.exec(cookie)![1]!);
    return cookie;
  };

  beforeAll(async () => {
    // The seed makes this person too, in a database that has it.
    userId = (await db.user.upsert({ where: { email }, update: {}, create: { email, name: "Daniel Park", emailVerified: true }, select: { id: true } })).id;
  });
  afterAll(async () => {
    await db.session.deleteMany({ where: { token: { in: tokens } } });
    await db.$disconnect();
  });

  it("is for that person, with the cookie the address needs", async () => {
    const cookie = await signIn(LOCAL);
    expect(await db.session.findUniqueOrThrow({ where: { token: tokens[0]! }, select: { userId: true } })).toEqual({ userId });
    expect(cookie).toMatch(/^better-auth\.session_token=.*; Path=\/; HttpOnly; SameSite=Lax; Max-Age=604800$/);
    expect(await signIn(CODESPACE)).toMatch(/^__Secure-better-auth\.session_token=.*; Secure$/);
  });

  it("is never for someone who isn't on the list", async () => {
    expect(await signInAsSample(db, LOCAL, "guest.visitor@example.com")).toBeNull();
  });
});
