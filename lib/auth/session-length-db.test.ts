// How long a sign-in lasts, with real sessions: who moves the end, how far, and what the browser gets.

import "dotenv/config";

import { createHmac, randomUUID } from "node:crypto";

import { afterAll, beforeAll, expect, it, vi } from "vitest";

import { createNodeClient } from "../db-node";
import { createAuth } from "./create-auth";
import { createMemoryStore } from "./rate-limit";
import { loadSession } from "./session";
import { canRenew, LONGEST_DAYS, SESSION_DAYS } from "./session-length";
import { linkStillWorks } from "./verification";

vi.mock("next/headers", () => ({ headers: vi.fn() }));
vi.mock("next/navigation", () => ({ forbidden: vi.fn(), redirect: vi.fn() }));

const db = createNodeClient(process.env.DATABASE_URL!);
const RUN = `length-${randomUUID().slice(0, 8)}`;
const BASE = "http://localhost:8787";
const config = { secret: "test-secret-for-how-long-a-sign-in-lasts-0123456789", baseURL: BASE, github: null, bootstrapStaffLogins: [], mailer: { kind: "none" as const }, devOutbox: false };
const auth = createAuth({ db, config, kv: createMemoryStore() });
const days = (count: number) => new Date(Date.now() + count * 86_400_000);

beforeAll(async () => void (await db.user.create({ data: { id: RUN, name: "Ana", email: `${RUN}@example.com`, emailVerified: true, role: "MENTOR" } })));
afterAll(async () => {
  await db.verification.deleteMany({ where: { identifier: { contains: RUN } } });
  await db.user.deleteMany({ where: { id: RUN } });
  await db.$disconnect();
});

/** Someone who signed in and was last here on these days. */
async function signedIn(from: Date, until: Date, needsCode = false) {
  const token = `${RUN}-${randomUUID()}`;
  await db.session.create({ data: { userId: RUN, token, createdAt: from, expiresAt: until, needsCode } });
  const headers = new Headers({ cookie: `better-auth.session_token=${encodeURIComponent(`${token}.${createHmac("sha256", config.secret).update(token).digest("base64")}`)}` });
  return {
    page: (with_ = auth) => loadSession(with_, db, headers),
    ask: async (with_ = auth) => (await with_.handler(new Request(`${BASE}/api/auth/get-session`, { headers }))).headers.getSetCookie().filter((one) => one.includes("session_token")),
    ends: async () => (await db.session.findUniqueOrThrow({ where: { token }, select: { expiresAt: true } })).expiresAt,
  };
}
const near = (date: Date, other: Date) => expect(Math.abs(date.getTime() - other.getTime())).toBeLessThan(60_000);

it("goes on for someone who comes back, in the database and in the browser", async () => {
  const until = days(3);
  const ana = await signedIn(days(-4), until);
  // A page only says that it can go on. It can't tell the browser.
  expect((await ana.page())?.renews).toBe(true);
  expect(await ana.ends()).toEqual(until);
  const [cookie, ...more] = await ana.ask();
  expect(more).toEqual([]);
  expect(cookie).toContain(`Max-Age=${SESSION_DAYS * 86_400}`);
  near(await ana.ends(), days(SESSION_DAYS));
  expect((await ana.page())?.renews).toBe(false);
});

it("never goes on while it waits for a code, however old it is", async () => {
  for (const from of [days(0), days(-28)]) {
    const until = days(0.01);
    const ana = await signedIn(from, until, true);
    await ana.ask();
    expect(await ana.ends()).toEqual(until);
    expect(await ana.page()).toBeNull();
  }
});

it("ends a month after signing in, however often they come back", async () => {
  const ana = await signedIn(days(-28), days(0.5));
  expect((await ana.page())?.renews).toBe(true);
  await ana.ask();
  near(await ana.ends(), days(LONGEST_DAYS - 28));
  expect((await ana.page())?.renews).toBe(false);
  await ana.ask();
  near(await ana.ends(), days(LONGEST_DAYS - 28));
});

it("isn't asked for on the day of signing in, or where a session has a fixed end", async () => {
  expect(canRenew({ createdAt: days(0), expiresAt: days(7) })).toBe(false);
  const fixed = createAuth({ db, config, kv: createMemoryStore(), endsAfterHours: 8 });
  const ana = await signedIn(days(-0.1), days(0.2));
  const until = await ana.ends();
  expect((await ana.page(fixed))?.renews).toBeNull();
  expect(await ana.ask(fixed)).toEqual([]);
  expect(await ana.ends()).toEqual(until);
});

it("knows whether a link still works, and uses nothing up", async () => {
  const link = (name: string, expiresAt: Date) => db.verification.create({ data: { identifier: `magic-link:${RUN}-${name}`, value: "{}", expiresAt } });
  await Promise.all([link("open", days(1)), link("old", days(-1))]);
  expect(await Promise.all(["open", "open", "old", "none"].map((name) => linkStillWorks(db, `${RUN}-${name}`)))).toEqual([true, true, false, false]);
});
