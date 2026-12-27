import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { can, EXTRA_PERMISSIONS, STAFF_ROLE_PERMISSIONS, type Who } from "../permissions";
import { readAnthropicUse } from "./anthropic";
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

  it("adds up the days of the month by product, and says which days they are", async () => {
    const fetcher = answer({ success: true, result: [charge("2027-02-28", "Workers", 100), charge("2027-03-01", "Workers", 1.25), charge("2027-03-02", "Workers", 0.75), charge("2027-03-14", "Workers AI", 6), charge("2027-03-14", "", 1, { ServiceFamilyName: "Images" })] });
    expect(await readCloudflareBill(env, MARCH, fetcher)).toEqual({
      state: "ok",
      total: 9,
      currency: "USD",
      services: [{ name: "Workers AI", cost: 6 }, { name: "Workers", cost: 2 }, { name: "Images", cost: 1 }],
      covers: { from: "2027-03-01", to: "2027-03-14" },
      invoiceDay: 9,
    });
    const [address, options] = fetcher.mock.calls[0]!;
    expect(address).toBe("https://api.cloudflare.com/client/v4/accounts/0123456789abcdef0123456789abcdef/billable-usage?from=2027-02-01&to=2027-03-16");
    expect(address).not.toContain("made-up");
    expect(options).toMatchObject({ redirect: "manual", headers: { authorization: "Bearer made-up" } });
  });
  it("says that there's nothing yet, and not since when, without a charge", async () => {
    expect(await readCloudflareBill(env, MARCH, answer({ success: true, result: [] }))).toMatchObject({ state: "ok", total: 0, services: [], covers: null, invoiceDay: null });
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
    ["two currencies", { success: true, result: [charge("2027-03-01", "Workers", 1), charge("2027-03-01", "R2", 1, { BillingCurrency: "EUR" })] }, 200],
  ])("isn't available after %s, and logs nothing of the answer", async (_, body, status) => {
    expect(await readCloudflareBill(env, MARCH, answer(body, status))).toEqual({ state: "unavailable" });
    expect(logged).toHaveBeenCalledOnce();
    expect(JSON.stringify(logged.mock.calls)).not.toMatch(/made-up|secret|0123456789abcdef/);
  });
});

describe("what the calls to Anthropic cost", () => {
  const router = { url: "https://router.example/admin/keys", token: "made-up" };
  const row = (backend: string, model: string, est_usd: number, requests = 10, errors = 0) => ({ backend, model, est_usd, requests, errors });
  const report = (rows: unknown[], more = {}) => ({ source: "d1", since: "2026-01-01", rows, ...more });
  const off = { state: "off" } as const;

  it("adds up each account by model, and asks for nothing by key or person", async () => {
    const fetcher = answer(report([row("anthropic:main", "code", 20, 40, 2), row("anthropic:main", "batch", 1), row("anthropic:made", "generate", 30)]));
    expect(await readAnthropicUse(router, off, MARCH, fetcher)).toEqual({
      state: "ok",
      total: 51,
      calls: 60,
      failed: 2,
      sampled: 0,
      since: null,
      accounts: [
        { id: "anthropic:made", name: "Claude account made", partner: null, cost: 30, calls: 10, models: [{ name: "Text", cost: 30, calls: 10 }] },
        { id: "anthropic:main", name: "Main Claude account", partner: null, cost: 21, calls: 50, models: [{ name: "Claude Code", cost: 20, calls: 40 }, { name: "Batches", cost: 1, calls: 10 }] },
      ],
    });
    expect(Object.fromEntries(new URL(String(fetcher.mock.calls[0]![0])).searchParams)).toEqual({ backend: "anthropic", by: "backend,model", from: "2027-03-01", to: "2027-03-16", limit: "5000" });
  });
  it("says since when the router has it, when that's after the 1st", async () => {
    expect(await readAnthropicUse(router, off, FEBRUARY, answer(report([], { since: "2027-02-10" })))).toMatchObject({ state: "ok", since: "2027-02-10" });
  });
  it("is off without a router", async () => expect(await readAnthropicUse(null, off, MARCH, answer({}))).toEqual({ state: "off" }));
  it.each([
    ["an answer of a router without the usage database", { rows: [] }, 200],
    ["another provider's rows", report([row("workers-ai", "generate", 1)]), 200],
    ["a list that was cut off", report([], { more: true }), 200],
    ["an error", {}, 500],
  ])("isn't available after %s", async (_, body, status) => {
    expect(await readAnthropicUse(router, off, MARCH, answer(body, status))).toEqual({ state: "unavailable" });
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
