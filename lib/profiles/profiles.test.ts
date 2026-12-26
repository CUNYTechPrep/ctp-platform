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
import { ensureProfile, listDirectory, saveProfile } from "./service";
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
  const profile = await ensureProfile(db, { id: user.id, name: user.name, roles: [user.role] });
  return { user, profile };
}

function input(overrides: Partial<ProfileInput> = {}): ProfileInput {
  return profileSchema.parse({
    name: named("saved"),
    slug: "placeholder-slug",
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
  it("creates one profile per user with a slug from the name, and returns the same row afterwards", async () => {
    const { user, profile } = await makeUser("first", Role.FELLOW);
    expect(profile.userId).toBe(user.id);
    expect(profile.slug).toBe(`profile-first-${RUN.toLowerCase()}`);
    expect(profile.visibility).toBe("PLATFORM");
    const again = await ensureProfile(db, { id: user.id, name: user.name, roles: [Role.FELLOW] });
    expect(again.id).toBe(profile.id);
    expect(await db.profile.count({ where: { userId: user.id } })).toBe(1);
  });

  it("starts guests as PRIVATE", async () => {
    const { profile } = await makeUser("guest", Role.GUEST);
    expect(profile.visibility).toBe("PRIVATE");
  });

  it("adds a numeric suffix when the slug is taken", async () => {
    const a = await db.user.create({ data: { name: `Collide ${RUN}`, email: email("collide-a"), role: "FELLOW" } });
    const b = await db.user.create({ data: { name: `Collide ${RUN}`, email: email("collide-b"), role: "FELLOW" } });
    const pa = await ensureProfile(db, { id: a.id, name: a.name, roles: [a.role] });
    const pb = await ensureProfile(db, { id: b.id, name: b.name, roles: [b.role] });
    expect(pa.slug).toBe(`collide-${RUN.toLowerCase()}`);
    expect(pb.slug).toBe(`collide-${RUN.toLowerCase()}-2`);
  });

  it("retries allocation when another user takes the slug between the lookup and the insert", async () => {
    // The loser's first slug lookup is served stale (as if the slug were free), so its
    // insert hits the unique constraint for a different user. It must allocate again.
    const holder = await db.user.create({ data: { name: `Racer ${RUN}`, email: email("race-holder"), role: "FELLOW" } });
    const holderProfile = await ensureProfile(db, { id: holder.id, name: holder.name, roles: [holder.role] });
    const loser = await db.user.create({ data: { name: `Racer ${RUN}`, email: email("race-loser"), role: "FELLOW" } });

    let served = false;
    const staleDb = {
      profile: {
        findUnique: (args: Parameters<typeof db.profile.findUnique>[0]) => {
          if (!served && args.where && "slug" in args.where && args.where.slug === holderProfile.slug) {
            served = true;
            return Promise.resolve(null);
          }
          return db.profile.findUnique(args);
        },
        create: (args: Parameters<typeof db.profile.create>[0]) => db.profile.create(args),
      },
    } as unknown as Db;

    const profile = await ensureProfile(staleDb, { id: loser.id, name: loser.name, roles: [loser.role] });
    expect(served).toBe(true);
    expect(profile.userId).toBe(loser.id);
    expect(profile.slug).toBe(`${holderProfile.slug}-2`);
    expect((await db.profile.findUniqueOrThrow({ where: { userId: holder.id } })).slug).toBe(holderProfile.slug);
  });

  it("gives someone with no name a random address, with nothing from their email in it", async () => {
    const user = await db.user.create({ data: { name: "", email: email("noname"), role: "GUEST" } });
    const profile = await ensureProfile(db, { ...user, roles: rolesOf(user) });
    expect(profile.slug).toMatch(/^member-[0-9a-f]{8}$/);
  });
});

describe("saveProfile", () => {
  it("saves the name, and their first one gives them an address with it", async () => {
    const { user, profile } = await makeUser("nameless", Role.GUEST, { name: "" });
    const name = named("Newly Named");
    const saved = await saveProfile(db, { userId: user.id, values: input({ slug: profile.slug, name }) });
    expect(saved).toMatchObject({ ok: true, profile: { slug: `profile-newly-named-${RUN}` } });
    expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).name).toBe(name);
    // A later name doesn't move them, because people may have the link.
    const again = await saveProfile(db, { userId: user.id, values: input({ slug: `profile-newly-named-${RUN}`, name: named("Other") }) });
    expect(again).toMatchObject({ ok: true, profile: { slug: `profile-newly-named-${RUN}` } });
  });

  it("leaves someone with a name at an address that looks random", async () => {
    const { user } = await makeUser("looks-random", Role.FELLOW);
    const slug = `member-${randomUUID().slice(0, 8)}`;
    const saved = await saveProfile(db, { userId: user.id, values: input({ slug }) });
    expect(saved).toMatchObject({ ok: true, profile: { slug } });
  });

  it("leaves the name alone when the save is refused", async () => {
    const { user, profile } = await makeUser("kept-name", Role.FELLOW);
    const stale = await saveProfile(db, { userId: user.id, values: input({ slug: profile.slug, name: "Someone Else" }), expectedUpdatedAt: new Date(0) });
    expect(stale).toMatchObject({ ok: false, reason: "stale" });
    expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).name).toBe(named("kept-name"));
  });

  it("saves every field, stores blanks as null and normalises skills", async () => {
    const { user } = await makeUser("saver", Role.FELLOW);
    const slug = `saver-${RUN.toLowerCase()}-new`;
    const result = await saveProfile(db, {
      userId: user.id,
      values: input({
        slug,
        headline: "Fellow",
        bio: "",
        websiteUrl: "https://example.com/saver",
        skills: ["React", "react", " SQL "],
        visibility: "PUBLIC",
      }),
    });
    expect(result.ok).toBe(true);
    const row = await db.profile.findUniqueOrThrow({ where: { userId: user.id } });
    expect(row.slug).toBe(slug);
    expect(row.headline).toBe("Fellow");
    expect(row.bio).toBeNull();
    expect(row.websiteUrl).toBe("https://example.com/saver");
    expect(row.skills).toEqual(["React", "SQL"]);
    expect(row.visibility).toBe("PUBLIC");
  });

  it("refuses a slug another profile already uses, with a message for the form", async () => {
    const { user: first, profile: firstProfile } = await makeUser("holder", Role.MENTOR);
    const { user: second } = await makeUser("challenger", Role.MENTOR);
    const result = await saveProfile(db, { userId: second.id, values: input({ slug: firstProfile.slug }) });
    expect(result).toMatchObject({ ok: false, field: "slug" });
    const unchanged = await db.profile.findUniqueOrThrow({ where: { userId: first.id } });
    expect(unchanged.slug).toBe(firstProfile.slug);
  });

  it("refuses a save from a copy loaded before another change, and writes nothing", async () => {
    const { user, profile: loaded } = await makeUser("stale", Role.FELLOW);
    // Another tab saves first (no version sent), which changes the row.
    await saveProfile(db, { userId: user.id, values: input({ slug: loaded.slug, headline: "From the other tab" }) });
    // This tab still holds the version it loaded and tries to make the profile public.
    const result = await saveProfile(db, {
      userId: user.id,
      values: input({ slug: loaded.slug, headline: "Stale", visibility: "PUBLIC" }),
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
      values: input({ slug: loaded.slug, headline: "Fresh", visibility: "PUBLIC" }),
      expectedUpdatedAt: loaded.updatedAt,
    });
    if (!result.ok) throw new Error("save refused");
    expect(result.profile.visibility).toBe("PUBLIC");
    const row = await db.profile.findUniqueOrThrow({ where: { userId: user.id } });
    expect(result.profile.updatedAt.getTime()).toBe(row.updatedAt.getTime());
  });

  it("lets an owner keep their own slug", async () => {
    const { user, profile } = await makeUser("keeper", Role.ALUMNI);
    const result = await saveProfile(db, { userId: user.id, values: input({ slug: profile.slug, headline: "Kept" }) });
    expect(result.ok).toBe(true);
  });
});

describe("directory query", () => {
  // One profile per visibility, a guest, staff, and a suspended user. Names carry
  // DIRQ so the search only sees these rows. Slugs are chosen explicitly.
  const DIRQ = `Dirq${RUN}`;
  const slug = (label: string) => `dirq-${label}-${RUN.toLowerCase()}`;
  const fixture = async (label: string, role: Role, visibility: "PUBLIC" | "PLATFORM" | "PRIVATE", status: "ACTIVE" | "SUSPENDED" = "ACTIVE") => {
    const made = await makeUser(`dirq-${label}`, role, { status, name: `${DIRQ} ${label}` });
    await saveProfile(db, { userId: made.user.id, values: input({ name: made.user.name, slug: slug(label), visibility }) });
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

  const slugsFor = async (viewer: Viewer, extra: { role?: Role; page?: number } = {}) => {
    const result = await listDirectory(db, viewer, { q: DIRQ, ...extra });
    return { slugs: result.rows.map((row) => row.slug).sort(), total: result.total, page: result.page, pageSize: result.pageSize };
  };

  it("shows a signed-out visitor only PUBLIC profiles from ACTIVE users", async () => {
    expect((await slugsFor(null)).slugs).toEqual([slug("public"), slug("guest")].sort());
  });

  it("shows a guest only PUBLIC profiles", async () => {
    expect((await slugsFor({ userId: guestPublic.id, roles: ["GUEST"] })).slugs).toEqual([slug("public"), slug("guest")].sort());
  });

  it("shows a platform member PLATFORM and PUBLIC profiles, not PRIVATE ones", async () => {
    expect((await slugsFor({ userId: fellowPlatform.id, roles: ["FELLOW"] })).slugs).toEqual(
      [slug("public"), slug("platform"), slug("guest")].sort(),
    );
  });

  it("shows the owner their own PRIVATE profile and nothing else PRIVATE", async () => {
    const result = (await slugsFor({ userId: partnerPrivate.id, roles: ["EPL_PARTNER"] })).slugs;
    expect(result).toEqual([slug("public"), slug("platform"), slug("guest"), slug("private")].sort());
  });

  it("shows staff every ACTIVE profile, including PRIVATE ones", async () => {
    const result = (await slugsFor({ userId: staff.id, roles: ["STAFF"] })).slugs;
    expect(result).toEqual([slug("public"), slug("platform"), slug("private"), slug("guest"), slug("staff")].sort());
  });

  it("never lists suspended users, even to staff", async () => {
    expect((await slugsFor({ userId: staff.id, roles: ["STAFF"] })).slugs).not.toContain(slug("suspended"));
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
    expect(result.rows.map((r) => r.slug)).toEqual([slug("platform")]);
  });

  it("filters by role", async () => {
    const result = await slugsFor({ userId: staff.id, roles: ["STAFF"] }, { role: "MENTOR" });
    expect(result.slugs).toEqual([slug("public")]);
  });

  it("paginates with a total that counts every match", async () => {
    const page = await slugsFor({ userId: staff.id, roles: ["STAFF"] }, { page: 1 });
    expect(page.total).toBe(5);
    expect(page.page).toBe(1);
    expect(page.pageSize).toBeGreaterThan(0);
  });
});
