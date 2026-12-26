// Profile database behaviour against the local Postgres (DATABASE_URL). Every
// fixture has a per-run suffix and is removed in afterAll.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { rolesOf } from "../roles";
import { PrismaClient } from "../../generated/prisma-node/client";
import { Role } from "../../generated/prisma-node/enums";
import { createAdapter } from "../db";
import type { Db } from "../auth/store";
import { ensureProfile, findProfile, isPublicId, listDirectory, saveProfile } from "./service";
import { profileSchema, type ProfileInput } from "./validation";
import { type Viewer } from "./visibility";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) throw new Error("DATABASE_URL is required for the profile integration tests (see .env)");

const RUN = randomUUID().slice(0, 8);
const DOMAIN = "ctp-test.example";
const prisma = new PrismaClient({ adapter: createAdapter(DATABASE_URL) });
const db = prisma as unknown as Db;

const email = (name: string) => `${name}-${RUN}@${DOMAIN}`;
const named = (label: string) => `Profile ${label} ${RUN}`;

async function makeUser(label: string, role: Role, extra: { status?: "ACTIVE" | "SUSPENDED"; name?: string } = {}) {
  const user = await db.user.create({
    data: { name: extra.name ?? named(label), email: email(label), role, emailVerified: true, status: extra.status ?? "ACTIVE" },
  });
  const profile = await ensureProfile(db, { id: user.id, roles: [user.role] });
  return { user, profile };
}

function input(overrides: Partial<ProfileInput> = {}): ProfileInput {
  return profileSchema.parse({
    name: named("saved"),
    headline: "",
    bio: "",
    pronouns: "",
    location: "",
    websiteUrl: "",
    linkedinUrl: "",
    githubUrl: "",
    skills: [],
    visibility: "PLATFORM",
    ...overrides,
  });
}

afterAll(async () => {
  const users = await db.user.findMany({ where: { email: { endsWith: `-${RUN}@${DOMAIN}` } }, select: { id: true } });
  const ids = users.map((u) => u.id);
  await db.profile.deleteMany({ where: { userId: { in: ids } } });
  await db.auditLog.deleteMany({ where: { actorId: { in: ids } } });
  await db.user.deleteMany({ where: { id: { in: ids } } });
  await prisma.$disconnect();
});

describe("ensureProfile", () => {
  it("creates one profile per user with a random address, and returns the same row afterwards", async () => {
    const { user, profile } = await makeUser("first", Role.FELLOW);
    expect(profile.userId).toBe(user.id);
    expect(isPublicId(profile.publicId)).toBe(true);
    expect(profile.visibility).toBe("PLATFORM");
    const again = await ensureProfile(db, { id: user.id, roles: [Role.FELLOW] });
    expect(again).toMatchObject({ id: profile.id, publicId: profile.publicId });
    expect(await db.profile.count({ where: { userId: user.id } })).toBe(1);
  });

  it("starts guests as PRIVATE", async () => {
    const { profile } = await makeUser("guest", Role.GUEST);
    expect(profile.visibility).toBe("PRIVATE");
  });

  it("gives two people with one name addresses that say nothing about it", async () => {
    const [a, b] = [await makeUser("same-a", Role.FELLOW, { name: `Same ${RUN}` }), await makeUser("same-b", Role.FELLOW, { name: `Same ${RUN}` })];
    expect(a.profile.publicId).not.toBe(b.profile.publicId);
    for (const { user, profile } of [a, b]) for (const known of [user.id, profile.id]) expect(profile.publicId).not.toContain(known);
  });

  it("makes one profile when two requests of one person come at once", async () => {
    const user = await db.user.create({ data: { name: named("race"), email: email("race"), role: "FELLOW" } });
    const [one, two] = await Promise.all([1, 2].map(() => ensureProfile(db, { id: user.id, roles: rolesOf(user) })));
    expect(one!.id).toBe(two!.id);
  });
});

describe("findProfile", () => {
  it("finds someone by their address, and nothing by anything else", async () => {
    const { user, profile } = await makeUser("found", Role.FELLOW);
    expect((await findProfile(db, profile.publicId))?.userId).toBe(user.id);
    for (const other of [randomUUID(), profile.id, user.id, "maya-okafor", "", `${profile.publicId}x`]) expect(await findProfile(db, other)).toBeNull();
  });

  it("has only the badges they show", async () => {
    const { user, profile } = await makeUser("badges", Role.FELLOW);
    await db.badge.createMany({ data: [{ userId: user.id, kind: "TPM", shown: true }, { userId: user.id, kind: "DEVOPS", shown: false }] });
    expect((await findProfile(db, profile.publicId))?.user.badges.map(({ kind }) => kind)).toEqual(["TPM"]);
  });
});

describe("saveProfile", () => {
  it("saves the name, and their address stays the same", async () => {
    const { user, profile } = await makeUser("nameless", Role.GUEST, { name: "" });
    const name = named("Newly Named");
    expect(await saveProfile(db, { userId: user.id, values: input({ name }) })).toMatchObject({ ok: true, profile: { publicId: profile.publicId } });
    expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).name).toBe(name);
  });

  it("leaves the name alone when the save is refused", async () => {
    const { user } = await makeUser("kept-name", Role.FELLOW);
    const stale = await saveProfile(db, { userId: user.id, values: input({ name: "Someone Else" }), expectedUpdatedAt: new Date(0) });
    expect(stale).toMatchObject({ ok: false, reason: "stale" });
    expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).name).toBe(named("kept-name"));
  });

  it("saves every field, stores blanks as null and normalises skills", async () => {
    const { user } = await makeUser("saver", Role.FELLOW);
    const result = await saveProfile(db, {
      userId: user.id,
      values: input({
        headline: "Fellow",
        bio: "",
        websiteUrl: "https://example.com/saver",
        skills: ["React", "react", " SQL "],
        visibility: "PUBLIC",
      }),
    });
    expect(result.ok).toBe(true);
    const row = await db.profile.findUniqueOrThrow({ where: { userId: user.id } });
    expect(row.headline).toBe("Fellow");
    expect(row.bio).toBeNull();
    expect(row.websiteUrl).toBe("https://example.com/saver");
    expect(row.skills).toEqual(["React", "SQL"]);
    expect(row.visibility).toBe("PUBLIC");
  });

  it("refuses a save from a copy loaded before another change, and writes nothing", async () => {
    const { user, profile: loaded } = await makeUser("stale", Role.FELLOW);
    // Another tab saves first (no version sent), which changes the row.
    await saveProfile(db, { userId: user.id, values: input({ headline: "From the other tab" }) });
    // This tab still holds the version it loaded and tries to make the profile public.
    const result = await saveProfile(db, {
      userId: user.id,
      values: input({ headline: "Stale", visibility: "PUBLIC" }),
      expectedUpdatedAt: loaded.updatedAt,
    });
    expect(result).toMatchObject({ ok: false, reason: "stale" });
    const row = await db.profile.findUniqueOrThrow({ where: { userId: user.id } });
    expect(row.visibility).toBe("PLATFORM");
    expect(row.headline).toBe("From the other tab");
  });

  it("saves when the version matches, and returns the new version", async () => {
    const { user, profile: loaded } = await makeUser("current", Role.FELLOW);
    const result = await saveProfile(db, {
      userId: user.id,
      values: input({ headline: "Fresh", visibility: "PUBLIC" }),
      expectedUpdatedAt: loaded.updatedAt,
    });
    if (!result.ok) throw new Error("save refused");
    expect(result.profile.visibility).toBe("PUBLIC");
    const row = await db.profile.findUniqueOrThrow({ where: { userId: user.id } });
    expect(result.profile.updatedAt.getTime()).toBe(row.updatedAt.getTime());
  });
});

describe("directory query", () => {
  // One profile per visibility, a guest, staff, and a suspended user. Names carry
  // DIRQ so the search only sees these rows.
  const DIRQ = `Dirq${RUN}`;
  const dirq = (label: string) => `${DIRQ} ${label}`;
  const fixture = async (label: string, role: Role, visibility: "PUBLIC" | "PLATFORM" | "PRIVATE", status: "ACTIVE" | "SUSPENDED" = "ACTIVE") => {
    const made = await makeUser(`dirq-${label}`, role, { status, name: dirq(label) });
    await saveProfile(db, { userId: made.user.id, values: input({ name: made.user.name, visibility }) });
    return { id: made.user.id, role };
  };

  let fellowPlatform: { id: string; role: Role };
  let partnerPrivate: { id: string; role: Role };
  let guestPublic: { id: string; role: Role };
  let staff: { id: string; role: Role };

  beforeAll(async () => {
    await fixture("public", Role.MENTOR, "PUBLIC");
    fellowPlatform = await fixture("platform", Role.FELLOW, "PLATFORM");
    partnerPrivate = await fixture("private", Role.EPL_PARTNER, "PRIVATE");
    guestPublic = await fixture("guest", Role.GUEST, "PUBLIC");
    staff = await fixture("staff", Role.STAFF, "PRIVATE");
    await fixture("suspended", Role.FELLOW, "PUBLIC", "SUSPENDED");
  });

  const namesFor = async (viewer: Viewer, extra: { role?: Role; page?: number } = {}) => {
    const result = await listDirectory(db, viewer, { q: DIRQ, ...extra });
    return { names: result.rows.map(({ user }) => user.name).sort(), total: result.total, page: result.page, pageSize: result.pageSize };
  };

  it("shows a signed-out visitor only PUBLIC profiles from ACTIVE users", async () => {
    expect((await namesFor(null)).names).toEqual([dirq("public"), dirq("guest")].sort());
  });

  it("shows a guest only PUBLIC profiles", async () => {
    expect((await namesFor({ userId: guestPublic.id, roles: ["GUEST"] })).names).toEqual([dirq("public"), dirq("guest")].sort());
  });

  it("shows a platform member PLATFORM and PUBLIC profiles, not PRIVATE ones", async () => {
    expect((await namesFor({ userId: fellowPlatform.id, roles: ["FELLOW"] })).names).toEqual(
      [dirq("public"), dirq("platform"), dirq("guest")].sort(),
    );
  });

  it("shows the owner their own PRIVATE profile and nothing else PRIVATE", async () => {
    const result = (await namesFor({ userId: partnerPrivate.id, roles: ["EPL_PARTNER"] })).names;
    expect(result).toEqual([dirq("public"), dirq("platform"), dirq("guest"), dirq("private")].sort());
  });

  it("shows staff every ACTIVE profile, including PRIVATE ones", async () => {
    const result = (await namesFor({ userId: staff.id, roles: ["STAFF"] })).names;
    expect(result).toEqual([dirq("public"), dirq("platform"), dirq("private"), dirq("guest"), dirq("staff")].sort());
  });

  it("never lists suspended users, even to staff", async () => {
    expect((await namesFor({ userId: staff.id, roles: ["STAFF"] })).names).not.toContain(dirq("suspended"));
  });

  it("leaves out someone who has no name yet", async () => {
    const { user } = await makeUser("dirq-nameless", Role.GUEST, { name: "" });
    await db.profile.update({ where: { userId: user.id }, data: { visibility: "PUBLIC" } });
    const { rows } = await listDirectory(db, { userId: staff.id, roles: ["STAFF"] }, {});
    expect(rows.filter((row) => row.user.name === "")).toEqual([]);
    // Names sort first when they're blank, so page one would have had it.
    expect(rows.length).toBeGreaterThan(0);
  });

  it("searches names case-insensitively", async () => {
    const result = await listDirectory(db, { userId: fellowPlatform.id, roles: ["FELLOW"] }, { q: `DIRQ${RUN.toUpperCase()} PLATFORM` });
    expect(result.rows.map((r) => r.user.name)).toEqual([dirq("platform")]);
  });

  it("filters by role", async () => {
    const result = await namesFor({ userId: staff.id, roles: ["STAFF"] }, { role: "MENTOR" });
    expect(result.names).toEqual([dirq("public")]);
  });

  it("paginates with a total that counts every match", async () => {
    const page = await namesFor({ userId: staff.id, roles: ["STAFF"] }, { page: 1 });
    expect(page.total).toBe(5);
    expect(page.page).toBe(1);
    expect(page.pageSize).toBeGreaterThan(0);
  });
});
