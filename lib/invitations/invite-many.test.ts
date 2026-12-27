// A CSV upload, the emails staff choose to send, and the link in them, against
// the local Postgres and the real Better Auth handler. No email leaves the test.
// Fixtures carry a per-run suffix and are removed in afterAll.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { PrismaClient, type Prisma } from "../../generated/prisma-node/client";
import { Role } from "../../generated/prisma-node/enums";
import type { AuthConfig } from "../auth/config";
import { createAuth } from "../auth/create-auth";
import { AFTER_SIGN_IN } from "../auth/redirect";
import { createMemoryStore } from "../auth/rate-limit";
import type { Db } from "../auth/store";
import { createSignInPath } from "../auth/verification";
import { createAdapter } from "../db";
import { rolesOf } from "../roles";
import { MailerError, type MailMessage, type Mailer } from "../email";
import { importPeople } from "./import";
import { invitationForToken, invitationLink, readInvitationToken } from "./link";
import type { ImportInput } from "./schema";
import { emailInvitations } from "./send";
import { listEmailableInvitations, revokeInvitation } from "./service";
import { EVERY_STAFF_ACCESS } from "../permissions";
import { twoSemesters, withTracks } from "../dev-data/test-cohort";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) throw new Error("DATABASE_URL is required for the invitation integration tests (see .env)");

const BASE = "http://localhost:8787";
const RUN = randomUUID().slice(0, 8);
const DOMAIN = "ctp-test.example";
const prisma = new PrismaClient({ adapter: createAdapter(DATABASE_URL) });
const db = prisma as unknown as Db;

const config: AuthConfig = {
  secret: "test-secret-for-invitation-links-0123456789-abcdef",
  baseURL: BASE,
  github: null,
  bootstrapStaffLogins: [],
  mailer: { kind: "none" },
  devOutbox: false,
};

const email = (name: string) => `${name}-${RUN}@${DOMAIN}`;
let staffId = "";

const send = (emails: string[], change: Partial<ImportInput> = {}, actorId = staffId) =>
  importPeople(db, { actorId, now: new Date(), values: { emails, role: "MENTOR", cohortId: "", organizationId: "", expiresInDays: 14, seen: null, ...change } });

/** What the page does: asks what would happen, and then confirms that. */
async function upload(emails: string[], change: Partial<ImportInput> = {}) {
  const asked = await send(emails, change);
  return asked.ok ? send(emails, { ...change, seen: asked.seen }) : asked;
}

const invitationFor = (address: string) => db.invitation.findFirstOrThrow({ where: { email: address } });

/** A mailer that keeps what it is given, or fails for one address. */
function testMailer(fail?: { to: string; error: Error }) {
  const sent: MailMessage[] = [];
  const mailer: Mailer = {
    async send(message) {
      if (message.to === fail?.to) throw fail.error;
      sent.push(message);
    },
  };
  return { sent, mailer };
}

const sendTo = async (addresses: string[], mailer: Mailer) => {
  const ids: string[] = [];
  for (const address of addresses) ids.push((await invitationFor(address)).id);
  return { ids, result: await emailInvitations(db, { actorId: staffId, ids, mailer, config, now: new Date() }) };
};

beforeAll(async () => {
  staffId = (await db.user.create({ data: { name: `Import Staff ${RUN}`, email: email("staff"), role: Role.STAFF, staffAccess: { create: EVERY_STAFF_ACCESS }, emailVerified: true } })).id;
});

afterAll(async () => {
  const ours = { email: { endsWith: `-${RUN}@${DOMAIN}` } };
  const invitationIds = (await db.invitation.findMany({ where: ours, select: { id: true } })).map((row) => row.id);
  const userIds = (await db.user.findMany({ where: ours, select: { id: true } })).map((row) => row.id);
  await db.event.deleteMany({ where: { OR: [{ actorId: { in: userIds } }, { subjectId: { in: [...invitationIds, ...userIds] } }] } });
  await db.auditLog.deleteMany({ where: { OR: [{ targetId: { in: [...invitationIds, ...userIds] } }, { actorId: { in: userIds } }] } });
  await db.invitation.deleteMany({ where: { id: { in: invitationIds } } });
  await db.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.$disconnect();
});

const person = async (name: string, roles: Pick<Prisma.UserCreateInput, "role" | "extraRoles" | "status">) => (await db.user.create({ data: { name, email: email(name), emailVerified: true, ...roles } })).id;
const rolesNow = async (name: string) => rolesOf(await db.user.findUniqueOrThrow({ where: { email: email(name) } }));

describe("importPeople", () => {
  it("invites each new address once, with an audit row", async () => {
    await person("no-role", { role: null });
    await upload([email("waiting")], { role: "EPL_PARTNER" });
    const result = await upload([email("new"), email("new"), email("waiting"), email("no-role")]);
    expect(result).toEqual({
      ok: true,
      saved: true,
      seen: expect.any(String),
      rows: [
        { email: email("new"), will: "invite" },
        { email: email("waiting"), will: "nothing", why: "invited", roles: ["EPL_PARTNER"] },
        { email: email("no-role"), will: "invite" },
      ],
    });
    expect(await db.invitation.count({ where: { email: { in: [email("new"), email("waiting")] } } })).toBe(2);
    const invitation = await invitationFor(email("new"));
    expect(invitation).toMatchObject({ role: "MENTOR", invitedById: staffId, githubLogin: null });
    const audit = await db.auditLog.findMany({ where: { targetId: invitation.id } });
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ action: "invitation.created", actorId: staffId, metadata: { email: email("new"), role: "MENTOR", source: "csv" } });
  });

  it("adds the role to people who have an account, and says so first without saving it", async () => {
    const id = await person("alum", { role: Role.ALUMNI });
    await person("suspended", { role: Role.ALUMNI, status: "SUSPENDED" });
    await person("mentor", { role: Role.MENTOR });
    const names = ["alum", "suspended", "mentor"];

    const asked = await send(names.map(email));
    const rows = [
      { email: email("alum"), will: "add", name: "alum", roles: ["ALUMNI"], suspended: false, note: null },
      { email: email("suspended"), will: "add", name: "suspended", roles: ["ALUMNI"], suspended: true, note: null },
      { email: email("mentor"), will: "nothing", why: "has-role", name: "mentor", roles: ["MENTOR"] },
    ];
    expect(asked).toEqual({ ok: true, saved: false, rows, seen: expect.any(String) });
    expect(await rolesNow("alum")).toEqual(["ALUMNI"]);

    expect(await upload(names.map(email))).toEqual({ ok: true, saved: true, rows, seen: expect.any(String) });
    expect(await rolesNow("alum")).toEqual(["ALUMNI", "MENTOR"]);
    expect(await db.user.findUniqueOrThrow({ where: { email: email("suspended") } })).toMatchObject({ status: "SUSPENDED", extraRoles: ["MENTOR"] });
    expect(await db.invitation.count({ where: { email: { in: names.map(email) } } })).toBe(0);
    expect(await db.auditLog.findMany({ where: { targetId: id } })).toMatchObject([{ action: "user.roles_changed", actorId: staffId, metadata: { from: ["ALUMNI"], to: ["ALUMNI", "MENTOR"], source: "csv" } }]);
    // The same file again changes nothing.
    expect(await upload([email("alum")])).toMatchObject({ rows: [{ will: "nothing", why: "has-role" }] });
  });

  it("leaves out a partner who would become staff, because they'd have no way to sign in", async () => {
    await person("partner", { role: Role.EPL_PARTNER });
    expect(await upload([email("partner")], { role: "STAFF" })).toMatchObject({ rows: [{ will: "nothing", why: "cannot-combine", roles: ["EPL_PARTNER"] }] });
    expect(await rolesNow("partner")).toEqual(["EPL_PARTNER"]);
  });

  it("adds people to the cohort, and leaves the place somebody has in it", async () => {
    const cohort = await db.cohort.create({ data: { name: `Import ${RUN}`, ...twoSemesters(`import-${RUN}`) } });
    try {
      const [joins, fellow] = [await person("joins", { role: Role.MENTOR }), await person("was-fellow", { role: Role.FELLOW })];
      await db.cohortMembership.create({ data: { userId: fellow, cohortId: cohort.id, role: "FELLOW", ...withTracks(cohort.id, { SPRING: "WEB_DEV" }) } });
      const result = await upload([email("joins"), email("was-fellow")], { cohortId: cohort.id });
      expect(result).toMatchObject({ rows: [{ will: "place" }, { will: "add" }] });
      const places = await db.cohortMembership.findMany({ where: { cohortId: cohort.id }, select: { userId: true, role: true, tracks: { select: { track: true } } } });
      expect(Object.fromEntries(places.map(({ userId, role, tracks }) => [userId, [role, tracks[0]?.track ?? null]]))).toEqual({ [joins]: ["MENTOR", null], [fellow]: ["FELLOW", "WEB_DEV"] });
      expect(await db.auditLog.count({ where: { targetId: fellow, action: "user.placed" } })).toBe(0);
      expect(await db.auditLog.count({ where: { targetId: joins, action: "user.placed" } })).toBe(1);
    } finally {
      await db.cohort.delete({ where: { id: cohort.id } });
    }
  });

  it("saves nothing when anything would go differently than the page showed", async () => {
    const id = await person("was-staff", { role: Role.STAFF });
    const cohort = await db.cohort.create({ data: { name: `Seen ${RUN}`, ...twoSemesters(`seen-${RUN}`) } });
    try {
      // It said that they are staff already. Then someone took that away.
      const change = { role: "STAFF" as const, cohortId: cohort.id };
      const asked = await send([email("was-staff")], change);
      if (!asked.ok) throw new Error("no preview");
      expect(asked.rows).toMatchObject([{ will: "place" }]);
      await db.user.update({ where: { id }, data: { role: "MENTOR" } });
      expect(await send([email("was-staff")], { ...change, seen: asked.seen })).toMatchObject({ ok: false, status: 409 });
      expect(await rolesNow("was-staff")).toEqual(["MENTOR"]);
      expect(await db.cohortMembership.count({ where: { cohortId: cohort.id } })).toBe(0);
    } finally {
      await db.cohort.delete({ where: { id: cohort.id } });
    }

    // It said that their invitation stays. Then that one was taken back.
    await upload([email("taken-back")], { role: "ALUMNI" });
    const asked = await send([email("taken-back")]);
    if (!asked.ok) throw new Error("no preview");
    await revokeInvitation(db, { actorId: staffId, invitationId: (await invitationFor(email("taken-back"))).id, now: new Date() });
    expect(await send([email("taken-back")], { seen: asked.seen })).toMatchObject({ ok: false, status: 409 });
    // Another role than the one it was about.
    const fresh = await send([email("other-role")]);
    if (!fresh.ok) throw new Error("no preview");
    expect(await send([email("other-role")], { role: "STAFF", seen: fresh.seen })).toMatchObject({ ok: false, status: 409 });
    expect(await db.invitation.count({ where: { email: { in: [email("taken-back"), email("other-role")] } } })).toBe(1);
  });

  it("saves nothing for someone who isn't staff anymore", async () => {
    const actorId = await person("not-staff", { role: Role.MENTOR });
    expect(await send([email("by-nobody")], { seen: "" }, actorId)).toMatchObject({ ok: false, status: 403 });
    expect(await db.invitation.count({ where: { email: email("by-nobody") } })).toBe(0);
  });

  it("invites someone once when the same file is uploaded twice at the same moment", async () => {
    const asked = await send([email("twice")]);
    if (!asked.ok) throw new Error("no preview");
    const results = await Promise.all([1, 2].map(() => send([email("twice")], { seen: asked.seen })));
    expect(results.map((result) => (result.ok ? result.rows[0]!.will : "failed")).sort()).toEqual(["failed", "invite"]);
    expect(await db.invitation.count({ where: { email: email("twice") } })).toBe(1);
  });

  it("invites nobody when the cohort isn't there", async () => {
    expect(await upload([email("no-cohort")], { cohortId: "does-not-exist" })).toEqual({ ok: false, status: 400, message: "Choose a cohort from the list." });
    expect(await db.invitation.count({ where: { email: email("no-cohort") } })).toBe(0);
  });
});

describe("emailInvitations", () => {
  it("sends only to the chosen ones: a mentor's own link, and the sign-in page for a fellow", async () => {
    await upload([email("chosen"), email("not-chosen")]);
    await upload([email("fellow")], { role: "FELLOW" });
    const { sent, mailer } = testMailer();
    const { ids, result } = await sendTo([email("chosen"), email("fellow")], mailer);
    expect(result).toEqual({ sent: ids, failed: [], stopped: null });
    expect(sent.map((message) => message.to)).toEqual([email("chosen"), email("fellow")]);
    expect(sent[0]!.text).toContain(invitationLink(config, ids[0]!));
    expect(sent[1]!.text).not.toContain("/invite?");
    expect(sent[1]!.text).toContain("GitHub");

    const listed = await listEmailableInvitations(db, new Date());
    const emailedAt = (address: string) => listed.find((row) => row.email === address)?.emailedAt;
    expect(emailedAt(email("chosen"))).toBeInstanceOf(Date);
    expect(emailedAt(email("not-chosen"))).toBeNull();
  });

  it("skips an address that can't get email or an invitation that ended, and stops when the daily limit is reached", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const addresses = [email("bad-box"), email("ended"), email("fine")];
    await upload(addresses);
    await revokeInvitation(db, { actorId: staffId, invitationId: (await invitationFor(email("ended"))).id, now: new Date() });

    const bounced = await sendTo(addresses, testMailer({ to: email("bad-box"), error: new MailerError("undeliverable", "E_DELIVERY_FAILED") }).mailer);
    expect(bounced.result.sent).toEqual([bounced.ids[2]]);
    expect(bounced.result.failed.map((row) => row.id)).toEqual([bounced.ids[0], bounced.ids[1]]);

    const limited = await sendTo(addresses, testMailer({ to: email("bad-box"), error: new MailerError("daily_limit", "E_DAILY_LIMIT_EXCEEDED") }).mailer);
    expect(limited.result).toMatchObject({ sent: [], failed: [], stopped: expect.stringMatching(/tomorrow/) });
    expect(JSON.stringify(log.mock.calls)).not.toContain(DOMAIN);
    log.mockRestore();
  });
});

describe("someone who already has an account", () => {
  it("isn't listed or emailed, and a link for them doesn't work, however they got the invitation", async () => {
    const address = email("has-both");
    await db.user.create({ data: { name: "", email: address, role: Role.MENTOR, emailVerified: true } });
    const invitation = await db.invitation.create({
      data: { email: address, role: Role.ALUMNI, invitedById: staffId, expiresAt: new Date(Date.now() + 86_400_000) },
    });
    const { sent, mailer } = testMailer();
    const { result } = await sendTo([address], mailer);
    expect(result).toMatchObject({ sent: [], failed: [{ id: invitation.id, message: expect.stringMatching(/already has an account/) }] });
    expect(sent).toEqual([]);
    expect((await listEmailableInvitations(db, new Date())).some((row) => row.email === address)).toBe(false);
    const token = invitationLink(config, invitation.id).split("/invite?link=")[1]!;
    expect(await invitationForToken(db, config.secret, token, new Date())).toBeNull();
  });
});

describe("an email whose audit row can't be saved", () => {
  it("still counts as sent, and stops there", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await upload([email("no-audit"), email("no-audit-next")]);
    const ids = [(await invitationFor(email("no-audit"))).id, (await invitationFor(email("no-audit-next"))).id];
    const noAudit = new Proxy(db, {
      get: (target, prop) => (prop === "auditLog" ? { create: () => Promise.reject(new Error("down")) } : Reflect.get(target, prop)),
    }) as unknown as Db;
    const { sent, mailer } = testMailer();
    const result = await emailInvitations(noAudit, { actorId: staffId, ids, mailer, config, now: new Date() });
    expect(result).toMatchObject({ sent: [ids[0]], failed: [], stopped: expect.stringMatching(/couldn't save/) });
    expect(sent).toHaveLength(1);
    log.mockRestore();
  });
});

describe("the link in the email", () => {
  const tokenOf = (id: string) => invitationLink(config, id).split("/invite?link=")[1]!;
  const auth = createAuth({ db, config, kv: createMemoryStore(), mailer: testMailer().mailer });
  const open = (path: string) => auth.handler(new Request(`${BASE}${path}`));

  /** What the button on the link's page does (POST /api/invite). */
  async function press(token: string) {
    const invitation = await invitationForToken(db, config.secret, token, new Date());
    if (!invitation) throw new Error("the link has ended");
    return createSignInPath((await auth.$context).internalAdapter, invitation, new Date());
  }

  /** Staff can invite someone again one at a time, so two can be open at once. */
  async function invitedTwice(name: string) {
    const address = email(name);
    const invite = (role: Role, createdAt: Date) =>
      db.invitation.create({ data: { email: address, role, createdAt, invitedById: staffId, expiresAt: new Date(Date.now() + 86_400_000) } });
    return { address, older: await invite(Role.MENTOR, new Date(Date.now() - 60_000)), newer: await invite(Role.ALUMNI, new Date()) };
  }

  it("signs the person in with their role, and then has ended", async () => {
    const address = email("link");
    await upload([address]);
    const token = tokenOf((await invitationFor(address)).id);
    const response = await open(await press(token));
    expect(response.status).toBe(302);
    expect(new URL(response.headers.get("location") ?? "", BASE).pathname).toBe(AFTER_SIGN_IN);
    expect(response.headers.get("set-cookie")).toContain("better-auth.session_token");
    expect(await db.user.findUniqueOrThrow({ where: { email: address } })).toMatchObject({ role: "MENTOR", emailVerified: true });
    expect(await invitationForToken(db, config.secret, token, new Date())).toBeNull();
  });

  it("uses the invitation it was made for, not an older one for the same person", async () => {
    const { address, older, newer } = await invitedTwice("two-links");
    expect((await open(await press(tokenOf(newer.id)))).headers.get("set-cookie")).toContain("better-auth.session_token");
    expect((await db.user.findUniqueOrThrow({ where: { email: address } })).role).toBe("ALUMNI");
    expect((await db.invitation.findUniqueOrThrow({ where: { id: newer.id } })).acceptedAt).toBeInstanceOf(Date);
    expect((await db.invitation.findUniqueOrThrow({ where: { id: older.id } })).acceptedAt).toBeNull();
  });

  it("doesn't fall back on another invitation when its own is revoked after the button was pressed", async () => {
    const { address, older, newer } = await invitedTwice("revoked-mid-way");
    const path = await press(tokenOf(newer.id));
    await revokeInvitation(db, { actorId: staffId, invitationId: newer.id, now: new Date() });
    const response = await open(path);
    expect(new URL(response.headers.get("location") ?? "", BASE).searchParams.get("error")).toBe("sign_in_not_invited");
    expect(await db.user.findUnique({ where: { email: address } })).toBeNull();
    // The other link still works.
    expect((await open(await press(tokenOf(older.id)))).headers.get("set-cookie")).toContain("better-auth.session_token");
  });

  it("is refused when it was changed, made with another secret, revoked, past its end, or for a role that uses GitHub", async () => {
    await upload([email("link-a"), email("link-b")]);
    await upload([email("link-fellow")], { role: "FELLOW" });
    const [a, b, fellow] = [await invitationFor(email("link-a")), await invitationFor(email("link-b")), await invitationFor(email("link-fellow"))];
    const read = (token: string, now = new Date()) => invitationForToken(db, config.secret, token, now);

    expect(readInvitationToken(config.secret, tokenOf(a.id).replace(a.id, b.id))).toBeNull();
    expect(readInvitationToken("another-secret", tokenOf(a.id))).toBeNull();
    for (const token of ["", "-", "gate-nothing", a.id]) expect(readInvitationToken(config.secret, token)).toBeNull();
    expect(await read(tokenOf(a.id), new Date(a.expiresAt.getTime() + 1000))).toBeNull();
    expect(await read(tokenOf(fellow.id))).toBeNull();
    await revokeInvitation(db, { actorId: staffId, invitationId: b.id, now: new Date() });
    expect(await read(tokenOf(b.id))).toBeNull();
    expect(await read(tokenOf(a.id))).toEqual({ id: a.id, email: email("link-a") });
  });
});
