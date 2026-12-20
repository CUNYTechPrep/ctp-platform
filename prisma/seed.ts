// Development seed: one cohort, two organizations, one user per role with a
// profile, memberships, and one pending invitation. All people are fictional
// (example.com addresses, invented names). Idempotent: every row is an upsert
// on a natural key, so running it again only resets these rows to the values below.
//
// Run with `pnpm db:seed` (prisma.config.ts sets the command). Needs DATABASE_URL.
import "dotenv/config";
import { createAdapter } from "../lib/db";
import { PrismaClient } from "../generated/prisma-node/client";
import {
  OrganizationKind,
  ProfileVisibility,
  Role,
  Season,
  Track,
} from "../generated/prisma-node/enums";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error("DATABASE_URL is not set. Set it in .env (see docs/data-model.md).");
}
// Node-runtime client (generated/prisma-node) on the same adapter factory as the app.
const db = new PrismaClient({ adapter: createAdapter(databaseUrl) });

const COHORT_SLUG = "spring-2027";
const EMPLOYER_SLUG = "northside-software";
const EPL_SLUG = "riverside-partners";
const INVITATION_ID = "seed-invitation-new-fellow";

type SeedUser = {
  key: string;
  name: string;
  email: string;
  githubLogin: string | null;
  role: Role;
  profile: {
    slug: string;
    headline: string;
    bio: string;
    pronouns: string;
    location: string;
    skills: string[];
    visibility: ProfileVisibility;
  };
};

const USERS: SeedUser[] = [
  {
    key: "fellow",
    name: "Maya Okafor",
    email: "maya.okafor@example.com",
    githubLogin: "example-maya-okafor",
    role: Role.FELLOW,
    profile: {
      slug: "maya-okafor",
      headline: "Web development fellow",
      bio: "Building a small volunteer-scheduling app for a community garden.",
      pronouns: "she/her",
      location: "Queens, NY",
      skills: ["TypeScript", "React", "SQL"],
      visibility: ProfileVisibility.PLATFORM,
    },
  },
  {
    key: "mentor",
    name: "Daniel Park",
    email: "daniel.park@example.com",
    githubLogin: "example-daniel-park",
    role: Role.MENTOR,
    profile: {
      slug: "daniel-park",
      headline: "Software engineer and cohort mentor",
      bio: "Mentors fellows on code review and deployment habits.",
      pronouns: "he/him",
      location: "Brooklyn, NY",
      skills: ["Node.js", "Postgres", "Code review"],
      visibility: ProfileVisibility.PUBLIC,
    },
  },
  {
    key: "alumni",
    name: "Priya Nair",
    email: "priya.nair@example.com",
    githubLogin: "example-priya-nair",
    role: Role.ALUMNI,
    profile: {
      slug: "priya-nair",
      headline: "Former fellow, now a junior developer",
      bio: "Finished the program two years ago and still answers questions in the alumni channel.",
      pronouns: "she/her",
      location: "Bronx, NY",
      skills: ["Python", "Data analysis"],
      visibility: ProfileVisibility.PUBLIC,
    },
  },
  {
    key: "staff",
    name: "Carlos Benitez",
    email: "carlos.benitez@example.com",
    githubLogin: "example-carlos-benitez",
    role: Role.STAFF,
    profile: {
      slug: "carlos-benitez",
      headline: "Program coordinator",
      bio: "Runs cohort logistics and staff invitations.",
      pronouns: "he/him",
      location: "Manhattan, NY",
      skills: ["Program operations"],
      visibility: ProfileVisibility.PLATFORM,
    },
  },
  {
    key: "recruiter",
    name: "Rachel Moss",
    email: "rachel.moss@example.com",
    githubLogin: null,
    role: Role.RECRUITER,
    profile: {
      slug: "rachel-moss",
      headline: "Technical recruiter",
      bio: "Recruits fellows for entry-level engineering roles.",
      pronouns: "she/her",
      location: "New York, NY",
      skills: ["Recruiting"],
      visibility: ProfileVisibility.PLATFORM,
    },
  },
  {
    key: "epl",
    name: "Tomas Reyes",
    email: "tomas.reyes@example.com",
    githubLogin: null,
    role: Role.EPL_PARTNER,
    profile: {
      slug: "tomas-reyes",
      headline: "Partnerships lead",
      bio: "Coordinates the employer partner network for the spring cohort.",
      pronouns: "he/him",
      location: "Bronx, NY",
      skills: ["Partnerships"],
      visibility: ProfileVisibility.PLATFORM,
    },
  },
  {
    key: "guest",
    name: "Guest Visitor",
    email: "guest.visitor@example.com",
    githubLogin: null,
    role: Role.GUEST,
    profile: {
      slug: "guest-visitor",
      headline: "Demo-night visitor",
      bio: "",
      pronouns: "",
      location: "",
      skills: [],
      visibility: ProfileVisibility.PRIVATE,
    },
  },
];

async function main(): Promise<void> {
  const cohort = await db.cohort.upsert({
    where: { slug: COHORT_SLUG },
    update: {
      name: "Spring 2027",
      season: Season.SPRING,
      year: 2027,
      startsOn: new Date("2027-01-25"),
      endsOn: new Date("2027-05-14"),
    },
    create: {
      name: "Spring 2027",
      slug: COHORT_SLUG,
      season: Season.SPRING,
      year: 2027,
      startsOn: new Date("2027-01-25"),
      endsOn: new Date("2027-05-14"),
    },
  });

  const employer = await db.organization.upsert({
    where: { slug: EMPLOYER_SLUG },
    update: { name: "Northside Software", kind: OrganizationKind.EMPLOYER, websiteUrl: "https://example.com/northside" },
    create: {
      name: "Northside Software",
      slug: EMPLOYER_SLUG,
      kind: OrganizationKind.EMPLOYER,
      websiteUrl: "https://example.com/northside",
    },
  });

  const eplPartner = await db.organization.upsert({
    where: { slug: EPL_SLUG },
    update: { name: "Riverside Partners", kind: OrganizationKind.EPL_PARTNER, websiteUrl: "https://example.com/riverside" },
    create: {
      name: "Riverside Partners",
      slug: EPL_SLUG,
      kind: OrganizationKind.EPL_PARTNER,
      websiteUrl: "https://example.com/riverside",
    },
  });

  const users: Record<string, { id: string }> = {};
  for (const seed of USERS) {
    const user = await db.user.upsert({
      where: { email: seed.email },
      update: { name: seed.name, role: seed.role, githubLogin: seed.githubLogin, emailVerified: true },
      create: {
        name: seed.name,
        email: seed.email,
        emailVerified: true,
        role: seed.role,
        githubLogin: seed.githubLogin,
      },
    });
    users[seed.key] = user;

    const profileData = {
      slug: seed.profile.slug,
      headline: seed.profile.headline,
      bio: seed.profile.bio,
      pronouns: seed.profile.pronouns,
      location: seed.profile.location,
      skills: seed.profile.skills,
      visibility: seed.profile.visibility,
    };
    await db.profile.upsert({
      where: { userId: user.id },
      update: profileData,
      create: { userId: user.id, ...profileData },
    });
  }

  // Cohort memberships: fellow and mentor in Spring 2027, staff as cohort staff.
  const cohortMemberships = [
    { userId: users.fellow.id, role: Role.FELLOW, track: Track.WEB_DEV },
    { userId: users.mentor.id, role: Role.MENTOR, track: null },
    { userId: users.staff.id, role: Role.STAFF, track: null },
  ];
  for (const m of cohortMemberships) {
    await db.cohortMembership.upsert({
      where: { userId_cohortId: { userId: m.userId, cohortId: cohort.id } },
      update: { role: m.role, track: m.track },
      create: { userId: m.userId, cohortId: cohort.id, role: m.role, track: m.track },
    });
  }

  // Organization memberships: recruiter at the employer, EPL partner lead at the partner org,
  // alumni working at the employer.
  const orgMemberships = [
    { userId: users.recruiter.id, organizationId: employer.id, title: "Technical recruiter" },
    { userId: users.alumni.id, organizationId: employer.id, title: "Junior developer" },
    { userId: users.epl.id, organizationId: eplPartner.id, title: "Partnerships lead" },
  ];
  for (const m of orgMemberships) {
    await db.organizationMembership.upsert({
      where: { userId_organizationId: { userId: m.userId, organizationId: m.organizationId } },
      update: { title: m.title },
      create: { userId: m.userId, organizationId: m.organizationId, title: m.title },
    });
  }

  // One pending invitation: a new fellow, by email, for Spring 2027. Fixed id keeps it idempotent.
  // Each run resets it to pending with an expiry 30 days out, so it stays usable as dev data.
  const now = new Date();
  const invitationExpiresAt = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  const invitationData = {
    email: "new.fellow@example.com",
    role: Role.FELLOW,
    cohortId: cohort.id,
    invitedById: users.staff.id,
    expiresAt: invitationExpiresAt,
    acceptedAt: null,
    acceptedById: null,
    revokedAt: null,
  };
  await db.invitation.upsert({
    where: { id: INVITATION_ID },
    update: invitationData,
    create: { id: INVITATION_ID, ...invitationData },
  });

  const counts = await db.user.groupBy({ by: ["role"], _count: { _all: true } });
  console.log("seed ok:", {
    cohorts: 1,
    organizations: 2,
    users: counts.reduce((sum, c) => sum + c._count._all, 0),
    pendingInvitations: await db.invitation.count({
      where: { acceptedAt: null, revokedAt: null, expiresAt: { gt: now } },
    }),
  });
}

main()
  .catch((error: unknown) => {
    console.error("seed failed:", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
