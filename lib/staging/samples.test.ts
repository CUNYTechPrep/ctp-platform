import "dotenv/config";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { getCodeUse } from "../ai/classroom-router-usage";
import { readAuthConfig } from "../auth/config";
import { createAuth } from "../auth/create-auth";
import { signInOnStaging } from "../auth/local-sign-in";
import { createMemoryStore } from "../auth/rate-limit";
import { createNodeClient } from "../db-node";
import type { RuntimeEnv } from "../env";
import { asSample, forThisRequest, fromSample, isSample, KEPT_AS, mayBeSample, SAMPLE_HOURS, samplesEnv, samplesOn, samplesUrl, testRouterInWords, testRouterSettings } from "./samples";

const NEON = "postgresql://user:made-up@ep-made-up-pooler.us-east-2.aws.neon.tech/ctp?sslmode=require";
const STAGING: RuntimeEnv = { WORKER_NAME: "ctp-platform-staging", SAMPLE_PEOPLE: "1", BETTER_AUTH_URL: "https://ctp-platform-staging.example.workers.dev", BETTER_AUTH_SECRET: "only-for-this-test-only-for-this-test", DATABASE_URL: NEON };
const page = (cookie: string, path = "/admin") => new Request(`https://ctp-platform-staging.example.workers.dev${path}`, { headers: { cookie } });
const MINE = "__Secure-better-auth.session_token=mine";
const THEIRS = "__Secure-ctp-sample.session_token=theirs.sig";

describe("being a made-up person", () => {
  it.each<[string, RuntimeEnv]>([
    ["on production", { ...STAGING, WORKER_NAME: "ctp-platform" }],
    ["at production's address", { ...STAGING, BETTER_AUTH_URL: "https://ctp-platform.example.workers.dev" }],
    ["at an address that only starts the same", { ...STAGING, BETTER_AUTH_URL: "https://ctp-platform-staging-2.example.workers.dev" }],
    ["without the switch", { ...STAGING, SAMPLE_PEOPLE: undefined }],
    ["on your own computer", { ...STAGING, WORKER_NAME: undefined }],
  ])("is off %s, and a cookie changes nothing", async (_where, env) => {
    expect(samplesOn(env)).toBe(false);
    expect(asSample(page(`${MINE}; ${THEIRS}`), env)).toBeNull();
    expect(await signInOnStaging(env, "carlos.benitez@example.com")).toBeNull();
    expect(await forThisRequest(env)).toBe(env);
  });

  it.each<[string, Parameters<typeof mayBeSample>[0], boolean]>([
    ["a fellow", { roles: ["FELLOW"], githubLogin: "made-up", dropped: false }, true],
    ["staff", { roles: ["STAFF"], githubLogin: "made-up", dropped: false }, true],
    ["a TA who used GitHub", { roles: ["TA"], githubLogin: "made-up", dropped: false }, true],
    ["a mentor who only used an email link", { roles: ["MENTOR"], githubLogin: null, dropped: false }, false],
    ["an EPL partner", { roles: ["EPL_PARTNER"], githubLogin: null, dropped: false }, false],
    ["an EPL partner with a login from before", { roles: ["EPL_PARTNER"], githubLogin: "made-up", dropped: false }, false],
    ["a dropped fellow", { roles: ["FELLOW"], githubLogin: "made-up", dropped: true }, false],
  ])("goes by how they signed in: %s", (_who, user, may) => {
    expect(mayBeSample(user)).toBe(may);
  });

  it("is in the settings of staging alone", () => {
    const { env, vars } = JSON.parse(readFileSync("wrangler.jsonc", "utf8").replace(/^\s*\/\/.*$/gm, "")) as { vars?: object; env: Record<string, { vars: Record<string, string> }> };
    expect(Object.entries(env).filter(([, one]) => "SAMPLE_PEOPLE" in one.vars || one.vars.WORKER_NAME === STAGING.WORKER_NAME).map(([name]) => name)).toEqual(["staging"]);
    expect(vars ?? {}).not.toHaveProperty("SAMPLE_PEOPLE");
    expect(readFileSync(".github/workflows/deploy-production.yml", "utf8")).not.toMatch(/samples/i);
  });
});

describe("the settings of a made-up person", () => {
  it("have another database and secret, and nothing that reaches outside", async () => {
    const kv = { get: vi.fn(async () => null), put: vi.fn(async (_key: string, _value: string, _options?: object) => {}) };
    const more = { AUTH_KV: kv, EMAIL: {}, EMAIL_FROM: "ctp@example.com", AI: {}, VECTORIZE: {}, AVATARS: {}, GITHUB_CLIENT_SECRET: "made-up", CLASSROOM_ROUTER_KEY: "made-up", SOMETHING_NEW: "made-up" };
    const theirs = await samplesEnv({ ...STAGING, ...more });
    expect(Object.keys(theirs).sort()).toEqual(["AUTH_KV", "BETTER_AUTH_SECRET", "BETTER_AUTH_URL", "DATABASE_URL", "IS_SAMPLE", "WORKER_NAME"]);
    expect(new URL(theirs.DATABASE_URL as string).pathname).toBe("/ctp_samples");
    expect(theirs.BETTER_AUTH_SECRET).toMatch(/^[0-9a-f]{64}$/);
    expect([isSample(theirs), isSample(STAGING), samplesOn(theirs)]).toEqual([true, false, false]);
    await (theirs.AUTH_KV as typeof kv).put("a", "b");
    expect(kv.put).toHaveBeenCalledWith("samples:a", "b", undefined);
  });

  const TEST = "https://ctp-sample-router.example.workers.dev";
  const router = { CLASSROOM_ROUTER_URL: `${TEST}/v1`, CLASSROOM_ROUTER_USAGE_URL: `${TEST}/admin/keys`, CLASSROOM_ROUTER_KEY: "made-up", CLASSROOM_ROUTER_SCOPES_TOKEN: "made-up-2" };
  it("have the test router, once staging's settings are for that one", async () => {
    expect(await samplesEnv({ ...STAGING, ...router, CLASSROOM_ROUTER_SOMETHING_NEW: "x" })).toMatchObject(router);
    expect(testRouterSettings({ ...STAGING, ...router, CLASSROOM_ROUTER_SOMETHING_NEW: "x" })).toEqual(router);
    expect(testRouterSettings({ ...STAGING, CLASSROOM_ROUTER_KEY: "made-up" })).toEqual({});
  });
  it("say which part works, because each needs its own", () => {
    const words = (more: RuntimeEnv) => testRouterInWords({ ...STAGING, ...more });
    const [ai, keys] = [{ CLASSROOM_ROUTER_URL: `${TEST}/v1`, CLASSROOM_ROUTER_KEY: "made-up", CLASSROOM_ROUTER_MODEL: "sample" }, { CLASSROOM_ROUTER_USAGE_URL: `${TEST}/admin/keys`, CLASSROOM_ROUTER_USAGE_TOKEN: "made-up" }];
    expect(words({ ...ai, ...keys })).toBe("AI answers with sample text. Keys only work with a test router.");
    expect(words(ai)).toBe("AI answers with sample text. Keys aren't set up here yet.");
    expect(words({ ...keys, CLASSROOM_ROUTER_URL: `${TEST}/v1` })).toBe("AI isn't set up here yet. Keys only work with a test router.");
    expect(words({ ...ai, ...keys, CLASSROOM_ROUTER_URL: "https://router.example/v1" })).toBe("AI isn't set up here yet. Keys aren't set up here yet.");
  });
  it.each([
    ["another Worker", "https://some-router.example.workers.dev/v1"],
    ["another account", "https://ctp-sample-router.other.workers.dev/v1"],
    ["a name that starts the same", "https://ctp-sample-router-2.example.workers.dev/v1"],
    ["no https", "http://ctp-sample-router.example.workers.dev/v1"],
    ["another port", "https://ctp-sample-router.example.workers.dev:8443/v1"],
    ["a name before an @", "https://ctp-sample-router.example.workers.dev@router.example.com/v1"],
    ["something else", "not an address"],
  ])("have no router at all when one address is %s", (_what, address) => {
    for (const name of ["CLASSROOM_ROUTER_URL", "CLASSROOM_ROUTER_USAGE_URL"]) expect(testRouterSettings({ ...STAGING, ...router, [name]: address })).toEqual({});
    expect(testRouterSettings({ ...STAGING, ...router, BETTER_AUTH_URL: "https://ctp-platform-staging.example.com" })).toEqual({});
  });

  it("never fall back to staging's own database", async () => {
    await expect(samplesEnv({ ...STAGING, DATABASE_URL: undefined })).rejects.toThrow();
    expect(() => samplesUrl("postgresql://localhost")).toThrow();
    expect(() => samplesUrl(samplesUrl(NEON))).toThrow();
    // Work that nobody said the request of gets no settings at all.
    vi.stubGlobal(KEPT_AS as unknown as string, undefined);
    await expect(forThisRequest(STAGING)).rejects.toThrow();
    vi.unstubAllGlobals();
  });
});

describe("what the router said, which is kept for a minute", () => {
  it("isn't for a made-up person, and theirs isn't for anyone real", async () => {
    const env = { ...STAGING, CLASSROOM_ROUTER_USAGE_URL: "https://router.example/admin/keys", CLASSROOM_ROUTER_USAGE_TOKEN: "made-up" };
    let whose = false;
    for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value as string);
    vi.stubGlobal(KEPT_AS as unknown as string, { getStore: () => whose });
    const fetcher = vi.fn(async () => Response.json({ keys: [] }));
    vi.stubGlobal("fetch", fetcher);
    try {
      expect(await getCodeUse()).toMatchObject({ state: "ok" });
      whose = true;
      expect(await getCodeUse()).toEqual({ state: "off" });
      whose = false;
      expect(await getCodeUse()).toMatchObject({ state: "ok" });
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  });
});

describe("the cookies", () => {
  it("swap their own session for the made-up person's, except where they pick one", () => {
    expect(asSample(page(`theme=dark; ${MINE}; ${THEIRS}`), STAGING)?.headers.get("cookie")).toBe("theme=dark; __Secure-better-auth.session_token=theirs.sig");
    expect(asSample(page(`theme=dark; ${MINE}`), STAGING)).toBeNull();
    expect(asSample(page(`${MINE}; ${THEIRS}`, "/api/staging/sign-in"), STAGING)).toBeNull();
  });

  it("leave their own session alone when the made-up person signs out", () => {
    const answer = new Response(null, { headers: [["set-cookie", "__Secure-better-auth.session_token=; Max-Age=0; Path=/"], ["set-cookie", "__Secure-better-auth.session_data=; Max-Age=0"], ["set-cookie", "theme=dark"]] });
    expect(fromSample(answer).headers.getSetCookie()).toEqual(["__Secure-ctp-sample.session_token=; Max-Age=0; Path=/", "theme=dark"]);
  });
});

describe("signing in as one", () => {
  const db = createNodeClient(process.env.DATABASE_URL!);
  const real = `staging-samples-${crypto.randomUUID()}@example.com`;
  const opened: string[] = [];
  const open = (url: string) => (opened.push(url), db);
  beforeAll(async () => void (await db.user.create({ data: { name: "Someone", email: real, role: "FELLOW" } })));
  afterAll(async () => {
    await db.user.deleteMany({ where: { email: real } });
    await db.$disconnect();
  });

  it("only takes the ones in the list, and only from their own database", async () => {
    expect(await signInOnStaging(STAGING, real, { open })).toBeNull();
    expect(new Set(opened)).toEqual(new Set([samplesUrl(NEON)]));
    expect(await db.session.count({ where: { user: { email: real } } })).toBe(0);
  });

  it("ends after eight hours, however often they come back", async () => {
    const email = "daniel.park@example.com";
    // The seed makes this person too, and the test of the seed can do that at the same moment.
    await db.user.createMany({ data: [{ email, name: "Daniel Park", emailVerified: true, role: "FELLOW" }], skipDuplicates: true });
    const cookie = (await signInOnStaging(STAGING, email, { open }))!;
    const token = /session_token=([\w-]+)\./.exec(cookie)![1]!;
    const ends = () => db.session.findUniqueOrThrow({ where: { token }, select: { expiresAt: true } });
    const first = await ends();
    try {
      expect(first.expiresAt.getTime()).toBeLessThanOrEqual(Date.now() + SAMPLE_HOURS * 60 * 60 * 1000);
      const auth = createAuth({ db, config: readAuthConfig(await samplesEnv(STAGING)), kv: createMemoryStore(), endsAfterHours: SAMPLE_HOURS });
      const answer = await auth.handler(asSample(page(cookie.split(";")[0]!, "/api/auth/get-session"), STAGING)!);
      expect(await answer.json()).toMatchObject({ user: { name: "Daniel Park" } });
      expect(answer.headers.getSetCookie().filter((one) => one.includes("session_token"))).toEqual([]);
      expect(await ends()).toEqual(first);
    } finally {
      await db.session.deleteMany({ where: { token } });
    }
  });
});
