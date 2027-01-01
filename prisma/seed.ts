// Development seed: the dev database of fake people that fellows build against.
//
// 1. One hand-written user per role (the page-error gate and stories sign in as
//    these), with profiles, memberships and one pending invitation.
// 2. A generated cohort of fake people (lib/dev-data/fake-people.ts): about 60
//    fellows across web dev and data science, mentors, alumni from a past
//    cohort, staff and EPL partners.
// 3. Eight weeks of sample product events for them (lib/dev-data/fake-events.ts),
//    so the Data teams have something to count in analytics.event_counts, and a practice
//    experiment with a known effect (lib/dev-data/fake-experiment.ts).
// 4. Two sections with class dates around today, and the made-up homework in
//    examples/homework, loaded the same way the real homework is. Set
//    HOMEWORK_DIR to load another folder on your own computer instead.
//
// All people are fictional: invented names, example.com addresses, example-
// GitHub logins. Idempotent: every row is an upsert on a natural key, so running
// it again only resets these rows to the values below.
//
// Safety: the seed refuses to write into a database that already holds a real
// person (any user whose email is not at a reserved domain such as
// example.com). That keeps fake rows out of production. The one exception is
// staging, where staff and testers sign in after it was seeded
// (lib/dev-data/seed-guard.ts). See docs/data-teams.md.
//
// Run with `pnpm db:seed` (prisma.config.ts sets the command). Needs DATABASE_URL.
import "dotenv/config";
import { fileURLToPath } from "node:url";

import type { Db } from "../lib/auth/store";
import {
  CURRENT_COHORT_SLUG,
  HOMEWORK_SEMESTER_SLUG,
  FAKE_ORGANIZATIONS,
  PAST_COHORT_SLUG,
  generateFakePeople,
} from "../lib/dev-data/fake-people";
import { boardSchema, emptyBoard } from "../lib/brainstorm/board";
import { sprintsNow } from "../lib/team-badges/roles";
import { SEED_EVENT_PREFIX, generateFakeEvents } from "../lib/dev-data/fake-events";
import { FLAGS } from "../lib/experiments/flag-list";
import { experimentOf } from "../lib/experiments/flag-tests";
import { PRACTICE_EXPERIMENT, generatePracticeExperiment } from "../lib/dev-data/fake-experiment";
import { fakeSections, fakeSpringStart } from "../lib/dev-data/fake-sections";
import { decideSeed } from "../lib/dev-data/seed-guard";
import type { Diagram } from "../lib/homework/diagram";
import { wordsOf } from "../lib/badges/feedback";
import { checkSolutions } from "../scripts/homework/check-solutions";
import { importProblems } from "../lib/homework/import";
import { parseProblems } from "../lib/homework/problem-files";
import { publishVersion } from "../lib/homework/publish";
import { saveSections } from "../lib/homework/sections";
import type { Claims } from "../lib/homework/entry";
import { canBeShared } from "../lib/homework/share-state";
import { readProblemFolders } from "../scripts/homework/read-folder";
import { createNodeClient } from "../lib/db-node";
import {
  BadgeKind,
  OrganizationKind,
  ProfileVisibility,
  Role,
  KeyEnvironment,
  RouterKeyKind,
  Term,
  Track,
  UserStatus,
} from "../generated/prisma-node/enums";
import { EVERY_STAFF_ACCESS } from "../lib/permissions";

/** Everyone who is staff here can do everything, and nobody else has a row. */
async function seedStaffAccess(userId: string, role: Role): Promise<void> {
  if (role !== Role.STAFF) await db.staffAccess.deleteMany({ where: { userId } });
  else await db.staffAccess.upsert({ where: { userId }, update: EVERY_STAFF_ACCESS, create: { userId, ...EVERY_STAFF_ACCESS } });
}

/** What an instructor or a TA teaches. Nobody else has a row. */
async function seedTeaching(userId: string, teaches: { instructor?: Track[]; ta?: Track[] } = {}): Promise<void> {
  const tracks = { instructor: teaches.instructor ?? [], ta: teaches.ta ?? [] };
  if (tracks.instructor.length + tracks.ta.length === 0) await db.teachingTracks.deleteMany({ where: { userId } });
  else await db.teachingTracks.upsert({ where: { userId }, update: tracks, create: { userId, ...tracks } });
}

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error("DATABASE_URL is not set. Set it in .env (see docs/data-model.md).");
}
// Node-runtime client (generated/prisma-node) on the same adapter factory as the app.
const db = createNodeClient(databaseUrl);

const COHORT_SLUG = CURRENT_COHORT_SLUG;
const EMPLOYER_SLUG = "northside-software";
const EPL_SLUG = "riverside-partners";
const INVITATION_ID = "seed-invitation-new-fellow";

type SeedUser = {
  key: string;
  name: string;
  email: string;
  githubLogin: string | null;
  role: Role;
  /** Only for someone with more than one. */
  extraRoles?: Role[];
  /** The tracks of an instructor or a TA. */
  teaches?: { instructor?: Track[]; ta?: Track[] };
  profile: {
    /** The same one on every computer, so the page gate (scripts/page-gate/config.mjs) and notes can link to it. */
    publicId: string;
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
      publicId: "5b0c6f0e-3d1a-4c57-9a52-0f6a2d7e8b11",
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
    extraRoles: [Role.TA],
    teaches: { ta: [Track.WEB_DEV] },
    profile: {
      publicId: "8e2f7a34-61bd-4f0c-b3a9-1c5d9e4f7022",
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
    extraRoles: [Role.MENTOR, Role.TA],
    teaches: { ta: [Track.WEB_DEV] },
    profile: {
      publicId: "c41d9b7e-0a5f-4e36-8d72-6b3e1f8a9033",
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
    extraRoles: [Role.INSTRUCTOR],
    teaches: { instructor: [Track.WEB_DEV] },
    profile: {
      publicId: "2f9a5e6c-7b48-4d1e-a0c3-9d2b7f6e1044",
      headline: "Program coordinator",
      bio: "Runs cohort logistics and staff invitations.",
      pronouns: "he/him",
      location: "Manhattan, NY",
      skills: ["Program operations"],
      visibility: ProfileVisibility.PLATFORM,
    },
  },
  {
    key: "instructor",
    name: "Ines Duarte",
    email: "ines.duarte@example.com",
    githubLogin: "example-ines-duarte",
    role: Role.INSTRUCTOR,
    teaches: { instructor: [Track.WEB_DEV] },
    profile: {
      publicId: "3d7e1c58-94a2-4b6f-8c15-e2f0a7b6d077",
      headline: "Part-time web dev instructor",
      bio: "Teaches in the evening and builds web apps during the day.",
      pronouns: "they/them",
      location: "Queens, NY",
      skills: ["React", "Teaching"],
      visibility: ProfileVisibility.PLATFORM,
    },
  },
  {
    key: "ta",
    name: "Jonah Weiss",
    email: "jonah.weiss@example.com",
    githubLogin: "example-jonah-weiss",
    role: Role.TA,
    teaches: { ta: [Track.WEB_DEV] },
    profile: {
      publicId: "6a4b8f02-c7d9-4e13-b586-1f9e3d2c5088",
      headline: "Web dev TA",
      bio: "Helps the Friday section with their homework.",
      pronouns: "they/them",
      location: "Brooklyn, NY",
      skills: ["TypeScript", "Debugging"],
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
      publicId: "91c6d4f2-e58b-4a7d-8f30-7e1a4b9c5066",
      headline: "Partnerships lead",
      bio: "Coordinates the employer partner network for the spring cohort.",
      pronouns: "he/him",
      location: "Bronx, NY",
      skills: ["Partnerships"],
      visibility: ProfileVisibility.PRIVATE,
    },
  },
];

/**
 * Stops the seed when the database holds real people. CI sets SEED_STAGING=1
 * when it deploys to staging, which lets in whoever signed in there after it was
 * seeded. Local developers who signed in with their own email or GitHub account
 * can set SEED_ALLOW_REAL_USERS=1 for a database on their own machine only.
 */
async function assertNoRealPeoplesDatabase(): Promise<void> {
  const people = await db.user.findMany({ select: { email: true, createdAt: true } });
  const { ok, real } = decideSeed(people, { staging: process.env.SEED_STAGING === "1" });
  if (ok) {
    if (real > 0) console.log(`seed: ${real} user(s) signed in here after it was seeded. Their accounts and work stay as they are.`);
    return;
  }
  if (process.env.SEED_ALLOW_REAL_USERS === "1") {
    console.warn(`seed: ${real} user(s) with a real email domain; continuing because SEED_ALLOW_REAL_USERS=1.`);
    return;
  }
  throw new Error(
    `This database has ${real} user(s) whose email is not at a reserved domain such as example.com, ` +
      "so it may hold real people. The seed only writes into databases of fake people. " +
      "Point DATABASE_URL at a dev database or Neon dev branch. On your own laptop only, " +
      "SEED_ALLOW_REAL_USERS=1 skips this check (see docs/data-teams.md).",
  );
}

/** Upserts the generated fake people, their profiles and memberships. Returns how many were written. */
async function seedFakePeople(cohortIds: Record<string, string>): Promise<number> {
  const orgIds: Record<string, string> = {};
  for (const org of FAKE_ORGANIZATIONS) {
    const kind = OrganizationKind[org.kind];
    const websiteUrl = `https://example.com/${org.slug}`;
    const row = await db.organization.upsert({
      where: { slug: org.slug },
      update: { name: org.name, kind, websiteUrl },
      create: { slug: org.slug, name: org.name, kind, websiteUrl },
    });
    orgIds[org.slug] = row.id;
  }

  // Earlier seeds had recruiters and guests. The roles are gone, and these accounts have none.
  await db.user.deleteMany({ where: { role: null, email: { endsWith: "@example.com" } } });

  const people = generateFakePeople();
  // Two who came in without a track, so staff have someone to put in one.
  const waiting = new Set(people.filter(({ cohort }) => cohort?.track === "DATA_SCIENCE" && cohort.role === "FELLOW").slice(0, 2).map(({ email }) => email));
  // One who was dropped. They're in no section, so nothing they turned in is missing.
  const dropped = people.filter(({ cohort }) => cohort?.track === "DATA_SCIENCE" && cohort.role === "FELLOW")[2]?.email;
  for (const person of people) {
    const role = Role[person.role];
    const user = await db.user.upsert({
      where: { email: person.email },
      update: { name: person.name, role, extraRoles: [], githubLogin: person.githubLogin, emailVerified: true, status: "ACTIVE" },
      create: {
        name: person.name,
        email: person.email,
        emailVerified: true,
        role,
        githubLogin: person.githubLogin,
      },
    });

    await seedStaffAccess(user.id, role);
    await seedTeaching(user.id);

    const profileData = {
      ...person.profile,
      visibility: ProfileVisibility[person.profile.visibility],
    };
    await db.profile.upsert({
      where: { userId: user.id },
      update: profileData,
      create: { userId: user.id, ...profileData },
    });

    if (person.cohort) {
      const cohortId = cohortIds[person.cohort.slug];
      const data = { role: Role[person.cohort.role] };
      const { track, fallTrack = track, undecided } = waiting.has(person.email) ? { track: null } : person.cohort;
      const { id } = await db.cohortMembership.upsert({
        where: { userId_cohortId: { userId: user.id, cohortId } },
        update: data,
        create: { userId: user.id, cohortId, ...data, droppedAt: person.email === dropped ? new Date() : null },
      });
      await seedTracks(id, cohortId, { FALL: fallTrack && Track[fallTrack], SPRING: undecided || !track ? null : Track[track] });
    }

    if (person.organization) {
      const organizationId = orgIds[person.organization.slug];
      await db.organizationMembership.upsert({
        where: { userId_organizationId: { userId: user.id, organizationId } },
        update: { title: person.organization.title },
        create: { userId: user.id, organizationId, title: person.organization.title },
      });
    }
  }
  return people.length;
}

/** One made-up flag, so /platform/flags has something to show. No feature asks for it. One that's already there stays as someone set it. */
async function seedFlag(): Promise<void> {
  await db.featureFlag.upsert({
    where: { key: "practice_new_welcome" },
    update: {},
    create: { key: "practice_new_welcome", description: FLAGS.practice_new_welcome, enabled: true, rolloutPercent: 25, roles: [Role.FELLOW] },
  });
}

/**
 * Replaces the seed's sample events (ids starting with SEED_EVENT_PREFIX) with
 * a fresh set covering the last eight weeks. Real events are never touched.
 */
async function seedSampleEvents(): Promise<number> {
  const profiles = await db.profile.findMany({
    where: { user: { email: { endsWith: "@example.com" }, role: { not: null } } },
    select: {
      id: true,
      userId: true,
      visibility: true,
      skills: true,
      bio: true,
      linkedinUrl: true,
      user: { select: { role: true, githubLogin: true } },
    },
    orderBy: { user: { email: "asc" } },
  });
  const rows = generateFakeEvents(
    profiles.map((p) => ({
      userId: p.userId,
      profileId: p.id,
      role: p.user.role!,
      visibility: p.visibility,
      skillCount: p.skills.length,
      hasBio: Boolean(p.bio),
      hasLinkedin: Boolean(p.linkedinUrl),
      usesGithub: p.user.githubLogin !== null,
    })),
    { end: new Date() },
  );
  const fellows = profiles
    .filter((p) => p.user.role === "FELLOW")
    .map((p) => ({
      userId: p.userId,
      profileId: p.id,
      visibility: p.visibility,
      skillCount: p.skills.length,
      hasBio: Boolean(p.bio),
      hasLinkedin: Boolean(p.linkedinUrl),
    }));
  const practice = generatePracticeExperiment(fellows, { end: new Date() });
  const all = [...rows, ...practice.events];

  await db.event.deleteMany({ where: { id: { startsWith: SEED_EVENT_PREFIX } } });
  for (let i = 0; i < all.length; i += 500) {
    await db.event.createMany({ data: all.slice(i, i + 500) });
  }
  await db.experimentAssignment.deleteMany({ where: { experimentKey: PRACTICE_EXPERIMENT } });
  await db.experimentAssignment.createMany({ data: practice.assignments });
  await seedFlagTest(practice.assignments);
  return all.length;
}

/** The same people and the same outcomes as an A/B test of a made-up flag, so /platform/experiments has numbers. One that someone stopped stays stopped. */
async function seedFlagTest(practice: { unitId: string; variant: string; assignedAt: Date; firstExposedAt: Date }[]): Promise<void> {
  const flagKey = "practice_short_profile";
  const id = "practice";
  const DAY = 24 * 60 * 60 * 1000;
  await db.featureFlag.upsert({ where: { key: flagKey }, update: {}, create: { key: flagKey, description: FLAGS.practice_short_profile, enabled: true, roles: [Role.FELLOW] } });
  const open = await db.flagTest.count({ where: { flagKey, stoppedAt: null, id: { not: id } } });
  await db.flagTest.upsert({
    where: { id },
    update: {},
    create: { id, flagKey, versions: [{ key: "off", weight: 50 }, { key: "on", weight: 50 }], metric: "core.profile.updated", expects: "More fellows finish their profile when it asks for less at once.", startedAt: new Date(Date.now() - 42 * DAY), endsAt: new Date(Date.now() + 14 * DAY), stoppedAt: open > 0 ? new Date() : null },
  });
  await db.experimentAssignment.deleteMany({ where: { experimentKey: experimentOf(id) } });
  await db.experimentAssignment.createMany({
    data: practice.map(({ unitId, variant, assignedAt, firstExposedAt }) => ({ experimentKey: experimentOf(id), unitType: "PERSON" as const, unitId, variant: variant === "prompt" ? "on" : "off", assignedAt, firstExposedAt })),
  });
}

/**
 * Some badges, so the profiles and the admin page have something in them. A badge that's
 * already there stays as it is. Maya hasn't chosen to show hers, like every new fellow.
 */
async function seedBadges(): Promise<number> {
  const fellows = await db.user.findMany({ where: { email: { endsWith: "@example.com" }, role: Role.FELLOW }, select: { id: true, githubLogin: true }, orderBy: { email: "asc" } });
  const isMaya = ({ githubLogin }: { githubLogin: string | null }) => githubLogin === "example-maya-okafor";
  const others = fellows.filter((fellow) => !isMaya(fellow));
  const badges = [
    ...fellows.filter(isMaya).flatMap(({ id: userId }) => [{ userId, kind: BadgeKind.LEVEL, level: 2, shown: false }, { userId, kind: BadgeKind.DEVOPS, level: null, shown: false }]),
    ...others.flatMap(({ id: userId }, index) => (index % 3 === 0 ? [{ userId, kind: BadgeKind.LEVEL, level: 2 + ((index / 3) % 3), shown: index % 2 === 0 }] : [])),
    ...others.flatMap(({ id: userId }, index) => (index % 5 === 0 ? [{ userId, kind: [BadgeKind.TPM, BadgeKind.DEVOPS, BadgeKind.SECURITY, BadgeKind.PLATFORM][(index / 5) % 4]!, level: null, shown: index % 2 === 0 }] : [])),
  ];
  await db.badge.createMany({ data: badges, skipDuplicates: true });
  return badges.length;
}

/** Made-up teams of spring, one of them without a project, and one of web dev in fall. Maya is on the first and the last, someone left the first, and a partner follows the second, which has no repo with the app. */
async function seedTeams(cohortId: string, /** Follows the second team. */ partnerId: string): Promise<number> {
  const fellows = await db.cohortMembership.findMany({ where: { cohortId, role: Role.FELLOW, droppedAt: null, user: { email: { endsWith: "@example.com" } } }, orderBy: { user: { email: "asc" } }, select: { userId: true, tracks: { select: { track: true, semester: { select: { term: true } } } }, user: { select: { githubLogin: true } } } });
  const section = await db.section.findFirst({ where: { semester: { slug: HOMEWORK_SEMESTER_SLUG }, slug: "friday" }, select: { id: true } });
  const semesters = await db.semester.findMany({ where: { cohortId }, select: { id: true, term: true } });
  const inTrack = (term: Term, track: Track) => fellows.filter(({ tracks }) => tracks.some((one) => one.semester.term === term && one.track === track));
  const mayaFirst = (people: typeof fellows) => people.sort((a, b) => Number(b.user.githubLogin === "example-maya-okafor") - Number(a.user.githubLogin === "example-maya-okafor"));
  const web = mayaFirst(inTrack("SPRING", "WEB_DEV"));
  const data = inTrack("SPRING", "DATA_SCIENCE");
  const teams = [
    { id: "seed-night-owls", name: "Night Owls", term: "SPRING" as const, track: "WEB_DEV" as const, sectionId: section?.id ?? null, project: "A map of quiet places to study at night", northStar: "Students without a quiet home find a place to study within ten minutes.", northStarAt: new Date(), projectUrl: "https://night-owls.example.com", repoUrl: "https://github.com/example-night-owls/study-map", people: web.slice(0, 5) },
    { name: "Paper Boats", term: "SPRING" as const, track: "WEB_DEV" as const, sectionId: section?.id ?? null, project: "Swap textbooks with other students", projectUrl: null, people: web.slice(5, 9), partner: true, plansHere: false },
    { name: "Day Larks", term: "SPRING" as const, track: "WEB_DEV" as const, sectionId: section?.id ?? null, project: "Phones that measure how loud a room is", projectUrl: null, repoUrl: "https://github.com/example-day-larks/noise-meter", people: web.slice(9, 13) },
    // Two teams in one repo, told apart by their labels.
    { id: "seed-badge-makers", name: "Badge Makers", term: "SPRING" as const, track: "WEB_DEV" as const, sectionId: section?.id ?? null, project: "Badges and profiles on the platform", northStar: "Fellows can show an employer what they can do, with the work to prove it.", northStarAt: new Date(), projectUrl: null, repoUrl: "https://github.com/example-ctp/platform", repoLabels: ["module: badges"], people: web.slice(13, 17) },
    { name: "Homework Crew", term: "SPRING" as const, track: "WEB_DEV" as const, sectionId: section?.id ?? null, project: "Homework on the platform", projectUrl: null, repoUrl: "https://github.com/example-ctp/platform", repoLabels: ["module: homework"], people: web.slice(17, 21) },
    { name: "Unassigned", term: "SPRING" as const, track: "WEB_DEV" as const, sectionId: section?.id ?? null, noProject: true, project: "", projectUrl: null, people: web.slice(21, 24) },
    { name: "Slow Trains", term: "SPRING" as const, track: "DATA_SCIENCE" as const, sectionId: null, project: "Which subway delays cost students the most time", projectUrl: null, people: data.slice(0, 4) },
    { name: "Lost Umbrellas", term: "FALL" as const, track: "WEB_DEV" as const, sectionId: null, project: "Find what you left on the train", projectUrl: null, people: mayaFirst(inTrack("FALL", "WEB_DEV")).slice(0, 4) },
  ];
  const day = (ago: number) => new Date(Date.now() - ago * 24 * 60 * 60 * 1000);
  for (const { people, name, term, partner = false, ...team } of teams) {
    const semesterId = semesters.find((one) => one.term === term)!.id;
    const { id: teamId } = await db.team.upsert({ where: { semesterId_name: { semesterId, name } }, update: {}, create: { cohortId, semesterId, name, ...team } });
    if ("northStar" in team) await db.team.updateMany({ where: { id: teamId, northStarAt: null }, data: { northStar: team.northStar, northStarAt: team.northStarAt } });
    if (partner) await db.teamPartner.upsert({ where: { teamId_userId: { teamId, userId: partnerId } }, update: {}, create: { teamId, userId: partnerId, cohortId } });
    if ((await db.teamMember.count({ where: { teamId } })) > 0) continue;
    await db.teamMember.createMany({ data: people.map(({ userId }, index) => ({ teamId, userId, joinedAt: day(20), leftAt: name === "Night Owls" && index === 4 ? day(6) : null })) });
  }
  await seedSharedProjects(cohortId, semesters.find((one) => one.term === "SPRING")!.id);
  await seedTeamBadges(cohortId);
  await seedTeamRoles(cohortId);
  await seedGitHub();
  await seedOtherRepos();
  await seedPullsToReview();
  await seedBrainstorm(cohortId);
  await seedTeamNotes(cohortId);
  return teams.length;
}

/** The flag for Brainstorm, on, and what two teams used in it. */
async function seedBrainstorm(cohortId: string): Promise<void> {
  // By name, because a database from before they had these ids has others.
  const [owls, makers] = await Promise.all(["Night Owls", "Badge Makers"].map(async (name) => (await db.team.findFirstOrThrow({ where: { cohortId, name, semester: { term: "SPRING" } }, select: { id: true } })).id));
  // Only the first time, so what someone switched off stays off.
  if ((await db.featureFlag.count({ where: { key: "brainstorm" } })) === 0) {
    await db.featureFlag.create({ data: { key: "brainstorm", description: FLAGS.brainstorm, enabled: true, rolloutPercent: 100, roles: [], setWhileLocked: true } });
    await db.team.updateMany({ where: { id: { in: [owls!, makers!] } }, data: { brainstorms: true } });
  }
  await seedBoard(makers!);
  if ((await db.brainstormAsk.count({ where: { teamId: { in: [owls!, makers!] } } })) > 0) return;
  const hours = (ago: number) => new Date(Date.now() - ago * 60 * 60 * 1000);
  const ask = (teamId: string, ago: number, tokensIn: number, tokensOut: number) => ({ teamId, createdAt: hours(ago), tokensIn, tokensOut, tokensCached: 600, tokensStored: 0 });
  await db.brainstormAsk.createMany({ data: [ask(owls!, 240, 1_900, 260), ask(owls!, 239, 2_300, 310), ask(makers!, 190, 2_100, 240), ask(owls!, 50, 2_600, 330)] });
}

/** What a team has on its board for the sprint that's on or comes next: two cards, one of them waiting for the other, one in the Backlog, and a question from the AI. */
async function seedBoard(teamId: string): Promise<void> {
  const team = await db.team.findUniqueOrThrow({ where: { id: teamId }, select: { id: true, cohortId: true, semesterId: true, sectionId: true, track: true, members: { where: { leftAt: null }, orderBy: { user: { name: "asc" } }, select: { id: true } } } });
  const now = new Date();
  const next = (await sprintsNow(db, team, now)).find(({ is }) => is !== "over");
  if (!next?.lastClass) return;
  const { sprint, weeks, lastClass } = next;
  const card = { type: "type: feature", size: "small", rev: 1 };
  const board = {
    ...emptyBoard(sprint),
    next: 5,
    drafts: [
      { ...card, id: 1, title: "Print a sheet of badges", done: "Someone prints ten badges on one page.", place: { member: team.members[0]?.id ?? null, week: weeks[0] }, blockedBy: [] },
      { ...card, id: 2, title: "Pick the paper size", done: "It fits letter and A4.", place: { member: null, week: weeks[0] }, blockedBy: ["d1"] },
      { ...card, id: 4, title: "Badges in Spanish", done: "", size: null, place: "backlog", blockedBy: [] },
    ],
    suggestions: [{ id: 3, kind: "question", card: "d1", text: "What happens with a very long name?" }],
  };
  await db.sprintBoard.createMany({ data: [{ teamId, sprint, board: boardSchema.parse(board), version: 1, reviewed: 1, endsAt: lastClass, updatedAt: now }], skipDuplicates: true });
}

/** What a TA and an instructor wrote about some teams after the first class. The rest has no note yet, and once there are notes nothing is added. */
async function seedTeamNotes(cohortId: string): Promise<void> {
  if ((await db.teamNote.count({ where: { team: { cohortId } } })) > 0) return;
  const [teams, section] = await Promise.all([
    db.team.findMany({ where: { cohortId, semester: { term: "SPRING" } }, select: { id: true, name: true } }),
    db.section.findFirst({ where: { cohortId, slug: "friday" }, select: { members: { where: { role: { not: "FELLOW" }, userId: { not: null } }, orderBy: { role: "asc" }, select: { userId: true, role: true } } } }),
  ]);
  const by = (role: string) => section?.members.find((member) => member.role === role)?.userId;
  const [ta, instructor] = [by("TA"), by("INSTRUCTOR")];
  if (!ta || !instructor) return;
  const note = (team: string, authorId: string, worry: number, text: string, followUp = "") => teams.filter(({ name }) => name === team).map(({ id: teamId }) => ({ teamId, week: 1, authorId, worry, text, followUp, writtenAt: new Date() }));
  await db.teamNote.createMany({
    data: [
      ...note("Night Owls", ta, 2, "The map works. Two of them do most of the reviews.", "Ask who reviewed what."),
      ...note("Night Owls", instructor, 3, "They wait for a list of buildings that nobody asked for yet."),
      ...note("Badge Makers", instructor, 1, "Clear plan, and everyone could say what they do next."),
      ...note("Slow Trains", instructor, 4, "They don't have their data yet.", "Do they have the file?"),
    ],
  });
}

/** Teams that are connected: an app in a repo they share, an app in two repos, and two teams that help each other and are each in an app too. A team that staff put in an app stays there. */
async function seedSharedProjects(cohortId: string, semesterId: string): Promise<void> {
  const projects: { kind: "APP" | "HELP"; name: string; about: string; teams: string[] }[] = [
    { kind: "APP", name: "CTP Platform", about: "The platform that you're looking at.", teams: ["Badge Makers", "Homework Crew"] },
    { kind: "APP", name: "Quiet Campus", about: "A map of quiet places, with the noise that phones measure there.", teams: ["Night Owls", "Day Larks"] },
    { kind: "HELP", name: "Review buddies", about: "They review each other's pull requests.", teams: ["Night Owls", "Badge Makers"] },
  ];
  for (const { teams, ...project } of projects) {
    if ((await db.sharedProject.count({ where: { semesterId, name: project.name } })) > 0) continue;
    // A partner's team only shares with teams of the same partner, and one team alone shares nothing.
    const free = await db.team.findMany({ where: { semesterId, name: { in: teams }, ...(project.kind === "APP" && { shared: { none: { app: true } } }), noProject: false, partners: { none: {} } }, select: { id: true } });
    if (free.length < 2) continue;
    const { id: sharedId } = await db.sharedProject.create({ data: { cohortId, semesterId, ...project }, select: { id: true } });
    await db.sharedProjectTeam.createMany({ data: free.map(({ id: teamId }) => ({ sharedId, teamId, semesterId, app: project.kind === "APP" ? true : null })) });
  }
}

/** Team badges of weeks that are still to come, so there's a board to look at. */
async function seedTeamBadges(cohortId: string): Promise<void> {
  const EARNED: Record<string, Record<string, number[]>> = { "Night Owls": { MILESTONE: [4, 5, 6], HOMEWORK: [3, 5, 6] }, "Paper Boats": { HOMEWORK: [4, 5, 6] }, Unassigned: { HOMEWORK: [3, 4, 6] } };
  const teams = await db.team.findMany({ where: { cohortId, name: { in: Object.keys(EARNED) }, semester: { term: "SPRING" } }, select: { id: true, name: true } });
  await db.teamBadge.createMany({ data: teams.flatMap(({ id: teamId, name }) => Object.entries(EARNED[name]!).flatMap(([badge, weeks]) => weeks.map((week) => ({ teamId, badge, week })))), skipDuplicates: true });
}

/** The first standup of one team. The second person also wrote their own version, and the last one isn't filled in. */
async function seedStandups(teamId: string, people: string[]): Promise<void> {
  const note = { teamId, week: 1, own: false, writtenById: people[0], writtenAt: new Date() };
  const said = [{ did: "Set up the repo and the first page.", next: "The map with real spots." }, { did: "Drew the tables.", next: "Search.", inTheWay: "Waits for a list of buildings." }, { did: "Read the design system.", next: "The page of one spot." }];
  const notes = people.slice(0, Math.max(1, people.length - 1)).flatMap((userId, at) => (said[at] ? [{ ...note, userId, own: at === 0, ...said[at] }] : []));
  const own = people.length > 2 ? [{ ...note, userId: people[1]!, own: true, writtenById: people[1], did: "Drew the tables, and wrote down why spots have no photos.", next: "Search by name." }] : [];
  await db.standupNote.createMany({ data: [...notes, ...own], skipDuplicates: true });
}

/** Who has which role in the first two sprints of one team, and its plan for the first. The rest is still to pick. */
async function seedTeamRoles(cohortId: string): Promise<void> {
  const team = await db.team.findFirst({ where: { cohortId, name: "Night Owls", semester: { term: "SPRING" } }, select: { id: true, members: { where: { leftAt: null }, orderBy: { user: { name: "asc" } }, select: { userId: true } } } });
  if (!team || team.members.length === 0) return;
  const roles = ["TPM", "DEVOPS", "SECURITY", "PLATFORM"].flatMap((role, at) => (at === 3 ? [1] : [1, 2]).map((sprint) => ({ teamId: team.id, sprint, role, userId: team.members[(at + sprint + 1) % team.members.length]!.userId })));
  await db.teamRole.createMany({ data: roles, skipDuplicates: true });
  await seedStandups(team.id, team.members.map(({ userId }) => userId));
  const plannedById = roles.find(({ role, sprint }) => role === "TPM" && sprint === 1)!.userId;
  await db.teamSprint.createMany({ data: [{ teamId: team.id, sprint: 1, goal: "Someone can find a quiet place on the map and see when it's open.", away: "One of us on the first Friday.", waitsOn: "The list of buildings, from the team that has the directory, by Week 3.", plannedById, plannedAt: new Date() }], skipDuplicates: true });
}

/**
 * What the GitHub app would have told us about the repo of the Night Owls: two of the three features for the next class are done.
 * Nothing here asks GitHub. A repo that's there already stays as it is, and only gets the pull request that an entry links.
 */
async function seedGitHub(): Promise<void> {
  const team = await db.team.findFirst({ where: { name: "Night Owls", cohort: { slug: COHORT_SLUG } }, select: { semesterId: true, members: { where: { leftAt: null }, orderBy: { user: { name: "asc" } }, select: { userId: true } } } });
  if (!team) return;
  const mayas = async () => (await db.account.findFirst({ where: { providerId: "github", user: { githubLogin: "example-maya-okafor" } }, select: { accountId: true } }))?.accountId ?? null;
  const ago = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  /** The one that a weekly entry links. */
  const linkedPull = (authorId: string | null) => ({ number: 21, pull: true, title: "Search by name", labels: [], assigneeIds: [], closedAt: ago(2), mergeSha: "made-up-merge", authorId, closes: true, openedAt: ago(3), changedAt: ago(2) });
  if ((await db.gitHubRepo.count({ where: { id: "made-up" } })) > 0) {
    // A repo from before entries linked one doesn't have it.
    await db.gitHubIssue.createMany({ data: [{ repoId: "made-up", ...linkedPull(await mayas()) }], skipDuplicates: true });
    return;
  }
  const next = await db.classSession.findFirst({ where: { section: { semesterId: team.semesterId, slug: "friday" }, startsAt: { gt: new Date() } }, orderBy: { startsAt: "asc" }, select: { week: true } });
  const week = next?.week ?? 3;
  const people = team.members.map(({ userId }) => userId);
  // Their made-up GitHub accounts. Real ones are numbers, so nobody can sign in as them.
  const linked = await db.account.findMany({ where: { providerId: "github", userId: { in: people } }, select: { userId: true, accountId: true } });
  const missing = people.filter((userId) => !linked.some((one) => one.userId === userId)).map((userId) => ({ userId, providerId: "github", accountId: `made-up-${people.indexOf(userId)}` }));
  await db.account.createMany({ data: missing.map((account) => ({ id: `seed-github-${account.accountId}`, ...account })), skipDuplicates: true });
  const ids = people.map((userId) => [...linked, ...missing].find((one) => one.userId === userId)!.accountId);
  const maya = await mayas();
  const FEATURE = ["type: feature"];
  // Main went red five days ago and was fixed in 40 minutes. Code scanning runs with the tests.
  const builds = Array.from({ length: 14 }, (_, day) => 13 - day).flatMap((day) => [{ workflow: "tests", passed: true, scan: false, days: day + 0.1 }, { workflow: "scan", passed: true, scan: true, days: day + 0.09 }, ...(day === 5 ? [{ workflow: "tests", passed: false, scan: false, days: day + 0.13 }] : [])]);
  /** Title, who it's for, its milestone, days since it was closed, labels. */
  const issues: [string, number[], number | null, number | null, string[]?][] = [
    ["Filter spots by noise", [0, 3], 1, 0.2, FEATURE], ["Save a favorite spot", [2], 1, 0.1, FEATURE], ["Opening hours and directions", [1, 2], 1, null, FEATURE],
    ["Quiet hours filter", [0], null, 0.3], ["Sign-in errors", [3], null, 0.2], ["Subway directions", [1], null, null], [`Planning Week ${week + 1}`, [3], null, null], ["Search by campus", [0], 2, null, FEATURE],
  ];
  /** Title, whose, when it was closed, whether it merged, and whether it's a draft. The third one closes the feature that's still open. */
  const PULLS: [string, "maya" | "someone", Date | null, boolean, boolean][] = [["Quiet hours filter", "someone", null, false, false], ["Sign-in errors", "someone", ago(0.2), true, false], ["Rooms by floor", "someone", null, false, false], ["Subway directions", "maya", null, false, true], ["A darker map", "maya", ago(1), false, false]];
  await db.gitHubRepo.create({
    data: {
      id: "made-up", installationId: "made-up", fullName: "example-night-owls/study-map", private: false,
      builds: { create: builds.map(({ days, ...build }, index) => ({ ...build, id: `made-up-${index}`, attempt: 1, sha: `made-up-${index}`, endedAt: ago(days) })) },
      alerts: { create: [{ kind: "code", number: 1, openedAt: ago(8), closedAt: ago(7.5), changedAt: ago(7.5) }, { kind: "dependabot", number: 1, openedAt: ago(1), closedAt: null, changedAt: ago(1) }] },
      milestones: { create: [1, 2].map((number) => ({ number, week: week + number - 1, issues: issues.filter(([, , milestone]) => milestone === number).length, changedAt: ago(1) })) },
      issues: { create: [...issues.map(([title, who, milestone, closed, labels = []], index) => ({ number: index + 1, pull: false, title, labels, milestone, assigneeIds: who.flatMap((person) => ids[person] ?? []), authorId: ids[who[0]!] ?? null, closedAt: closed === null ? null : ago(closed), changedAt: ago(closed ?? 1) })), linkedPull(maya), ...PULLS.map(([title, who, closed, merged, draft], index) => ({ number: index + 22, pull: true, title, labels: [], assigneeIds: [], authorId: who === "maya" ? maya ?? null : ids.find((id) => id !== maya) ?? null, openedAt: ago(2.5), closedAt: closed, mergeSha: merged ? `made-up-merge-${index}` : null, draft, closes: index === 2, closing: index === 2 ? [3] : [], changedAt: ago(1) }))] },
      comments: { create: maya ? [{ id: "made-up-1", pull: 23, authorId: maya, at: ago(0.3) }] : [] },
      reviews: { create: [[0, 21], [1, 22], [1, 23], [3, 21], [3, 22], [3, 24]].flatMap(([person, pull], index) => (ids[person!] ? [{ id: `made-up-${index}`, pull: pull!, reviewerId: ids[person!]!, submittedAt: ago(0.2) }] : [])) },
    },
  });
}

/**
 * The repos of the teams that share a project with another: the platform's, which two teams have together, and the one of the Day Larks.
 * Some features wait for one of another team ("Blocked by" on GitHub). A repo that's there already stays as it is.
 */
async function seedOtherRepos(): Promise<void> {
  const larks = await db.team.findFirst({ where: { name: "Day Larks", cohort: { slug: COHORT_SLUG } }, select: { semesterId: true } });
  if (!larks || (await db.gitHubRepo.count({ where: { id: { in: ["made-up-platform", "made-up-meter"] } } })) > 0) return;
  const next = await db.classSession.findFirst({ where: { section: { semesterId: larks.semesterId, slug: "friday" }, startsAt: { gt: new Date() } }, orderBy: { startsAt: "asc" }, select: { week: true } });
  const week = next?.week ?? 3;
  const ago = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  /** Title, weeks from the next class, whether it's done, and its team's label in the shared repo. */
  type Row = [string, number, boolean, string?];
  const repos: { id: string; fullName: string; issues: Row[] }[] = [
    { id: "made-up-meter", fullName: "example-day-larks/noise-meter", issues: [["Measure for ten seconds", 0, true], ["Send readings to the map", 1, false], ["Ask before using the microphone", 2, false], ["Readings by room", 4, false]] },
    { id: "made-up-platform", fullName: "example-ctp/platform", issues: [["Badge pages", 0, true, "module: badges"], ["Badges for a finished week", 1, false, "module: badges"], ["Share a badge", 3, false, "module: badges"], ["Week list", 0, true, "module: homework"], ["Tell when a week is done", 1, false, "module: homework"], ["Homework calendar", 3, false, "module: homework"]] },
  ];
  for (const { id, fullName, issues } of repos) {
    const ahead = [...new Set(issues.map(([, at]) => at))];
    await db.gitHubRepo.create({
      data: {
        id, installationId: "made-up", fullName, private: false,
        milestones: { create: ahead.map((at) => ({ number: at + 1, week: week + at, issues: issues.filter((one) => one[1] === at).length, changedAt: ago(1) })) },
        issues: { create: issues.map(([title, at, done, label], index) => ({ number: index + 1, pull: false, title, labels: ["type: feature", ...(label ? [label] : [])], milestone: at + 1, assigneeIds: [], openedAt: ago(6), closedAt: done ? ago(0.5) : null, changedAt: ago(0.5) })) },
      },
    });
  }
  // The badge waits for the homework, and two features of the map wait for the meter.
  const blocks = [["made-up-platform", 2, "made-up-platform", 5], ["made-up", 8, "made-up-meter", 2], ["made-up", 3, "made-up-meter", 2]] as const;
  if ((await db.gitHubRepo.count({ where: { id: "made-up" } })) > 0) await db.gitHubBlock.createMany({ data: blocks.map(([repoId, number, byRepoId, byNumber]) => ({ repoId, number, byRepoId, byNumber })), skipDuplicates: true });
}

/** Open pull requests of the connected teams: some without a review, some with one, and a draft. Maya reviewed one of the Day Larks. What's there already stays as it is. */
async function seedPullsToReview(): Promise<void> {
  const ago = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const maya = await db.account.findFirst({ where: { providerId: "github", user: { githubLogin: "example-maya-okafor" } }, select: { accountId: true } });
  const someone = "made-up-reviewer";
  /** Its repo and number, title, its team's label in the shared repo, who reviewed it, and whether it's a draft. */
  const PULLS: [string, number, string, string | null, string | null, boolean][] = [
    ["made-up-meter", 21, "Show the level in words", null, null, false], ["made-up-meter", 22, "Measure for ten seconds, and say when it's done", null, maya?.accountId ?? someone, false], ["made-up-meter", 23, "Readings by room", null, null, true],
    ["made-up-platform", 21, "Badges for a finished week", "module: badges", null, false], ["made-up-platform", 22, "Bigger badge pictures", "module: badges", someone, false],
    ["made-up-platform", 23, "Tell when a week is done", "module: homework", null, false], ["made-up-platform", 24, "Shorter week list", "module: homework", someone, false],
  ];
  const there = (await db.gitHubRepo.findMany({ where: { id: { in: ["made-up-meter", "made-up-platform"] } }, select: { id: true } })).map(({ id }) => id);
  const pulls = PULLS.filter(([repoId]) => there.includes(repoId));
  await db.gitHubIssue.createMany({ data: pulls.map(([repoId, number, title, label, , draft]) => ({ repoId, number, pull: true, title, labels: label ? [label] : [], assigneeIds: [], authorId: "made-up-author", draft, openedAt: ago(2), changedAt: ago(1) })), skipDuplicates: true });
  await db.gitHubReview.createMany({ data: pulls.flatMap(([repoId, pull, , , reviewerId]) => (reviewerId ? [{ id: `${repoId}-${pull}`, repoId, pull, reviewerId, submittedAt: ago(0.2) }] : [])), skipDuplicates: true });
}

/** Two keys for the models that only `pnpm homework:router` knows, for the hosted project of the Night Owls. */
async function seedTeamKeys(): Promise<number> {
  const team = await db.team.findFirst({ where: { name: "Night Owls", cohort: { slug: "c12" } }, select: { id: true } });
  if (!team) return 0;
  const keys = [{ routerId: "00000009", environment: KeyEnvironment.PRODUCTION }, { routerId: "0000000a", environment: KeyEnvironment.STAGING }];
  await db.routerKey.createMany({ data: keys.map((key) => ({ ...key, kind: RouterKeyKind.MODELS, teamId: team.id })), skipDuplicates: true });
  return keys.length;
}

/** Claude Code keys that only `pnpm homework:router` knows, Maya's first. */
async function seedRouterKeys(): Promise<number> {
  const fellows = await db.user.findMany({ where: { email: { endsWith: "@example.com" }, role: Role.FELLOW }, select: { id: true, githubLogin: true }, orderBy: { email: "asc" } });
  const mayaFirst = fellows.sort((a, b) => Number(b.githubLogin === "example-maya-okafor") - Number(a.githubLogin === "example-maya-okafor")).slice(0, 6);
  await db.routerKey.createMany({ data: mayaFirst.map(({ id: userId }, index) => ({ routerId: `0000000${index + 1}`, kind: RouterKeyKind.CODE, userId })), skipDuplicates: true });
  // A second one for Maya, which shares the limits of the first and so its backend.
  const maya = mayaFirst.find(({ githubLogin }) => githubLogin === "example-maya-okafor");
  if (maya) await db.routerKey.createMany({ data: [{ routerId: "0000000b", kind: RouterKeyKind.MODELS, name: "Practice project", userId: maya.id }], skipDuplicates: true });
  return mayaFirst.length;
}

/**
 * The made-up partner account of `pnpm homework:router`: the seeded EPL partner owns it, and two of the
 * fellows' keys use it. Four others did until a few days ago. Someone on staff owns another one.
 */
async function seedBackends(partnerId: string, staffId: string): Promise<number> {
  const backend = "anthropic:abc";
  await db.backendOwner.createMany({ data: [{ backend, userId: partnerId, kind: "PARTNER" }, { backend: "anthropic:own", userId: staffId, kind: "STAFF" }], skipDuplicates: true });
  if ((await db.backendKey.count({ where: { backend } })) > 0) return 0;
  const keys = await db.routerKey.findMany({ where: { routerId: { in: ["00000001", "00000002", "00000003", "00000004", "00000005", "00000006", "0000000b"] } }, orderBy: { routerId: "asc" }, select: { routerId: true, userId: true } });
  const day = (ago: number) => new Date(Date.now() - ago * 24 * 60 * 60 * 1000);
  const second = keys.find(({ routerId }) => routerId === "0000000b");
  if (second) await db.backendKey.create({ data: { backend, routerId: second.routerId, userId: second.userId, fellow: true, addedAt: day(20) } });
  await db.backendKey.createMany({ data: keys.filter((key) => key !== second).map(({ routerId, userId }, index) => ({ backend, routerId, userId, fellow: true, addedAt: day(100 - index * 3), removedAt: ["00000001", "00000003"].includes(routerId) ? null : day(3 + index) })) });
  return keys.length;
}

/**
 * Two sections of fake people, and the example homework, published. It goes
 * through the same checks and import as the real homework, so a broken example
 * stops the seed. An instructor still publishes the real one by hand.
 */
async function seedHomework(): Promise<number> {
  const people = await db.user.findMany({
    where: { email: { endsWith: "@example.com" }, githubLogin: { not: null } },
    select: { role: true, githubLogin: true, cohortMemberships: { select: { tracks: { select: { track: true, semester: { select: { slug: true } } } } } } },
    orderBy: { email: "asc" },
  });
  const isWebDevFellow = (person: (typeof people)[number]) => person.role === "FELLOW" && person.cohortMemberships.some(({ tracks }) => tracks.some(({ track, semester }) => track === "WEB_DEV" && semester.slug === HOMEWORK_SEMESTER_SLUG));
  const maya = "example-maya-okafor";
  const fellows = people.filter(isWebDevFellow).map(({ githubLogin }) => githubLogin!).filter((login) => login !== maya);
  const sections = fakeSections({ fellows: [maya, ...fellows], fridayTas: ["example-priya-nair", "example-jonah-weiss"], tuesdayTas: ["example-daniel-park"], instructors: ["example-carlos-benitez", "example-ines-duarte"] }, new Date());
  // Whoever tests with their own account stays in their section, whatever their GitHub login looks like.
  const madeUp = people.map(({ githubLogin }) => githubLogin!);
  const saved = await saveSections(db as unknown as Db, sections, { mayRemove: madeUp });
  if (!saved.ok) throw new Error(saved.message);

  const folder = process.env.HOMEWORK_DIR || fileURLToPath(new URL("../examples/homework", import.meta.url));
  const folders = readProblemFolders(folder);
  const parsed = parseProblems(folders);
  if (!parsed.ok) throw new Error(`The homework in ${folder} has mistakes:\n${JSON.stringify(parsed.errors, null, 2)}`);
  const broken = await checkSolutions(parsed.problems.map((problem, index) => ({ problem, disk: folders[index]! })));
  if (Object.keys(broken).length > 0) throw new Error(`The solutions in ${folder} don't pass their tests:\n${JSON.stringify(broken, null, 2)}`);
  const result = await importProblems(db as unknown as Db, parsed.problems);
  if (!result.ok) throw new Error(result.errors.join("\n"));
  const friday = await db.section.findFirstOrThrow({ where: { slug: "friday", semester: { slug: HOMEWORK_SEMESTER_SLUG } }, select: { id: true } });
  const quizzes = new Set(parsed.problems.filter(({ quiz }) => quiz).map(({ slug }) => slug));
  for (const { versionId, slug } of result.problems) {
    // A quiz is open in one section, so there's one to try and one to open. Whoever closed it by hand keeps it closed.
    const published = await publishVersion(db as unknown as Db, versionId, null, quizzes.has(slug) ? { sectionIds: [friday.id] } : {});
    if (published === "quiz-closed") continue;
    if (published === "opens-after") throw new Error(`${slug} opens after a problem that isn't published yet and isn't in ${folder}. Put that one in the folder too.`);
    if (published !== "published" && published !== "already") throw new Error(`${slug} couldn't be published: ${published}.`);
  }

  await seedSubmissions(maya, madeUp);
  await seedAttendance(madeUp);
  await seedProjects(maya, madeUp);
  await seedVoice();
  return result.problems.length;
}

const SEED_DRAWING = {
  nodes: [
    { id: "people", position: { x: 0, y: 0 }, data: { label: "people", kind: "table", columns: ["id", "name", "phone"] } },
    { id: "pets", position: { x: 280, y: 0 }, data: { label: "pets", kind: "table", columns: ["id", "name", "weight"] } },
  ],
  edges: [{ id: "pets-to-people", source: "pets", target: "people", label: "belongs to" }],
} satisfies Diagram;

/** Made-up claims, so there's something to read next to a fellow's level. */
const SEED_ENTRIES: Claims[] = [
  {
    agents: { text: "I had the agent explain its plan before it changed anything, and caught that it would have deleted a test.", link: "", turns: "Me: Before you change a file, tell me which ones and why.\nAgent: I'll remove the slow test and update the list.\nMe: Keep the test. Make it faster instead." },
    execution: { text: "I finished the list of lost umbrellas, with tests for an empty list.", link: "https://example.com/pulls/12" },
    ownership: { text: "I split the page into three issues, and told my team on Tuesday that the last one would slip.", link: "https://example.com/issues/7" },
    collaboration: { text: "My review found a button that did nothing on a phone.", link: "https://example.com/pulls/15" },
    kudos: { noOne: true, people: [] },
  },
  {
    agents: { text: "I asked for two ways to do it and picked the one with less code.", link: "", picked: [{ from: "session", turns: [{ who: "You", text: "Show me two ways, without writing them yet." }, { who: "Agent", text: "One keeps a list, the other asks each time." }, { who: "You", text: "The second one. The list would get old." }] }] },
    execution: { text: "Search works, and I wrote down what I left out.", link: "https://github.com/example-night-owls/study-map/pull/21" },
    ownership: { text: "Nothing strong this week. Next week I take the deploy.", link: "" },
    collaboration: { text: "I wrote up why we don't store photos.", link: "https://example.com/issues/18" },
    kudos: { noOne: false, people: [{ who: "Priya Nair", helpedWith: "naming things in the database", now: "my tables say what they hold" }] },
  },
];

/**
 * Some made-up work, so the section grid has something in it: every fellow in
 * the Friday section gets a different mix. Work someone did by hand on the same
 * item is left alone, and so is everyone who isn't made up.
 */
async function seedSubmissions(maya: string, madeUp: string[]): Promise<void> {
  const [items, members] = await Promise.all([
    db.homeworkItem.findMany({ where: { semester: { slug: HOMEWORK_SEMESTER_SLUG }, week: 1, slug: { in: ["longest-name", "thirsty-plants", "library-hold"] } }, orderBy: { position: "asc" }, include: { versions: { where: { publishedAt: { not: null } }, orderBy: { number: "desc" }, take: 1, include: { starters: true } } } }),
    db.sectionMember.findMany({ where: { role: "FELLOW", githubLogin: { in: madeUp }, section: { slug: "friday", semester: { slug: HOMEWORK_SEMESTER_SLUG } } }, orderBy: { githubLogin: "asc" } }),
  ]);
  const people = await db.user.findMany({ where: { githubLogin: { in: members.map(({ githubLogin }) => githubLogin) } }, select: { id: true, githubLogin: true } });
  const due = await db.classSession.findFirstOrThrow({ where: { week: 2, section: { slug: "friday", semester: { slug: HOMEWORK_SEMESTER_SLUG } } } });
  const day = 24 * 60 * 60 * 1000;
  const others = people.filter(({ githubLogin }) => githubLogin !== maya).sort((a, b) => a.githubLogin!.localeCompare(b.githubLogin!));

  const write = async (id: string, userId: string, item: (typeof items)[number], state: "started" | "turned-in" | "late") => {
    const existing = await db.submission.findUnique({ where: { itemId_userId: { itemId: item.id, userId } }, select: { id: true, version: { include: { starters: true } } } });
    if (existing && existing.id !== id) return;
    // Work stays on the version it was started with, so its code has to come from there too.
    const version = existing?.version ?? item.versions[0];
    if (!version) return;
    const python = version.starters.find(({ language }) => language === "PYTHON");
    const work = {
      status: state === "started" ? ("DRAFT" as const) : ("SUBMITTED" as const),
      submittedAt: state === "started" ? null : new Date(due.startsAt.getTime() + (state === "late" ? 0.5 : -1) * day),
      body: python ? "" : "The person presses Hold, and the desk gets a note. Then someone has to find the book.",
      language: python ? ("PYTHON" as const) : null,
    };
    await db.submission.upsert({ where: { id }, update: work, create: { id, itemId: item.id, userId, versionId: version.id, ...work } });
    if (python) {
      const code = `${python.code}\n# A first try.\n`;
      await db.codeDraft.upsert({ where: { submissionId_language: { submissionId: id, language: "PYTHON" } }, update: { code }, create: { submissionId: id, language: "PYTHON", code } });
    }
  };

  const writeDrawing = async (id: string, userId: string, submittedAt: Date) => {
    const item = await db.homeworkItem.findFirst({ where: { semester: { slug: HOMEWORK_SEMESTER_SLUG }, slug: "vet-office", diagrams: { not: "NONE" } }, select: { id: true, versions: { where: { publishedAt: { not: null } }, orderBy: { number: "desc" }, take: 1, select: { id: true } } } });
    if (!item?.versions[0] || (await db.submission.findFirst({ where: { itemId: item.id, userId, id: { not: id } } }))) return;
    const work = { status: "SUBMITTED" as const, submittedAt };
    await db.submission.upsert({ where: { id }, update: work, create: { id, itemId: item.id, userId, versionId: item.versions[0].id, ...work } });
    const answer = { title: "The vet's cards", diagram: SEED_DRAWING, explanation: "A pet points at its person, so the number to call is one step away." };
    await db.designAnswer.upsert({ where: { submissionId_position: { submissionId: id, position: 1 } }, update: answer, create: { submissionId: id, position: 1, ...answer } });
  };

  const excuse = async (id: string, userId: string, item: (typeof items)[number], reason: string, status: "ASKED" | "APPROVED") => {
    if ((await db.excuseRequest.findFirst({ where: { itemId: item.id, userId, id: { not: id } } })) || (await db.submission.findFirst({ where: { itemId: item.id, userId } }))) return;
    await db.excuseRequest.upsert({ where: { id }, update: {}, create: { id, itemId: item.id, userId, reason, status } });
  };

  /** Flags work of the seed's own to share in class. A flag that's already there stays as it is. */
  const share = async (submissionId: string, note: string) => {
    const submission = await db.submission.findUnique({ where: { id: submissionId }, select: { item: { select: { kind: true } } } });
    if (submission && canBeShared(submission.item.kind)) await db.shareFlag.upsert({ where: { submissionId }, update: {}, create: { submissionId, note } });
  };

  /** Weekly entries of week 1, for every other fellow. Maya has hers for both weeks, and two of them name her. */
  const writeEntries = async (mayaId: string | undefined, others: string[], due: Date) => {
    // The first two picked Maya from the list, so Maya reads theirs too. The third only typed the name.
    const to = mayaId && (await db.profile.findUnique({ where: { userId: mayaId }, select: { publicId: true } }))?.publicId;
    const entries = await db.homeworkItem.findMany({ where: { semester: { slug: HOMEWORK_SEMESTER_SLUG }, kind: "ENTRY", week: { in: [1, 2] } }, orderBy: { week: "asc" }, include: { versions: { where: { publishedAt: { not: null } }, orderBy: { number: "desc" }, take: 1 } } });
    const save = async (id: string, userId: string, week: number, claims: Claims, submittedAt: Date) => {
      const item = entries.find((one) => one.week === week);
      if (!item?.versions[0] || (await db.submission.findFirst({ where: { itemId: item.id, userId, id: { not: id } } }))) return;
      const work = { status: "SUBMITTED" as const, submittedAt, claims };
      await db.submission.upsert({ where: { id }, update: work, create: { id, itemId: item.id, userId, versionId: item.versions[0].id, ...work } });
    };
    const before = (days: number) => new Date(due.getTime() - days * day);
    for (const [index, week] of [1, 2].entries()) if (mayaId) await save(`seed-entry-maya-${week}`, mayaId, week, SEED_ENTRIES[index]!, new Date(Math.min(before(1 - index * 7).getTime(), Date.now())));
    // One of Maya's parts still waits for her. An answer that's there already stays as it is.
    const [answered] = SEED_ENTRIES;
    const first = await db.submission.findUnique({ where: { id: "seed-entry-maya-1" }, select: { id: true, submittedAt: true, _count: { select: { feedback: true } } } });
    if (first?.submittedAt && first._count.feedback === 0) await db.evidenceFeedback.create({ data: { submissionId: first.id, part: "collaboration", accepted: false, notYet: true, note: "What came out of it? Link the review or the decision.", words: wordsOf(answered!, "collaboration"), claim: answered!.collaboration, at: new Date(first.submittedAt.getTime() + 60_000) } });
    for (const [index, userId] of others.entries()) {
      if (index % 2 === 1) continue;
      const kudos = index < 3 ? { noOne: false, people: [{ who: "Maya Okafor", helpedWith: "reading a failing test", now: "I start from the first line that's red", ...(index < 2 && to && { to }) }] } : { noOne: true, people: [] };
      await save(`seed-entry-other-${index + 1}`, userId, 1, { ...SEED_ENTRIES[1]!, kudos }, before(1));
    }
  };

  const mayaId = people.find(({ githubLogin }) => githubLogin === maya)?.id;
  if (mayaId && items[0]) await write("seed-submission-maya-1", mayaId, items[0], "started");
  if (mayaId && items[1]) await write("seed-submission-maya-2", mayaId, items[1], "turned-in");
  if (others[0] && items[0]) await write("seed-submission-other-1", others[0].id, items[0], "turned-in");
  await writeEntries(mayaId, others.map(({ id }) => id), due.startsAt);
  await share("seed-submission-maya-2", "Show us how you picked what to loop over.");
  await share("seed-submission-other-1", "");
  if (others[0]) await writeDrawing("seed-submission-other-drawing", others[0].id, new Date(due.startsAt.getTime() + day));
  const states = ["turned-in", "started", null, "turned-in", "late", "turned-in", null] as const;
  for (const [row, person] of others.slice(1).entries()) {
    for (const [column, item] of items.entries()) {
      const state = states[(row * 3 + column) % states.length];
      if (state) await write(`seed-submission-${row + 2}-${column + 1}`, person.id, item, state);
      else if (row < 3) await excuse(`seed-excuse-${row + 2}-${column + 1}`, person.id, item, row === 0 ? "I was away for a family thing." : "My laptop was in for repair.", row === 0 ? "ASKED" : "APPROVED");
    }
  }
}

/**
 * Who was in the Friday section's first classes: Week 1 is confirmed, Week 2 waits for that, and someone is excused from Week 3 ahead.
 * A class that has marks already is left alone.
 */
async function seedAttendance(madeUp: string[]): Promise<void> {
  const [classes, members] = await Promise.all([
    db.classSession.findMany({ where: { week: { in: [1, 2, 3] }, section: { slug: "friday", semester: { slug: HOMEWORK_SEMESTER_SLUG } } }, select: { id: true, week: true, startsAt: true, _count: { select: { marks: true } } } }),
    db.sectionMember.findMany({ where: { role: "FELLOW", userId: { not: null }, githubLogin: { in: madeUp }, section: { slug: "friday", semester: { slug: HOMEWORK_SEMESTER_SLUG } } }, orderBy: { githubLogin: "asc" }, select: { userId: true, githubLogin: true } }),
  ]);
  const here = { state: "HERE" as const };
  const looks = [here, { ...here, tookPart: true }, { state: "ABSENT" as const, excused: false }, { ...here, cameraOff: true, cameraExcused: true }, { state: "LATE" as const }, { state: "ABSENT" as const, excused: true, reason: "A family thing." }];
  for (const { id: classSessionId, week, startsAt, _count } of classes) {
    if (_count.marks > 0) continue;
    // Maya was there every time, and forgot the camera in Week 1.
    const marks = members.map(({ userId, githubLogin }, index) => ({ classSessionId, userId: userId!, ...(githubLogin === "example-maya-okafor" ? { ...here, tookPart: true, ...(week === 1 ? { cameraOff: true, cameraExcused: false } : {}) } : looks[(index + week) % looks.length]!) }));
    const ahead = members.slice(-1).map(({ userId }) => ({ classSessionId, userId: userId!, excused: true, reason: "A trip that was planned before the semester." }));
    await db.attendanceMark.createMany({ data: week === 3 ? ahead : marks });
    if (week === 1) await db.classSession.update({ where: { id: classSessionId }, data: { confirmedAt: new Date(startsAt.getTime() + 2 * 60 * 60 * 1000) } });
  }
}

const SEED_CHOICES = [
  { title: "Platform team", about: "Build a part of this platform with staff and other fellows." },
  { title: "Garden map", about: "A made-up nonprofit wants a map of community gardens with room for volunteers." },
  { title: "Bike shop calendar", about: "" },
];
const SEED_PITCHES = [
  { title: "Leftover lunch", problem: "My office throws food away after every meeting, and people one floor up buy lunch.", audience: "Anyone who works in a big building", canDo: ["Post what's left, with a photo", "See what's near them now", "Say that it's gone"], solo: false, lookingFor: "Two people, and one who likes design", credit: "NO" as const },
  { title: "Laundry line", problem: "Nobody in my building knows when a machine is free, so we all walk down three times.", audience: "Neighbors who share a laundry room", canDo: ["See which machines are free", "Get a message when theirs is done", "Report a broken one"], solo: true, lookingFor: "", credit: "YES" as const },
];

/**
 * Pitches, rankings and a voting list in the Friday section. Maya wrote about her idea and has done neither, so there's
 * something to try. Tuesday's list is empty, to copy one. What someone did by hand stays, apart from dates that are over.
 */
async function seedProjects(maya: string, madeUp: string[]): Promise<void> {
  const semester = { slug: HOMEWORK_SEMESTER_SLUG };
  const newest = { where: { publishedAt: { not: null } }, orderBy: { number: "desc" }, take: 1, select: { id: true } } as const;
  const [item, idea, sections, members] = await Promise.all([
    db.homeworkItem.findFirst({ where: { semester, kind: "PITCH" }, select: { id: true, versions: newest } }),
    db.homeworkItem.findFirst({ where: { semester, slug: "your-idea" }, select: { id: true, versions: newest } }),
    db.section.findMany({ where: { semester, slug: { in: ["friday", "tuesday"] } }, orderBy: { slug: "asc" }, select: { id: true, slug: true, _count: { select: { projects: true } } } }),
    db.sectionMember.findMany({ where: { role: "FELLOW", userId: { not: null }, githubLogin: { in: madeUp }, section: { slug: "friday", semester } }, orderBy: { githubLogin: "asc" }, select: { userId: true, githubLogin: true } }),
  ]);
  const friday = sections.find(({ slug }) => slug === "friday");
  if (!item?.versions[0] || !friday) return;
  const itemId = item.id;
  const now = new Date();
  const inDays = (days: number) => new Date(new Date(now.getTime() + days * 24 * 60 * 60 * 1000).setUTCHours(22, 0, 0, 0));
  for (const { id: sectionId, slug } of sections) {
    const dates = slug === "friday" ? { pitchesDueAt: inDays(3), votesDueAt: inDays(5) } : { pitchesDueAt: inDays(7), votesDueAt: inDays(9) };
    await db.projectDates.createMany({ data: { itemId, sectionId, ...dates }, skipDuplicates: true });
    await db.projectDates.updateMany({ where: { itemId, sectionId, votesDueAt: { lt: now } }, data: dates });
  }
  if (friday._count.projects === 0) await db.projectChoice.createMany({ data: SEED_CHOICES.map((choice, index) => ({ ...choice, sectionId: friday.id, position: index + 1 })) });

  const mayaId = members.find(({ githubLogin }) => githubLogin === maya)?.userId;
  const at = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const turnedIn = (userId: string) => ({ itemId, userId, versionId: item.versions[0]!.id, status: "SUBMITTED" as const, submittedAt: at });
  if (mayaId && idea?.versions[0]) await db.submission.createMany({ data: { itemId: idea.id, userId: mayaId, versionId: idea.versions[0].id, status: "SUBMITTED", submittedAt: at, body: "My aunt runs a small repair shop and writes every job on paper. When someone calls to ask if their toaster is done, she looks through a whole box of notes." }, skipDuplicates: true });

  const others = members.filter(({ githubLogin }) => githubLogin !== maya).map(({ userId }) => userId!);
  // All of it or none, so a seed that stopped in between starts again here.
  await db.$transaction(async (tx) => {
    if ((await tx.projectPitch.count({ where: { itemId } })) + (await tx.projectVote.count({ where: { itemId } })) > 0) return;
    const writers = others.slice(0, SEED_PITCHES.length);
    const pitches: { id: string }[] = [];
    for (const [index, userId] of writers.entries()) pitches.push(await tx.projectPitch.create({ data: { itemId, userId, ...SEED_PITCHES[index]! }, select: { id: true } }));
    const choices = await tx.projectChoice.findMany({ where: { sectionId: friday.id }, orderBy: { position: "asc" }, select: { id: true } });
    const [platform, garden, bikes] = choices.map(({ id }) => ({ choiceId: id }));
    const [lunch, laundry] = pitches.map(({ id }) => ({ pitchId: id }));
    const prep = { prep: true };
    // The second one pitched for class credit, so that's their project and they rank nothing.
    const votes = [
      { userId: others[0], ranks: [lunch, platform, garden, prep], reason: "It's my own idea.", work: ["FRONT_END" as const], credit: "NO" as const },
      { userId: others[2], ranks: [lunch, garden, platform, laundry], reason: "I see the same thing at my job every week.", work: ["BACK_END" as const], credit: "YES" as const },
      { userId: others[3], ranks: [platform, lunch, garden, bikes], reason: "I want to work on something people use already.", teammates: "Someone who has done a database before", work: ["FRONT_END" as const, "AI" as const], credit: "NOT_SURE" as const },
      // Class credit needs a project, so the page with everyone's picks points this one out.
      { userId: others[4], ranks: [prep, platform, lunch, garden], reason: "I have three interviews in March.", work: [], credit: "YES" as const },
      { userId: others[5], ranks: [garden, prep, platform, lunch], reason: "My block has two of these gardens.", work: ["FRONT_END" as const], credit: "NO" as const },
      { userId: others[6], ranks: [platform, garden, prep, lunch], reason: "I use this platform every week.", work: ["BACK_END" as const], credit: "NO" as const },
      { userId: others[7], ranks: [bikes, platform, lunch, prep], reason: "I fix bikes.", work: ["AI" as const], credit: "NO" as const },
      // These aren't on a team yet, so there's a draft to try. The last fellow of the section hasn't ranked anything.
      { userId: others[11], ranks: [lunch, garden, bikes, platform], reason: "I'd use it at my own office.", work: ["FRONT_END" as const], credit: "NO" as const },
      { userId: others[12], ranks: [garden, lunch, platform, bikes], reason: "I volunteer in one on Saturdays.", work: ["BACK_END" as const], credit: "YES" as const },
      { userId: others[13], ranks: [lunch, platform, garden, prep], reason: "Food waste is what I care about.", work: ["AI" as const], credit: "NO" as const },
      { userId: others[14], ranks: [garden, bikes, lunch, platform], reason: "I like maps.", work: ["FRONT_END" as const], credit: "NOT_SURE" as const },
      { userId: others[15], ranks: [lunch, garden, prep, bikes], reason: "It could be done by March.", work: ["BACK_END" as const], credit: "NO" as const },
      { userId: others[16], ranks: [garden, platform, bikes, lunch], reason: "My grandmother has a plot there.", work: ["AI" as const], credit: "NO" as const },
      { userId: others[17], ranks: [bikes, garden, lunch, platform], reason: "I bike to class.", work: ["FRONT_END" as const], credit: "NO" as const },
      { userId: others[18], ranks: [prep, lunch, garden, bikes], reason: "I start interviewing in February.", work: [], credit: "NO" as const },
    ].flatMap(({ userId, ...rest }) => (userId ? [{ userId, ...rest }] : []));
    await tx.projectVote.createMany({ data: votes.map(({ ranks: _ranks, ...rest }) => ({ itemId, ...rest })) });
    await tx.projectRank.createMany({ data: votes.flatMap(({ userId, ranks }) => ranks.flatMap((pick, index) => (pick ? [{ itemId, userId, place: index + 1, ...pick }] : []))) });
    await tx.submission.createMany({ data: [...new Set([...writers.slice(1), ...votes.map(({ userId }) => userId)])].map(turnedIn), skipDuplicates: true });
  });
}

/** Made-up counts for the voice part of the Homework AI page. Always in the last days, so there's something to see. */
async function seedVoice(): Promise<void> {
  const work = await db.submission.findMany({ where: { id: { in: ["seed-submission-maya-1", "seed-submission-maya-2", "seed-submission-other-1"] } }, orderBy: { id: "asc" }, select: { itemId: true, userId: true } });
  const rows = work.flatMap(({ itemId, userId }, person) =>
    Array.from({ length: 6 - person }, (_, index) => {
      const id = `seed-voice-${person}-${index}`;
      const createdAt = new Date(Date.now() - (index + 1) * 20 * 60 * 60 * 1000);
      // One came back without its cost.
      const counts = index % 2 === 0 ? { kind: "QUESTION" as const, seconds: 7 + index * 3, estUsd: index === 4 ? null : 0.0001 } : { kind: "REPLY" as const, characters: 180 + index * 35, credits: 90 + index * 18 };
      return { id, itemId, userId, createdAt, ...counts };
    }),
  );
  for (const { id, ...row } of rows) await db.voiceUse.upsert({ where: { id }, update: row, create: { id, ...row } });
}

/** Someone whose account staff removed, so the Closed list on the People page has somebody in it. */
async function seedClosedAccount(staffId: string): Promise<void> {
  const id = "seed-closed-account";
  const closed = { name: "Noor Haddad", email: "noor.haddad@example.com", githubLogin: "example-noor-haddad", role: Role.FELLOW, status: UserStatus.CLOSED };
  await db.user.upsert({ where: { id }, update: closed, create: { id, emailVerified: true, ...closed } });
  await db.auditLog.upsert({
    where: { id: "seed-closed-account-entry" },
    update: { note: "Asked us to close it." },
    create: { id: "seed-closed-account-entry", actorId: staffId, action: "user.closed", targetType: "user", targetId: id, metadata: { keys: 0, cohorts: [], sections: [], organizations: [] }, note: "Asked us to close it." },
  });
  const item = await db.homeworkItem.findFirst({ where: { semester: { slug: HOMEWORK_SEMESTER_SLUG }, slug: "library-hold" }, select: { id: true, versions: { where: { publishedAt: { not: null } }, orderBy: { number: "desc" }, take: 1, select: { id: true } } } });
  if (!item?.versions[0]) return;
  const work = { status: "SUBMITTED" as const, submittedAt: new Date("2027-01-30T17:00:00Z"), body: "Pressing Hold puts the person on a list for that book, and the next one in line gets a note." };
  await db.submission.upsert({ where: { id: "seed-submission-closed" }, update: work, create: { id: "seed-submission-closed", itemId: item.id, versionId: item.versions[0].id, userId: id, ...work } });
}

type SeedSemester = { slug: string; startsOn: string; endsOn: string };
/** A cohort is a year, with a fall and a spring semester. */
async function seedCohort({ name, slug }: { name: string; slug: string }, fall: SeedSemester, spring: SeedSemester): Promise<{ id: string }> {
  const data = { name, startsOn: new Date(fall.startsOn), endsOn: new Date(spring.endsOn) };
  const cohort = await db.cohort.upsert({ where: { slug }, update: data, create: { slug, ...data }, select: { id: true } });
  for (const [term, { slug: address, startsOn, endsOn }] of [[Term.FALL, fall], [Term.SPRING, spring]] as const) {
    const days = { startsOn: new Date(startsOn), endsOn: new Date(endsOn) };
    await db.semester.upsert({ where: { cohortId_term: { cohortId: cohort.id, term } }, update: days, create: { cohortId: cohort.id, term, slug: address, ...days } });
  }
  return cohort;
}

/** The track someone has in each semester of a cohort. Without one they have none. */
async function seedTracks(membershipId: string, cohortId: string, tracks: Record<Term, Track | null>): Promise<void> {
  for (const { id: semesterId, term } of await db.semester.findMany({ where: { cohortId }, select: { id: true, term: true } })) {
    const track = tracks[term];
    if (track === null) await db.semesterTrack.deleteMany({ where: { membershipId, semesterId } });
    else await db.semesterTrack.upsert({ where: { membershipId_semesterId: { membershipId, semesterId } }, update: { track }, create: { membershipId, semesterId, track } });
  }
}

async function main(): Promise<void> {
  await assertNoRealPeoplesDatabase();

  const cohort = await seedCohort({ name: "C12", slug: COHORT_SLUG }, { slug: "c12-fall", startsOn: "2026-08-31", endsOn: "2026-12-18" }, { slug: HOMEWORK_SEMESTER_SLUG, startsOn: fakeSpringStart(new Date()), endsOn: "2027-05-14" });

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
      update: { name: seed.name, role: seed.role, extraRoles: seed.extraRoles ?? [], githubLogin: seed.githubLogin, emailVerified: true, status: "ACTIVE" },
      create: {
        name: seed.name,
        email: seed.email,
        emailVerified: true,
        role: seed.role,
        extraRoles: seed.extraRoles ?? [],
        githubLogin: seed.githubLogin,
      },
    });
    users[seed.key] = user;
    await seedStaffAccess(user.id, seed.role);
    await seedTeaching(user.id, seed.teaches);

    const profileData = {
      publicId: seed.profile.publicId,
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

  // Cohort memberships: fellow and mentor in C12, staff as cohort staff.
  const cohortMemberships = [
    { userId: users.fellow.id, role: Role.FELLOW, track: Track.WEB_DEV },
    { userId: users.mentor.id, role: Role.MENTOR, track: null },
    { userId: users.staff.id, role: Role.STAFF, track: null },
  ];
  for (const m of cohortMemberships) {
    const { id } = await db.cohortMembership.upsert({
      where: { userId_cohortId: { userId: m.userId, cohortId: cohort.id } },
      update: { role: m.role },
      create: { userId: m.userId, cohortId: cohort.id, role: m.role },
    });
    await seedTracks(id, cohort.id, { FALL: m.track, SPRING: m.track });
  }

  // The partner works with the current cohort.
  const partnerCohort = { userId: users.epl.id, cohortId: cohort.id };
  await db.partnerCohort.upsert({ where: { userId_cohortId: partnerCohort }, update: {}, create: partnerCohort });

  // Organization memberships: EPL partner lead at the partner org,
  // alumni working at the employer.
  const orgMemberships = [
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

  // One pending invitation: a new fellow, by email, for C12. Fixed id keeps it idempotent.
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

  const pastCohort = await seedCohort({ name: "C11", slug: PAST_COHORT_SLUG }, { slug: "c11-fall", startsOn: "2025-09-02", endsOn: "2025-12-19" }, { slug: "spring-2026", startsOn: "2026-01-26", endsOn: "2026-05-15" });

  const fakePeople = await seedFakePeople({ [COHORT_SLUG]: cohort.id, [PAST_COHORT_SLUG]: pastCohort.id });

  const badges = await seedBadges();
  const routerKeys = await seedRouterKeys();
  const backendKeys = await seedBackends(users.epl.id, users.staff.id);
  const sampleEvents = await seedSampleEvents();
  await seedFlag();
  const homework = await seedHomework();
  await seedClosedAccount(users.staff.id);
  const teams = await seedTeams(cohort.id, users.epl.id);
  const teamKeys = await seedTeamKeys();

  const counts = await db.user.groupBy({ by: ["role"], _count: { _all: true } });
  console.log("seed ok:", {
    cohorts: 2,
    organizations: await db.organization.count(),
    generatedPeople: fakePeople,
    badges,
    routerKeys,
    teamKeys,
    backendKeys,
    sampleEvents,
    homework,
    teams,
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
