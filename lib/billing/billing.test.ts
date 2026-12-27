import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Backends, OwnerRow } from "../ai/backends";
import { can, EXTRA_PERMISSIONS, STAFF_ROLE_PERMISSIONS, type Who } from "../permissions";
import { ownerText } from "../ai/backends";
import { readRouterUse } from "./router";
import { readCloudflareBill } from "./cloudflare";
import { billingMonths, lastDayBefore, pickMonth } from "./months";

const NOW = new Date("2027-03-16T12:00:00Z");
const MARCH = pickMonth(undefined, NOW);
const FEBRUARY = pickMonth("2027-02", NOW);
const answer = (body: unknown, status = 200) => vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body), { status }));
let logged: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  logged = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("the months", () => {
  it("goes from the 1st until today for this month, and has all of the ones before", () => {
    expect(MARCH).toEqual({ id: "2027-03", name: "March 2027", from: "2027-03-01", to: "2027-03-16", over: false });
    expect(FEBRUARY).toEqual({ id: "2027-02", name: "February 2027", from: "2027-02-01", to: "2027-02-28", over: true });
    expect(billingMonths(new Date("2027-01-31T23:59:00Z")).map(({ id }) => id)).toEqual(["2027-01", "2026-12", "2026-11", "2026-10", "2026-09", "2026-08"]);
  });
  it.each(["2027-04", "gate", "", "2020-01"])("takes this month for %j", (id) => expect(pickMonth(id, NOW)).toEqual(MARCH));
  it("ends on the day before an end that isn't counted", () => {
    expect(lastDayBefore("2027-03-01T00:00:00Z")).toBe("2027-02-28");
  });
});

describe("what Cloudflare bills", () => {
  const env = { CLOUDFLARE_BILLING_ACCOUNT_ID: "0123456789abcdef0123456789abcdef", CLOUDFLARE_BILLING_TOKEN: "made-up" };
  const charge = (day: string, ServiceName: string, BilledCost: number, more = {}) => ({ BilledCost, BillingCurrency: "USD", BillingPeriodStart: "2027-02-09T00:00:00Z", ChargePeriodStart: `${day}T00:00:00Z`, ChargePeriodEnd: new Date(Date.parse(day) + 86_400_000).toISOString(), ServiceName, ...more });

  it("adds up only Workers AI for the days of the month, and says which days they are", async () => {
    const fetcher = answer({ success: true, result: [charge("2027-02-28", "Workers", 100), charge("2027-03-01", "Workers", 1.25), charge("2027-03-02", "Workers", 0.75), charge("2027-03-13", "Workers AI", 6), charge("2027-03-14", "Neurons", 1, { ServiceFamilyName: "Workers AI" }), charge("2027-03-14", "R2", 50, { BillingCurrency: "EUR" })] });
    expect(await readCloudflareBill(env, MARCH, fetcher)).toEqual({
      state: "ok",
      total: 7,
      currency: "USD",
      found: true,
      covers: { from: "2027-03-01", to: "2027-03-14" },
      invoiceDay: 9,
    });
    const [address, options] = fetcher.mock.calls[0]!;
    expect(address).toBe("https://api.cloudflare.com/client/v4/accounts/0123456789abcdef0123456789abcdef/billable-usage?from=2027-02-01&to=2027-03-16");
    expect(address).not.toContain("made-up");
    expect(options).toMatchObject({ redirect: "manual", headers: { authorization: "Bearer made-up" } });
  });
  it("says that there's nothing yet, and not since when, without a charge", async () => {
    expect(await readCloudflareBill(env, MARCH, answer({ success: true, result: [] }))).toMatchObject({ state: "ok", total: 0, found: false, covers: null, invoiceDay: null });
  });
  it("says when there are charges and none is for Workers AI, and logs how many, without a name or an amount", async () => {
    const warned = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await readCloudflareBill(env, MARCH, answer({ success: true, result: [charge("2027-03-01", "Workers Standard", 12.34, { ServiceFamilyName: "Workers" })] }))).toMatchObject({ state: "ok", total: 0, found: false, covers: { from: "2027-03-01" } });
    expect(warned.mock.calls).toEqual([[{ message: "cloudflare billing: none of the charges is for Workers AI, so its name may have changed", count: 1 }]]);
  });
  it.each([{}, { ...env, CLOUDFLARE_BILLING_TOKEN: " " }, { ...env, CLOUDFLARE_BILLING_ACCOUNT_ID: "../user" }])("asks nobody when a setting is missing or wrong", async (settings) => {
    const fetcher = answer({});
    expect(await readCloudflareBill(settings, MARCH, fetcher)).toEqual({ state: "off" });
    expect(fetcher).not.toHaveBeenCalled();
  });
  it.each([
    ["a refusal", { success: false, result: null }, 403],
    ["a failure with status 200", { success: false, result: null }, 200],
    ["another format", { success: true, result: [{ BilledCost: "12 secret dollars" }] }, 200],
    ["two currencies", { success: true, result: [charge("2027-03-01", "Workers AI", 1), charge("2027-03-01", "Workers AI", 1, { BillingCurrency: "EUR" })] }, 200],
  ])("isn't available after %s, and logs nothing of the answer", async (_, body, status) => {
    expect(await readCloudflareBill(env, MARCH, answer(body, status))).toEqual({ state: "unavailable" });
    expect(logged).toHaveBeenCalledOnce();
    expect(JSON.stringify(logged.mock.calls)).not.toMatch(/made-up|secret|0123456789abcdef/);
  });
});

describe("what the router counted", () => {
  const router = { url: "https://router.example/admin/keys", token: "made-up" };
  const row = (backend: string, model: string, est_usd: number, requests = 10, errors = 0) => ({ backend, model, est_usd, requests, errors });
  const report = (rows: unknown[], more = {}) => ({ source: "d1", since: "2026-01-01", rows, ...more });
  const off = { state: "off" } as const;
  const rowOf = (backend: string, name: string, kind: OwnerRow["kind"]): OwnerRow => ({ backend, id: name, name, handle: `${name}@example.com`, kind, active: true });
  const owners = [rowOf("anthropic:theirs", "Pat", "PARTNER"), rowOf("anthropic:mine", "Ana", "STAFF")];

  it("adds up each account by model, and asks for nothing by key or person", async () => {
    const fetcher = answer(report([row("anthropic:main", "code", 20, 40, 2), row("anthropic:main", "batch", 1), row("anthropic:made", "generate", 30)]));
    expect(await readRouterUse(router, off, [], MARCH, fetcher)).toEqual({
      state: "ok",
      total: 51,
      calls: 60,
      failed: 2,
      sampled: 0,
      since: null,
      allBackends: false,
      nothingKept: false,
      backends: [
        { id: "anthropic:made", name: "Claude account made", unit: "usd", owner: null, used: 30, calls: 10 },
        { id: "anthropic:main", name: "Main Claude account", unit: "usd", owner: null, used: 21, calls: 50 },
      ],
      accounts: [
        { id: "anthropic:made", name: "Claude account made", owner: null, cost: 30, calls: 10, models: [{ name: "Text", cost: 30, calls: 10 }] },
        { id: "anthropic:main", name: "Main Claude account", owner: null, cost: 21, calls: 50, models: [{ name: "Claude Code", cost: 20, calls: 40 }, { name: "Batches", cost: 1, calls: 10 }] },
      ],
    });
    expect(Object.fromEntries(new URL(String(fetcher.mock.calls[0]![0])).searchParams)).toEqual({ by: "backend,model", from: "2027-03-01", to: "2027-03-16", limit: "5000" });
  });
  it("says since when the router has it, when that's after the 1st", async () => {
    expect(await readRouterUse(router, off, [], FEBRUARY, answer(report([], { since: "2027-02-10" })))).toMatchObject({ state: "ok", since: "2027-02-10", nothingKept: false });
  });
  describe("one line for each backend", () => {
    const backend = (id: string, partner?: boolean, ready = true) => ({ id, name: null, ready, account: partner === undefined ? null : { partner } });
    const has = { state: "ok", uses: {}, backends: [backend("anthropic:main", false), backend("anthropic:theirs", true), backend("anthropic:mine", true), backend("anthropic:left", true), backend("anthropic:gone", false, false), backend("workers-ai"), backend("elevenlabs")] } as unknown as Backends;
    const speech = { ...row("elevenlabs", "speak", 0, 4), elevenlabs_credits: 812 };
    const lines = async (body: unknown, month = MARCH) => {
      const use = await readRouterUse(router, has, owners, month, answer(body));
      return use.state === "ok" ? use.backends.map(({ id, unit, owner, used, calls }) => [id, unit, owner && ownerText(owner), used, calls]) : use.state;
    };

    it("has all of them, CTP's first, with credits for ElevenLabs, and leaves the numbers of Anthropic to Anthropic", async () => {
      const rows = [row("anthropic:main", "code", 20, 40), row("anthropic:theirs", "code", 30), row("workers-ai", "generate", 1.5), row("workers-ai", "transcribe", 0.5), speech, row("", "generate", 0, 3, 3)];
      expect(await lines(report(rows))).toEqual([["anthropic:main", "usd", "CTP", 20, 40], ["workers-ai", "usd", "CTP", 2, 20], ["elevenlabs", "credits", "CTP", 812, 4], ["anthropic:mine", "usd", "Ana, CTP staff", 0, 0], ["anthropic:left", "usd", "Needs an owner", 0, 0], ["anthropic:theirs", "usd", "Pat, EPL partner", 30, 10]]);
      expect(await readRouterUse(router, has, owners, MARCH, answer(report(rows)))).toMatchObject({ total: 50, calls: 50, failed: 0, allBackends: true, accounts: [{ id: "anthropic:main" }, { id: "anthropic:theirs" }] });
    });
    it("says 0 for one that did nothing, and not for a month the router has nothing from", async () => {
      expect(await lines(report([]))).toEqual([["anthropic:main", "usd", "CTP", 0, 0], ["workers-ai", "usd", "CTP", 0, 0], ["elevenlabs", "credits", "CTP", 0, 0], ["anthropic:mine", "usd", "Ana, CTP staff", 0, 0], ["anthropic:left", "usd", "Needs an owner", 0, 0], ["anthropic:theirs", "usd", "Pat, EPL partner", 0, 0]]);
      for (const since of ["2027-03-02", null]) expect((await lines(report([], { since }), FEBRUARY) as unknown[][]).map((line) => line.slice(3))).toEqual(Array(6).fill([null, null]));
    });
    it("doesn't take credits that nobody reported for 0", async () => {
      expect(((await lines(report([row("elevenlabs", "speak", 0, 4)]))) as unknown[][])[2]).toEqual(["elevenlabs", "credits", "CTP", null, 4]);
    });
  });
  it("is off without a router", async () => expect(await readRouterUse(null, off, [], MARCH, answer({}))).toEqual({ state: "off" }));
  it.each([
    ["an answer of a router without the usage database", { rows: [] }, 200],
    ["a backend it doesn't know", report([row("elsewhere", "generate", 1)]), 200],
    ["a list that was cut off", report([], { more: true }), 200],
    ["an error", {}, 500],
  ])("isn't available after %s", async (_, body, status) => {
    expect(await readRouterUse(router, off, [], MARCH, answer(body, status))).toEqual({ state: "unavailable" });
    expect(logged).toHaveBeenCalledOnce();
  });
});

describe("who sees it", () => {
  const staff = (more: Partial<Who>): Who => ({ roles: ["STAFF"], staffRoles: [], extraPermissions: [], ...more });
  it("is for Admins, and for one person who got it", () => {
    expect(Object.entries(STAFF_ROLE_PERMISSIONS).filter(([, has]) => has.includes("billing.view")).map(([role]) => role)).toEqual(["ADMIN"]);
    expect(EXTRA_PERMISSIONS).toContain("billing.view");
    expect(can(staff({ extraPermissions: ["billing.view"] }), "billing.view")).toBe(true);
    expect(can(staff({ staffRoles: ["WEB_DEV"] }), "billing.view")).toBe(false);
    expect(can({ ...staff({ extraPermissions: ["billing.view"] }), roles: ["FELLOW"] }, "billing.view")).toBe(false);
  });
});
