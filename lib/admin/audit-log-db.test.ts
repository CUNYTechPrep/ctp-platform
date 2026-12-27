// What staff read of the audit log, against the local Postgres. Fixtures carry a
// per-run suffix and are removed in afterAll.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { globSync, readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { PrismaClient } from "../../generated/prisma-node/client";
import type { Db } from "../auth/store";
import { createAdapter } from "../db";
import type { StaffRole, Who } from "../permissions";
import { AUDIT_PAGE_SIZE, loadAuditLog, toAuditFilters } from "./audit-log";
import { writeAudit, writeAudits, type AuditWrite } from "./write-audit";
import { twoSemesters, withTracks } from "../dev-data/test-cohort";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) throw new Error("DATABASE_URL is required for the audit log tests (see .env)");

const RUN = randomUUID().slice(0, 8);
const KEY = `key-${RUN}`;
const prisma = new PrismaClient({ adapter: createAdapter(DATABASE_URL) });
const db = prisma as unknown as Db;
const ids: Record<string, string> = {};
// Far ahead, so these are on days of their own.
const staff = (...staffRoles: StaffRole[]): Who => ({ roles: ["STAFF"], staffRoles, extraPermissions: [] });
const at = (time: string) => new Date(`2098-${time}`);

const read = (params: Record<string, string>) => loadAuditLog(db, staff("ADMIN"), toAuditFilters(params));
const idsOf = async (params: Record<string, string>) => (await read(params)).entries.map(({ id }) => id.replace(`${RUN}-`, ""));
const add = (id: string, action: string, createdAt: Date, more: object = {}) =>
  db.auditLog.create({ data: { id: `${RUN}-${id}`, actorId: ids.staff!, action, targetType: "user", targetId: ids.ana!, createdAt, ...more } });

beforeAll(async () => {
  for (const name of ["staff", "ana", "ben"]) ids[name] = (await db.user.create({ data: { name: `${name} ${RUN}`, email: `${name}-${RUN}@ctp-test.example`, emailVerified: true, githubLogin: `${name}-${RUN}` } })).id;
  await db.routerKey.create({ data: { routerId: KEY, kind: "CODE", userId: ids.ana! } });
  const invitation = await db.invitation.create({ data: { email: `new-${RUN}@ctp-test.example`, role: "FELLOW", invitedById: ids.staff!, expiresAt: at("12-31T00:00:00Z") } });
  // 11:30 PM on June 1 in New York, and half an hour later it's June 2 there.
  await add("late", "badge.given", at("06-02T03:30:00Z"), { metadata: { badge: "TPM" } });
  await add("next", "user.roles_changed", at("06-02T04:00:00Z"), { metadata: { from: ["FELLOW"], to: ["ALUMNI"] } });
  await add("invited", "invitation.created", at("06-03T12:00:00Z"), { targetType: "invitation", targetId: invitation.id });
  const key = { targetType: "router_key", targetId: KEY };
  await add("asked", "router_key.change_asked", at("06-04T12:00:00Z"), { ...key, metadata: { routerId: KEY, state: "paused" } });
  await add("came", "router_key.paused", at("06-04T12:00:01Z"), { ...key, metadata: { routerId: KEY, state: "paused", asked: `${RUN}-asked` } });
  await add("lost", "router_key.change_asked", at("06-04T12:00:02Z"), { ...key, metadata: { routerId: KEY, state: "off" } });
  await add("ben", "agent.run_stopped", at("06-05T12:00:00Z"), { actorId: null, targetId: ids.ben!, metadata: { prompt: "private" } });
  await add("gone", "user.roles_changed", at("06-05T12:00:01Z"), { actorId: null, targetId: `gone-${RUN}` });
});

afterAll(async () => {
  await db.auditLog.deleteMany({ where: { id: { startsWith: RUN } } });
  await db.invitation.deleteMany({ where: { email: { endsWith: `-${RUN}@ctp-test.example` } } });
  await db.user.deleteMany({ where: { email: { endsWith: `-${RUN}@ctp-test.example` } } });
  await prisma.$disconnect();
});

const ALL = { from: "2098-06-01", to: "2098-06-30" };

describe("the audit log", () => {
  it("finds what someone did and what was done to them, their invitations and their keys", async () => {
    expect(await idsOf({ ...ALL, person: `staff ${RUN}` })).toEqual(["lost", "came", "asked", "invited", "next", "late"]);
    expect(await idsOf({ ...ALL, person: `ANA-${RUN}` })).toEqual(["lost", "came", "asked", "next", "late"]);
    expect(await idsOf({ ...ALL, person: `new-${RUN}@` })).toEqual(["invited"]);
    expect(await read({ person: ids.ben! })).toMatchObject({ one: `ben ${RUN}`, entries: [{ id: `${RUN}-ben` }] });
    // An account that's gone is still there under its id.
    expect(await idsOf({ person: `gone-${RUN}` })).toEqual(["gone"]);
    expect(await idsOf({ person: `nobody-${RUN}` })).toEqual([]);
  });

  it("goes by the kind and by the day in New York", async () => {
    expect(await idsOf({ from: "2098-06-01", to: "2098-06-01" })).toEqual(["late"]);
    expect(await idsOf({ from: "2098-06-02", to: "2098-06-02" })).toEqual(["next"]);
    expect(await idsOf({ ...ALL, kind: "keys" })).toEqual(["lost", "came", "asked"]);
    expect(await idsOf({ ...ALL, kind: "other" })).toEqual(["ben"]);
    expect(toAuditFilters({ kind: "toString", from: "2098-02-31", to: "x", before: "x", person: ["  ana ", "b"] })).toEqual({ person: "ana", kind: null, area: "", from: "", to: "", before: "" });
  });

  it("says what came of what was asked, also when the answer isn't in the list", async () => {
    const outcomes = Object.fromEntries((await read({ ...ALL, kind: "keys" })).entries.map(({ id, outcome }) => [id.replace(`${RUN}-`, ""), outcome]));
    expect(outcomes).toEqual({ lost: "unknown", came: null, asked: "happened" });
  });

  it("shows no value of an action it doesn't know", async () => {
    expect(JSON.stringify(await read({ person: ids.ben! }))).not.toContain("private");
  });

  it("goes through every entry once, also when many have the same time", async () => {
    const createdAt = at("07-01T12:00:00Z");
    const many = Array.from({ length: AUDIT_PAGE_SIZE * 2 + 3 }, (_, index) => ({ id: `${RUN}-many-${index}`, action: "badge.given", targetType: "user", targetId: ids.ana!, createdAt }));
    await db.auditLog.createMany({ data: many });
    const seen: string[] = [];
    const sizes: number[] = [];
    let before: string | null = "";
    while (before !== null) {
      const page = await read({ from: "2098-07-01", to: "2098-07-01", before });
      seen.push(...page.entries.map(({ id }) => id));
      sizes.push(page.entries.length);
      before = page.older;
    }
    expect(sizes).toEqual([AUDIT_PAGE_SIZE, AUDIT_PAGE_SIZE, 3]);
    expect([...seen].sort()).toEqual(many.map(({ id }) => id).sort());
  });

  it("asks for more of the name when too many people match", async () => {
    await db.user.createMany({ data: Array.from({ length: 51 }, (_, index) => ({ name: `Crowd ${RUN}`, email: `crowd${index}-${RUN}@ctp-test.example` })) });
    expect(await read({ person: `Crowd ${RUN}` })).toMatchObject({ tooMany: true, entries: [] });
  });
});

describe("what each reader gets", () => {
  const ACCOUNT = `anthropic:a${RUN}`;
  const OTHER = `anthropic:b${RUN}`;
  const cohort: Record<string, string> = {};
  const day = { from: "2098-08-01", to: "2098-08-01" };
  const add = async (id: string, entry: Omit<AuditWrite, "actorId">) => {
    const made = await writeAudit(db, { actorId: ids.staff!, ...entry });
    await db.auditLog.update({ where: { id: made.id }, data: { id: `${RUN}-${id}`, createdAt: at("08-01T12:00:00Z") } });
  };
  const as = async (who: Who, params: Record<string, string> = {}) => {
    const page = await loadAuditLog(db, who, toAuditFilters({ ...day, ...params }));
    return { ...page, ids: page.entries.map(({ id }) => id.replace(`${RUN}-`, "")).sort() };
  };
  const user = (targetId: string) => ({ targetType: "user", targetId });

  beforeAll(async () => {
    for (const [name, email] of [["wes", "wes"], ["dia", "dia"], ["nora", "nora"], ["al", "hidden-address"]]) ids[name!] = (await db.user.create({ data: { name: `${name} ${RUN}`, email: `${email}-${RUN}@ctp-test.example`, role: name === "al" ? "ALUMNI" : "FELLOW" } })).id;
    const make = async (slug: string, fellows: [string, "WEB_DEV" | "DATA_SCIENCE" | null][], endsOn: Date | null = null) =>
      (cohort[slug] = (await db.cohort.create({ data: { name: `${slug} ${RUN}`, ...twoSemesters(`${slug}-${RUN}`), endsOn, memberships: { create: fellows.map(([who, track]) => ({ userId: ids[who]!, role: "FELLOW" as const, ...withTracks(`${slug}-${RUN}`, { SPRING: track }) })) } } })).id);
    await make("now", [["wes", "WEB_DEV"], ["dia", "DATA_SCIENCE"], ["nora", null]]);
    await make("over", [["al", "WEB_DEV"]], new Date("2020-01-01"));
    await db.routerKey.create({ data: { routerId: `wes-${RUN}`, kind: "CODE", userId: ids.wes! } });
    await db.backendKey.create({ data: { routerId: `wes-${RUN}`, backend: ACCOUNT, userId: ids.wes!, fellow: true } });
    for (const who of ["wes", "dia", "nora", "al"]) await add(`badge-${who}`, { action: "badge.given", ...user(ids[who]!), metadata: { badge: "TPM" } });
    await add("key", { action: "router_key.paused", targetType: "router_key", targetId: `wes-${RUN}`, metadata: { routerId: `wes-${RUN}`, state: "paused" } });
    await add("loose-key", { action: "router_key.paused", targetType: "router_key", targetId: `loose-${RUN}`, metadata: { state: "paused" } });
    await add("account", { action: "router_backend.changed", targetType: "router_backend", targetId: ACCOUNT, metadata: { set: { limit: 5 } } });
    await add("other", { action: "router_backend.changed", targetType: "router_backend", targetId: OTHER, metadata: { set: { failover: ACCOUNT } } });
    await add("moved", { action: "router_backend.key_changed", targetType: "router_key", targetId: `wes-${RUN}`, metadata: { routerId: `wes-${RUN}`, backend: OTHER } });
    await add("track", { action: "cohort.track_changed", ...user(ids.wes!), metadata: { cohortId: cohort.now!, from: "DATA_SCIENCE", to: "WEB_DEV" } });
    await add("left", { action: "cohort.member_removed", ...user(ids.al!), metadata: { cohortId: cohort.now!, track: "DATA_SCIENCE", role: "FELLOW" } });
    await add("partner", { action: "cohort.partner_added", ...user(ids.al!), metadata: { cohortId: cohort.over! } });
    await add("invite", { action: "invitation.created", targetType: "invitation", targetId: `gone-${RUN}`, metadata: { role: "FELLOW", email: `x-${RUN}@ctp-test.example` } });
    await add("mentor", { action: "invitation.created", targetType: "invitation", targetId: `gone2-${RUN}`, metadata: { role: "MENTOR" } });
    await add("homework", { action: "homework.published", targetType: "homework_item", targetId: `none-${RUN}` });
    await add("access", { action: "user.staff_access_changed", ...user(ids.wes!), metadata: { from: [], to: ["WEB_DEV"] } });
    await add("limits", { action: "router_limits.changed", targetType: "router_limits", targetId: "all" });
    await db.auditLog.create({ data: { id: `${RUN}-old`, action: "badge.given", ...user(ids.wes!), createdAt: at("08-01T12:00:00Z") } });
  });
  afterAll(async () => {
    await db.backendKey.deleteMany({ where: { routerId: `wes-${RUN}` } });
    await db.cohort.deleteMany({ where: { id: { in: Object.values(cohort) } } });
  });

  const WEB = ["badge-nora", "badge-wes", "homework", "key", "track"];
  const DATA = ["badge-dia", "badge-nora", "left", "track"];
  const COHORT = ["invite", "left", "partner", "track"];

  it("is everything for an Admin, and otherwise only what they look after", async () => {
    expect((await as(staff("ADMIN"))).ids).toHaveLength(18);
    expect((await as(staff("WEB_DEV"))).ids).toEqual(WEB);
    expect((await as(staff("DATA_SCIENCE"))).ids).toEqual(DATA);
    expect((await as(staff("COHORT_MANAGER"))).ids).toEqual(COHORT);
    expect((await as(staff("WEB_DEV", "COHORT_MANAGER"))).ids).toEqual([...new Set([...WEB, ...COHORT])].sort());
  });

  it("is nothing for a role without a part of it", async () => {
    for (const who of [staff(), staff("PROGRAM"), { ...staff("PROGRAM"), extraPermissions: ["audit.view" as const] }, { ...staff("ADMIN"), roles: ["FELLOW" as const] }]) expect(await as(who)).toMatchObject({ ids: [], areas: [], all: false });
  });

  it("filters by what they look after, and by nothing else", async () => {
    const areas = async (who: Who) => (await as(who)).areas.map(({ value }) => value);
    expect(await areas(staff("WEB_DEV"))).toEqual(["track:WEB_DEV"]);
    expect(await areas(staff("COHORT_MANAGER"))).toEqual(expect.arrayContaining(["cohorts", `cohort:${cohort.now}`]));
    expect((await areas(staff("COHORT_MANAGER"))).filter((value) => !value.startsWith("cohort"))).toEqual([]);
    expect(await areas(staff("ADMIN"))).toEqual(expect.arrayContaining(["track:WEB_DEV", "track:DATA_SCIENCE", "cohorts", `account:${ACCOUNT}`]));

    expect((await as(staff("ADMIN"), { area: "track:DATA_SCIENCE" })).ids).toEqual(DATA);
    expect((await as(staff("ADMIN"), { area: `account:${ACCOUNT}` })).ids).toEqual(["account", "key", "moved", "other"]);
    expect((await as(staff("ADMIN"), { area: `account:${OTHER}` })).ids).toEqual(["moved", "other"]);
    expect((await as(staff("COHORT_MANAGER"), { area: `cohort:${cohort.over}` })).ids).toEqual(["partner"]);
    // Someone else's address opens with their own list.
    expect(await as(staff("WEB_DEV"), { area: `account:${ACCOUNT}` })).toMatchObject({ ids: WEB, area: "" });
  });

  it("holds for a search, too, and only an Admin finds someone by email", async () => {
    expect((await as(staff("WEB_DEV"), { person: ids.wes! })).ids).toEqual(["badge-wes", "key", "track"]);
    expect(await as(staff("WEB_DEV"), { person: ids.dia! })).toMatchObject({ ids: [], one: null });
    expect((await as(staff("COHORT_MANAGER"), { person: `al ${RUN}` })).ids).toEqual(["left", "partner"]);
    expect((await as(staff("COHORT_MANAGER"), { person: `hidden-address-${RUN}` })).ids).toEqual([]);
    expect((await as(staff("ADMIN"), { person: `hidden-address-${RUN}` })).ids).toEqual(["badge-al", "left", "partner"]);
  });

  it("goes by what was true then", async () => {
    await db.semesterTrack.updateMany({ where: { membership: { userId: ids.wes! } }, data: { track: "DATA_SCIENCE" } });
    expect((await as(staff("WEB_DEV"))).ids).toEqual(WEB);
    await db.semesterTrack.updateMany({ where: { membership: { userId: ids.wes! } }, data: { track: "WEB_DEV" } });
  });

  it("writes many at once with what each is about", async () => {
    const made = await writeAudits(db, [ids.wes!, ids.dia!].map((id) => ({ action: "badge.given", ...user(id) })));
    const rows = await db.auditLog.findMany({ where: { id: { in: made.map(({ id }) => id) } }, orderBy: { targetId: "asc" }, select: { targetId: true, scopes: true } });
    expect(Object.fromEntries(rows.map(({ targetId, scopes }) => [targetId, scopes]))).toEqual({ [ids.wes!]: ["track:WEB_DEV"], [ids.dia!]: ["track:DATA_SCIENCE"] });
    await db.auditLog.deleteMany({ where: { id: { in: made.map(({ id }) => id) } } });
    expect(await writeAudits(db, [])).toEqual([]);
  });
});

it("is written in one place only, so every entry says what it's about", () => {
  const found = globSync(["app/**/*.{ts,tsx}", "lib/**/*.ts", "scripts/**/*.{ts,mjs}"]).filter((path) => !path.includes(".test.") && /auditLog\s*\.\s*(create|upsert|update)/.test(readFileSync(path, "utf8")));
  expect(found).toEqual(["lib/admin/write-audit.ts"]);
});
