// What an EPL partner sees of the account they own, and what never leaves the server, against the local
// Postgres (DATABASE_URL). Fixtures have a per-run suffix and are removed in afterAll.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { PrismaClient } from "../../generated/prisma-node/client";
import type { Db } from "../auth/store";
import { createAdapter } from "../db";
import type { Backends } from "./backends";
import type { CodeUse } from "./code-use";
import { writeAudit, type AuditWrite } from "../admin/write-audit";
import type { ChangeKind } from "./account-changes";
import { endOwners } from "./owner-rows";
import { loadOwnKeys } from "./own-keys";
import { loadBackendNotices, loadPartnerPage, type PartnerPart } from "./partner-account";
import { isTeamOffCohort } from "../cohorts/partners";
import { linkKey } from "./router-keys";
import { readBackends, toBackends } from "./router-backends";
import { inSemester, twoSemesters } from "../dev-data/test-cohort";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) throw new Error("DATABASE_URL is required for the partner tests (see .env)");

const RUN = randomUUID().slice(0, 8);
const MINE = `anthropic:m${RUN}`;
const THEIRS = `anthropic:t${RUN}`;
const CTP = `anthropic:c${RUN}`;
const key = (name: string) => `${name}-${RUN}`;
const now = new Date("2027-03-19T12:00:00Z");
const day = (date: string) => new Date(`${date}T12:00:00Z`);
const prisma = new PrismaClient({ adapter: createAdapter(DATABASE_URL) });
const db = prisma as unknown as Db;
const people: Record<string, string> = {};
const cohorts: Record<string, string> = {};

const router = { url: "https://router.example/admin/keys", token: "made-up-token" };
const account = (id: string, partner: boolean, keys: string[], more: object = {}) => ({ id, name: null, unit: "usd", ready: true, uses: [], limit: null, owner_limit: null, holds: null, warn: 80, used: 0, runs_out: null, keys_total: 0, with_failover: null, checked: false, over: 0, percent: null, near: false, only_with_failover: false, partner, keys, failover: null, failover_max: null, failover_ready: false, ...more });
const MINE_KEYS = ["ana", "ana2", "ben", "ta", "loose", "ended", "off"].map(key);
const backendsAnswer = (partner = true) => ({
  backends: [
    account(MINE, partner, MINE_KEYS, { name: "Example partner", limit: 60, owner_limit: 40, holds: 40, used: 31.25, runs_out: "2027-03-27T12:00:00.000Z", keys_total: 777.77, over: 737.77, with_failover: 40, checked: true }),
    account(THEIRS, true, [key("cy")], { name: "Another partner" }),
    account(CTP, false, [], { name: "Not a partner's" }),
  ],
  uses: { claude: "anthropic:main", claude_code: "anthropic:main", batch: "anthropic:main" },
});
/** One person's spending, which must never be in anything a partner gets. */
const row = (id: string, more: object = {}) => ({ id: key(id), name: `label-${id}`, used: 13.57, limit: 24.68, ...more });
const use: CodeUse = { state: "ok", keys: [row("ana"), row("ben"), row("ta"), row("loose"), row("ended", { expires: "2027-03-10T04:00:00Z" }), row("off", { state: "off" })], models: [row("ana2"), row("cy")] };

type Use = [day: string, id: string, usd: number];
/** Five fellows in both months. Fay and Gus were removed in March, and Di in February. */
const MARCH: Use[] = [["2027-03-01", "ana", 9.13], ["2027-03-02", "ana2", 1.01], ["2027-03-02", "ben", 2.22], ["2027-03-05", "ended", 3.33], ["2027-03-06", "gus", 4.44], ["2027-03-07", "fay", 5.55], ["2027-03-08", "ta", 0.77]];
const FEBRUARY: Use[] = [["2027-02-10", "ana", 40.4], ["2027-02-10", "ben", 1], ["2027-02-11", "ended", 1], ["2027-02-12", "off", 1], ["2027-02-20", "fay", 0.2]];
const asked: URL[] = [];
/** The router, with the accounts and the usage reports. */
const served = ({ march = MARCH, partner = true, usage = true, counted = true }: { march?: Use[]; partner?: boolean; usage?: boolean; /** The report has the tokens. */ counted?: boolean } = {}) =>
  vi.fn<typeof fetch>(async (address) => {
    const url = new URL(String(address));
    if (url.pathname === "/admin/backends") return Response.json(backendsAnswer(partner));
    asked.push(url);
    const [from, to] = [url.searchParams.get("from")!, url.searchParams.get("to")!];
    const rows = [...march, ...FEBRUARY].filter(([day]) => day >= from && day <= to);
    if (!usage) return new Response("{}", { status: 503 });
    return Response.json({ source: "d1", since: "2027-02-01", total: { est_usd: rows.reduce((sum, [, , usd]) => sum + usd, 0), ...(counted ? { tokens_in: rows.reduce((sum, [, , usd]) => sum + usd * 1_234_567, 0), tokens_out: rows.length * 123_456 } : {}) }, rows: rows.map(([day, id, est_usd]) => ({ day, key: `label-${id}`, key_id: key(id), requests: 3, est_usd })) });
  });
/** All of the pages about the account as one. Each says the same about who gets in. */
const load = async (who: string, picked?: string, fetcher: typeof fetch = served(), at = now) => {
  const open = <Part extends PartnerPart>(part: Part) => loadPartnerPage(db, { userId: people[who]!, account: picked, part }, { router, usage: router, use: async () => use, now: at, fetcher });
  const [first, fellows, months, changes] = [await open("account"), await open("fellows"), await open("months"), await open("changes")];
  if (first.state === "ok" && fellows.state === "ok" && months.state === "ok" && changes.state === "ok") return { ...first, account: { ...first.account, ...fellows.account, ...months.account, ...changes.account } };
  expect([fellows, months, changes]).toEqual([first, first, first]);
  return first as Exclude<typeof first, { state: "ok" }>;
};
const loadMine = async (who = "pat", picked?: string, fetcher?: typeof fetch, at?: Date) => {
  const page = await load(who, picked, fetcher, at);
  if (page.state !== "ok") throw new Error(page.state);
  return page;
};
const forgetShares = () => db.backendShare.deleteMany({ where: { backend: { in: [MINE, THEIRS] } } });

beforeAll(async () => {
  for (const [name, role] of [["pat", "EPL_PARTNER"], ["quinn", "EPL_PARTNER"], ["new", "EPL_PARTNER"], ["late", "EPL_PARTNER"], ["staff", "STAFF"], ["ta", "ALUMNI"], ["ana", "FELLOW"], ["ben", "FELLOW"], ["cy", "FELLOW"], ["di", "FELLOW"], ["ed", "FELLOW"], ["fay", "FELLOW"], ["gus", "FELLOW"], ["gone", "FELLOW"]] as const) people[name] = (await db.user.create({ data: { name: `${name} ${RUN}`, email: `${name}-${RUN}@ctp-test.example`, role, status: name === "gone" ? "CLOSED" : "ACTIVE" } })).id;
  await db.routerKey.createMany({ data: [["ana", "ana"], ["ana2", "ana"], ["ben", "ben"], ["ta", "ta"], ["ended", "ed"], ["off", "di"], ["cy", "cy"]].map(([id, who]) => ({ routerId: key(id!), kind: id === "ana2" ? ("MODELS" as const) : ("CODE" as const), userId: people[who!]! })) });
  const row = (id: string, who: string | null, addedAt: string, removedAt?: string, more: object = {}) => ({ backend: MINE, routerId: key(id), userId: who && people[who]!, fellow: true, addedAt: day(addedAt), removedAt: removedAt ? day(removedAt) : null, ...more });
  await db.backendKey.createMany({
    data: [
      row("ana", "ana", "2027-02-01"),
      row("ana2", "ana", "2027-01-15"),
      row("ta", "ta", "2027-02-02", undefined, { fellow: false }),
      row("ended", "ed", "2027-02-03"),
      row("off", "di", "2027-02-04", "2027-02-20"),
      row("fay", "fay", "2027-01-05", "2027-03-07"),
      row("gus", "gus", "2027-01-06", "2027-03-08"),
      row("old", "gone", "2027-01-02", "2027-01-20"),
      row("cy", "cy", "2027-02-05", undefined, { backend: THEIRS }),
    ],
  });
  // Pat works with this cohort and with one that's over, Quinn with another.
  const cohort = async (slug: string, partners: string[], fellows: string[], endsOn: string | null = null) =>
    (cohorts[slug] = (await db.cohort.create({ data: { name: `${slug} ${RUN}`, ...twoSemesters(`${slug}-${RUN}`), endsOn: endsOn ? day(endsOn) : null, partners: { create: partners.map((who) => ({ userId: people[who]! })) }, memberships: { create: fellows.map((who) => ({ userId: people[who]!, role: "FELLOW" as const })) } } })).id);
  await cohort("here", ["pat", "late", "staff"], ["ana", "ben", "di", "ed", "fay", "gus"]);
  await cohort("there", ["quinn"], ["cy"]);
  await cohort("before", ["pat"], [], "2027-01-31");
  await db.backendOwner.createMany({ data: [{ backend: MINE, userId: people.pat! }, { backend: CTP, userId: people.pat! }, { backend: THEIRS, userId: people.quinn! }, { backend: MINE, userId: people.staff! }, { backend: MINE, userId: people.ana! }].map((row) => ({ ...row, createdAt: day("2026-12-01") })) });
});
beforeEach(async () => {
  asked.length = 0;
  vi.spyOn(console, "error").mockImplementation(() => {});
  await forgetShares();
});
afterAll(async () => {
  await forgetShares();
  await db.backendKey.deleteMany({ where: { backend: { in: [MINE, THEIRS] } } });
  await db.cohort.deleteMany({ where: { id: { in: Object.values(cohorts) } } });
  await db.user.deleteMany({ where: { id: { in: Object.values(people) } } });
  await prisma.$disconnect();
});

describe("who gets in", () => {
  it("is an owner, for their own accounts only", async () => {
    expect((await loadMine()).account.id).toBe(MINE);
    expect((await loadMine("quinn")).account.id).toBe(THEIRS);
    expect((await loadMine("pat", MINE)).accounts).toEqual([{ id: MINE, name: "Example partner" }]);
  });

  it("isn't anyone with another id in the address, which looks like an account that doesn't exist", async () => {
    for (const id of [THEIRS, CTP, "anthropic:main", "anthropic:nothing", "x"]) expect(await load("pat", id)).toEqual({ state: "not-theirs" });
    expect(await load("new")).toEqual({ state: "none" });
    expect(await load("new", MINE)).toEqual({ state: "not-theirs" });
  });

  it("isn't staff or a fellow, even with a row that says they own it", async () => {
    for (const who of ["staff", "ana"]) expect(await load(who)).toEqual({ state: "none" });
  });

  it("ends with the role, the account, or when it's CTP's", async () => {
    for (const change of [{ role: "ALUMNI" }, { status: "CLOSED" }, { status: "SUSPENDED" }] as const) {
      await db.user.update({ where: { id: people.pat! }, data: change });
      expect(await load("pat", MINE)).toEqual({ state: "not-theirs" });
      await db.user.update({ where: { id: people.pat! }, data: { role: "EPL_PARTNER", status: "ACTIVE" } });
    }
    expect(await load("pat", undefined, served({ partner: false }))).toEqual({ state: "none" });
    expect(asked).toEqual([]);
  });

  it("says when the router doesn't answer", async () => {
    const down = async () => new Response("{}", { status: 500 });
    for (const picked of [undefined, MINE]) expect(await load("pat", picked, down)).toEqual({ state: "unavailable" });
    expect(await load("pat", THEIRS, down)).toEqual({ state: "not-theirs" });
  });
});

describe("how much is used", () => {
  const share = async (fetcher?: typeof fetch, at?: Date) => (await loadMine("pat", undefined, fetcher, at)).account.share;

  it("is the share of the limit in steps of 10%, for the days that are over", async () => {
    // 26.45 of 40, and with today's it would be 100%.
    expect(await share(served({ march: [...MARCH, ["2027-03-19", "ana", 500]] }))).toEqual({ state: "ok", percent: 60 });
    const month = asked.find(({ searchParams }) => searchParams.get("from") === "2027-03-01")!;
    expect(Object.fromEntries(month.searchParams)).toMatchObject({ backend: MINE, by: "day,key", from: "2027-03-01", to: "2027-03-18" });
  });

  it.each([[0.5, 0], [3.99, 0], [4, 10], [39.9, 90], [40, 100], [4000, 100]])("rounds down: $%d of $40 is %d%%", async (spent, percent) => {
    const each: Use[] = ["ana", "ben", "ended", "gus", "fay"].map((id) => ["2027-03-05", id, spent / 5]);
    expect(await share(served({ march: each }))).toEqual({ state: "ok", percent });
  });

  it("stays the same all day, and moves the next day", async () => {
    expect(await share()).toEqual({ state: "ok", percent: 60 });
    const later: Use[] = [...MARCH, ["2027-03-19", "ana", 9]];
    expect(await share(served({ march: later }), new Date("2027-03-19T23:59:00Z"))).toEqual({ state: "ok", percent: 60 });
    expect(await share(served({ march: later }), new Date("2027-03-20T00:01:00Z"))).toEqual({ state: "ok", percent: 80 });
  });

  it("needs five fellows who used it that month, and two keys, a TA or a key without a day don't make another one", async () => {
    const without = (id: string) => served({ march: MARCH.filter(([, one]) => one !== id) });
    for (const id of ["fay", "gus", "ben"]) {
      await forgetShares();
      expect(await share(without(id))).toEqual({ state: "few" });
    }
    await forgetShares();
    // Free requests aren't use, and Fay was off the account by then.
    expect(await share(served({ march: MARCH.map(([day, id, usd]) => (id === "ben" ? [day, id, 0] : [day, id, usd])) }))).toEqual({ state: "few" });
    await forgetShares();
    expect(await share(served({ march: MARCH.map(([day, id, usd]) => (id === "fay" ? ["2027-03-09", id, usd] : [day, id, usd])) }))).toEqual({ state: "few" });
  });

  it("starts over with the month, and says so without a limit or an answer", async () => {
    expect(await share(undefined, new Date("2027-04-01T12:00:00Z"))).toEqual({ state: "few" });
    expect((await loadMine("quinn")).account.share).toEqual({ state: "no-limit" });
    expect(await share(served({ usage: false }))).toEqual({ state: "unavailable" });
    // That wasn't kept for the day.
    expect(await share()).toEqual({ state: "ok", percent: 60 });
  });

  it("is in rounded tokens for a month that's over, with the same five fellows", async () => {
    expect((await loadMine()).account.months).toEqual([{ month: "2027-02", state: "ok", tokensIn: 54_000_000, tokensOut: 1_000_000 }]);
    // Fay's key alone is missing in April's look at March.
    const april = new Date("2027-04-03T12:00:00Z");
    expect((await loadMine("pat", undefined, served({ march: MARCH.filter(([, id]) => id !== "fay") }), april)).account.months).toEqual([{ month: "2027-03", state: "few" }, { month: "2027-02", state: "ok", tokensIn: 54_000_000, tokensOut: 1_000_000 }]);
    // An older month can have only what it cost.
    expect((await loadMine("pat", undefined, served({ counted: false }))).account.months).toEqual([{ month: "2027-02", state: "no-tokens" }]);
    // From 100 million on there are two digits.
    const busy = served({ march: MARCH.map(([day, id, usd]) => [day, id, usd * 100]) });
    expect((await loadMine("pat", undefined, busy, april)).account.months![0]).toMatchObject({ month: "2027-03", tokensIn: 3_300_000_000, tokensOut: 1_000_000 });
    expect((await loadMine("pat", undefined, served({ usage: false }))).account.months).toBeNull();
  });
});

describe("what they see", () => {
  it("is the limits, and the fellows who use it now", async () => {
    const { account } = await loadMine();
    expect(account).toMatchObject({ name: "Example partner", ctpLimit: 60, ownLimit: 40, holds: 40, tooLow: true, others: 2 });
    // Two keys, one line. Ben's was set in the router itself, so there's no date. A key that's off or has ended isn't there.
    expect(account.fellows).toEqual([{ name: `ana ${RUN}`, since: "2027-01-15" }, { name: `ben ${RUN}`, since: null }]);
  });

  it("has the days fellows were added and removed, the newest first, without the TA or a name that's gone", async () => {
    expect((await loadMine()).account.changes.map(({ day, text }) => [day, text.replace(` ${RUN}`, "")])).toEqual([
      ["2027-03-09", "CTP removed ed"],
      ["2027-03-08", "CTP removed gus"],
      ["2027-03-07", "CTP removed fay"],
      ["2027-02-20", "CTP removed di"],
      ["2027-02-04", "CTP added di"],
      ["2027-02-03", "CTP added ed"],
      ["2027-02-01", "CTP added ana"],
      ["2027-01-20", "CTP removed someone whose account is gone"],
      ["2027-01-15", "CTP added ana"],
      ["2027-01-06", "CTP added gus"],
      ["2027-01-05", "CTP added fay"],
      ["2027-01-02", "CTP added someone whose account is gone"],
    ]);
  });

  it("starts when the owner was added", async () => {
    const as = async (added: string, at?: Date) => {
      await db.backendOwner.deleteMany({ where: { userId: people.late! } });
      await db.backendOwner.create({ data: { backend: MINE, userId: people.late!, createdAt: day(added) } });
      return (await loadMine("late", undefined, undefined, at)).account;
    };
    const events = ({ changes }: { changes: { day: string; text: string }[] }) => changes.map(({ day, text }) => `${day} ${text.replace(` ${RUN}`, "")}`);

    // Di was removed on the 20th of February. Fay and Gus were still there after that.
    const march = await as("2027-02-25");
    expect(events(march)).toEqual(["2027-03-09 CTP removed ed", "2027-03-08 CTP removed gus", "2027-03-07 CTP removed fay"]);
    expect(march.months).toEqual([]);
    expect(asked.some(({ searchParams }) => searchParams.get("from")! < "2027-03-01")).toBe(false);

    // By the 10th they were all gone, and Ed's key had ended.
    const late = await as("2027-03-10");
    expect(events(late)).toEqual([]);
    for (const name of ["di", "ed", "fay", "gus"]) expect(JSON.stringify(late)).not.toContain(`${name} ${RUN}`);
    expect(late.fellows).toEqual((await loadMine()).account.fellows);

    // A month counts from its first day on.
    const april = new Date("2027-04-03T12:00:00Z");
    expect((await as("2027-03-01", april)).months!.map(({ month }) => month)).toEqual(["2027-03"]);
    expect((await as("2027-03-02", april)).months).toEqual([]);
  });

  it("never has an exact amount of this month, what one fellow spends or could spend, a time, an email, a key, an id, or another account", async () => {
    const page = await loadMine();
    const text = JSON.stringify(page);
    const amounts = [...MARCH, ...FEBRUARY].map(([, , usd]) => usd).filter((usd) => !Number.isInteger(usd));
    // The account's own sums, a key's amounts, and what all keys add up to.
    for (const secret of ["31.25", "26.45", "43.6", "13.57", "24.68", "777.77", "737.77", ...amounts, "03-27", "T12", "ctp-test.example", "label-", ...[...MINE_KEYS, key("old"), key("cy"), key("fay")].map((id) => `"${id}"`), ...Object.values(people), THEIRS, "Another partner", `ta ${RUN}`, `gone ${RUN}`, `cy ${RUN}`]) expect(text).not.toContain(String(secret));
    // Only these fields, so a new one has to be thought about here.
    expect(Object.keys(page.account).sort()).toEqual(["changes", "cohorts", "ctpLimit", "fellows", "holds", "id", "months", "name", "others", "ownLimit", "picked", "share", "teams", "tooLow"]);
    expect(Object.keys(page.account.share).sort()).toEqual(["percent", "state"]);
    for (const month of page.account.months!) expect(Object.keys(month).sort()).toEqual(["month", "state", "tokensIn", "tokensOut"]);
    for (const fellow of page.account.fellows) expect(Object.keys(fellow).sort()).toEqual(["name", "since"]);
    for (const change of page.account.changes) expect(Object.keys(change).sort()).toEqual(["day", "kind", "text"]);
  });
});

describe("each page", () => {
  it("has only its own part, and asks about the keys only when it's about them", async () => {
    const readUse = vi.fn(async () => use);
    const fields = async (part: PartnerPart) => {
      const page = await loadPartnerPage(db, { userId: people.pat!, part }, { router, usage: router, use: readUse, now, fetcher: served() });
      return page.state === "ok" ? Object.keys(page.account).filter((field) => field !== "id" && field !== "name").sort() : page.state;
    };
    expect(await fields("account")).toEqual(["ctpLimit", "holds", "ownLimit", "share", "tooLow"]);
    expect(await fields("months")).toEqual(["months"]);
    expect(readUse).not.toHaveBeenCalled();
    expect(await fields("fellows")).toEqual(["cohorts", "fellows", "others", "teams"]);
    expect(await fields("changes")).toEqual(["changes", "picked"]);
    expect(readUse).toHaveBeenCalledTimes(2);
  });
});

describe("the changes to the limits and the owners", () => {
  const ids: string[] = [];
  const write = async (at: string, entry: AuditWrite) => {
    const { id } = await writeAudit(db, entry);
    ids.push(id);
    await db.auditLog.update({ where: { id }, data: { createdAt: day(at) } });
  };
  const changes = async (kind?: ChangeKind, who = "pat") => {
    const page = await loadPartnerPage(db, { userId: people[who]!, part: "changes", changes: kind }, { router, usage: router, use: async () => use, now, fetcher: served() });
    if (page.state !== "ok") throw new Error(page.state);
    return page.account.changes.map(({ day, text }) => `${day} ${text}`.replaceAll(` ${RUN}`, ""));
  };
  afterAll(async () => {
    await db.auditLog.deleteMany({ where: { id: { in: ids } } });
  });

  it("are the ones of their account, without who did it on staff or what staff did besides", async () => {
    const mine = { targetType: "router_backend", targetId: MINE };
    const [staff, pat] = [people.staff!, people.pat!];
    await write("2026-11-01", { actorId: staff, action: "router_backend.changed", ...mine, metadata: { set: { limit: 11 } } });
    await write("2027-03-01", { actorId: staff, action: "router_backend.changed", ...mine, metadata: { set: { limit: 60, warn: 33, name: "Example partner" } } });
    await write("2027-03-02", { actorId: pat, action: "router_backend.owner_limit_changed", ...mine, metadata: { limit: 40 } });
    await write("2027-03-03", { actorId: people.late!, action: "router_backend.owner_limit_changed", ...mine, metadata: { limit: null } });
    await write("2027-03-04", { actorId: staff, action: "router_backend.owner_added", targetType: "user", targetId: people.late!, metadata: { backend: MINE } });
    await write("2027-03-05", { actorId: staff, action: "router_backend.changed", ...mine, metadata: { set: { warn: 44 } } });
    await write("2027-03-05", { actorId: staff, action: "router_backend.change_refused", ...mine, metadata: { set: { limit: 55 } } });
    await write("2027-03-05", { actorId: staff, action: "router_key.limits_changed", targetType: "router_key", targetId: key("ana"), metadata: { limits: { usd: 66 } } });
    await write("2027-03-05", { actorId: staff, action: "router_backend.changed", targetType: "router_backend", targetId: THEIRS, metadata: { set: { limit: 77, failover: MINE } } });
    await write("2027-03-05", { actorId: staff, action: "router_backend.owner_added", targetType: "user", targetId: people.new!, metadata: { backend: THEIRS } });
    await write("2027-03-06", { actorId: staff, action: "router_backend.owner_changed", ...mine, metadata: { from: "PARTNER", fromUsers: [people.quinn!], to: "PARTNER", toUsers: [pat], keys: 0 } });
    await write("2027-03-06", { actorId: staff, action: "router_backend.owner_changed", ...mine, metadata: { from: "PARTNER", fromUsers: [pat], to: "CTP", toUsers: [], keys: 0 } });

    const limits = ["2027-03-03 Late took away the owner's limit", "2027-03-02 You set the owner's limit to $40.00 a month", "2027-03-01 CTP set its limit to $60.00 a month"];
    expect(await changes("limits")).toEqual(limits);
    expect(await changes("owners")).toEqual(["2027-03-06 CTP made you the owner", "2027-03-04 CTP made late an owner"]);
    expect(await changes("name")).toEqual(["2027-03-01 CTP named the account Example partner"]);
    expect((await changes("fellows")).every((change) => / CTP (added|removed) /.test(change))).toBe(true);
    const all = await changes();
    expect(all).toEqual(expect.arrayContaining(limits));
    expect(all).toEqual([...all].sort((a, b) => b.slice(0, 10).localeCompare(a.slice(0, 10))));
    for (const hidden of ["staff", "quinn", "33", "44", "55", "66", "77", "$11"]) expect(all.join()).not.toContain(hidden);
    expect(await changes("limits", "quinn")).toEqual(["2027-03-05 CTP set its limit to $77.00 a month"]);
  });
});

describe("which fellows they see", () => {
  const names = async () => {
    const { account } = await loadMine();
    return { fellows: account.fellows.map(({ name }) => name.replace(` ${RUN}`, "")), history: [...new Set(account.changes.map(({ text }) => text.replace(` ${RUN}`, "").replace(/^CTP (added|removed) /, "")))].sort(), others: account.others, cohorts: account.cohorts, share: account.share };
  };
  const GONE = "someone whose account is gone";
  const move = (who: string, cohortId: string) => db.cohortMembership.updateMany({ where: { userId: people[who]! }, data: { cohortId } });
  const told = async (who: string) => (await loadBackendNotices(db, people[who]!, () => readBackends(router, served()), now)).partner;

  it("are the ones of their cohorts. Others still count, without a name", async () => {
    const before = await names();
    expect(before).toMatchObject({ fellows: ["ana", "ben"], others: 2, cohorts: [`here ${RUN}`] });
    await move("ana", cohorts.there!);
    expect(await names()).toEqual({ ...before, fellows: ["ben"], history: before.history.filter((name) => name !== "ana"), others: 3 });
    expect(await told("ana")).toEqual({ since: "2027-01-15", named: false });
    await move("ana", cohorts.here!);
  });

  it("are none once the cohort is over, or CTP takes the partner off it. The totals stay", async () => {
    const before = await names();
    await db.cohort.update({ where: { id: cohorts.here! }, data: { endsOn: day("2027-03-10") } });
    expect(await names()).toEqual({ fellows: [], history: [GONE], others: 4, cohorts: [], share: before.share });
    await db.cohort.update({ where: { id: cohorts.here! }, data: { endsOn: null } });
    await db.partnerCohort.delete({ where: { userId_cohortId: { userId: people.pat!, cohortId: cohorts.here! } } });
    expect(await names()).toMatchObject({ fellows: [], history: [GONE], cohorts: [] });
    await db.partnerCohort.create({ data: { userId: people.pat!, cohortId: cohorts.here! } });
    expect(await names()).toEqual(before);
  });
});

describe("a team's key", () => {
  const give = (name: string, slug: string) => db.team.create({ data: { ...inSemester(cohorts[slug]!), track: "WEB_DEV", name: `${name} ${RUN}` }, select: { id: true } });
  it("shows the team's name when it's of their cohort, and counts for no fellow", async () => {
    const [owls, foxes] = [await give("Owls", "here"), await give("Foxes", "there")];
    const { id } = (await db.routerKey.findUnique({ where: { routerId: key("ben") }, select: { id: true } }))!;
    const to = (teamId: string) => db.routerKey.update({ where: { id }, data: { userId: null, teamId, environment: "PRODUCTION", kind: "MODELS" } });
    const row = await db.backendKey.create({ data: { backend: MINE, routerId: key("ben"), teamId: owls.id, addedAt: day("2027-03-04") } });
    try {
      await to(owls.id);
      const { account } = await loadMine();
      expect(account.teams).toEqual([{ name: `Owls ${RUN}`, cohort: `here ${RUN}, Spring`, since: "2027-03-04" }]);
      expect(account.fellows.map(({ name }) => name)).toEqual([`ana ${RUN}`]);
      expect(account.changes).toContainEqual({ day: "2027-03-04", kind: "fellows", text: `CTP added the team Owls ${RUN}` });
      // Four fellows are left, and a team isn't the fifth.
      expect(account.share).toEqual({ state: "few" });
      await to(foxes.id);
      await db.backendKey.update({ where: { id: row.id }, data: { teamId: foxes.id } });
      const other = (await loadMine()).account;
      expect(other).toMatchObject({ teams: [], others: account.others + 1 });
      expect(JSON.stringify(other)).not.toMatch(/Owls|Foxes/);
    } finally {
      await db.backendKey.delete({ where: { id: row.id } });
      await db.routerKey.update({ where: { id }, data: { userId: people.ben!, teamId: null, environment: null, kind: "CODE" } });
    }
  });

  it("only gets a partner's account when the team is of one of their cohorts", async () => {
    const [owls, foxes] = [await give("Herons", "here"), await give("Wolves", "there")];
    expect(await isTeamOffCohort(db, MINE, owls.id, now)).toBe(false);
    expect(await isTeamOffCohort(db, MINE, foxes.id, now)).toBe(true);
    expect(await linkKey(db, { actorId: people.staff!, routerId: key("ana2"), kind: "MODELS", userId: null, team: { id: foxes.id, environment: "STAGING" } })).toMatchObject({ ok: false, status: 409, message: expect.stringContaining("this team isn't in one of their cohorts") });
  });
});

describe("what someone is told about the backend of their key", () => {
  const notices = (who: string, state?: Backends) => loadBackendNotices(db, people[who]!, async () => state ?? readBackends(router, served()), now);
  const NOTHING = { partner: null, staff: false, other: false };
  it("matches the partner's list", async () => {
    expect(await notices("ana")).toEqual({ ...NOTHING, partner: { since: "2027-01-15", named: true } });
    expect(await notices("ben")).toEqual({ ...NOTHING, partner: { since: null, named: true } });
    expect(await notices("cy")).toEqual({ ...NOTHING, partner: { since: "2027-02-05", named: true } });
    // Without a key of their own there's nothing to say, and neither for one that's off.
    for (const who of ["staff", "gone", "fay"]) expect(await notices(who)).toEqual(NOTHING);
    const { id } = await writeAudit(db, { actorId: people.staff!, action: "router_key.turned_off", targetType: "router_key", targetId: key("off"), metadata: {} });
    expect(await notices("di")).toEqual(NOTHING);
    await db.auditLog.delete({ where: { id } });
  });

  it("is for whoever has such a key, also when a partner never sees their name", async () => {
    expect(await notices("ta")).toEqual({ ...NOTHING, partner: { since: "2027-02-02", named: false } });
  });

  it("says when someone on staff owns the backend, and not to that person", async () => {
    const backends = { state: "ok", uses: {}, backends: [{ id: `staff:${RUN}`, account: { partner: true, keys: [key("ben"), key("mine")] } }] } as unknown as Backends;
    await db.backendOwner.create({ data: { backend: `staff:${RUN}`, userId: people.staff!, kind: "STAFF" } });
    await db.routerKey.create({ data: { routerId: key("mine"), kind: "CODE", userId: people.staff! } });
    try {
      expect(await notices("ben", backends)).toEqual({ ...NOTHING, staff: true });
      expect(await notices("staff", backends)).toEqual(NOTHING);
      expect(await notices("ana", backends)).toEqual(NOTHING);
    } finally {
      await db.routerKey.delete({ where: { routerId: key("mine") } });
      await db.backendOwner.deleteMany({ where: { backend: `staff:${RUN}` } });
    }
  });

  it("stays when the owner is suspended, loses the role or closes the account, until the key is on CTP's", async () => {
    const quinn = (data: object) => db.user.update({ where: { id: people.quinn! }, data });
    const row = await db.backendOwner.findFirstOrThrow({ where: { backend: THEIRS } });
    const { cy } = people;
    const keys = async () => (await loadOwnKeys(db, cy!, { readUse: async () => use, readBackends: () => readBackends(router, served()), readKeyUse: async () => null, canMake: true, canTurnOff: true }, now)).own.keys.map(({ owner }) => owner);
    try {
      for (const change of [{ status: "SUSPENDED" }, { role: "ALUMNI" }]) {
        await quinn(change);
        expect((await notices("cy")).partner).not.toBeNull();
        expect(await keys()).toEqual(["PARTNER"]);
        await quinn({ status: "ACTIVE", role: "EPL_PARTNER" });
      }
      await db.$transaction((tx) => endOwners(tx, people.staff!, { userId: { in: [people.quinn!] } }));
      expect(await notices("cy")).toEqual({ ...NOTHING, other: true });
      expect(await keys()).toEqual(["OTHER"]);
      // CTP's own backends have no owner here either.
      const ctps = toBackends({ ...backendsAnswer(), backends: [account(THEIRS, false, [key("cy")])] });
      expect(await notices("cy", ctps)).toEqual(NOTHING);
    } finally {
      await db.backendOwner.createMany({ data: [row], skipDuplicates: true });
      await db.auditLog.deleteMany({ where: { actorId: people.staff!, action: "router_backend.owner_removed" } });
    }
  });

  it("goes by our own record when the router doesn't answer, and never leaves out someone it knows of", async () => {
    expect(await notices("ana", { state: "unavailable" })).toEqual({ ...NOTHING, partner: { since: "2027-01-15", named: true } });
    for (const who of ["ben", "di"]) expect(await notices(who, { state: "unavailable" })).toEqual(NOTHING);
  });
});
