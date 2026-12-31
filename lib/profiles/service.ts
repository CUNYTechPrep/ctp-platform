// Profile database access. Every function takes the per-request Prisma client
// (withDb / withAuth); nothing here caches a client. Read rules: visibility is
// applied with canViewProfile() or visibleProfilesWhere() (visibility.ts).

import { Prisma } from "../../generated/prisma/client";
import type { Db } from "../auth/store";
import { hiddenByDrop } from "../cohorts/dropped";
import { hasRole, rolesOf, type Role } from "../roles";
import { PLACE_TRACKS } from "../semesters";
import type { ProfileInput } from "./validation";
import { profileData } from "./validation";
import { visibleProfilesWhere, type ProfileVisibility, type Viewer } from "./visibility";

export type ProfileRow = {
  id: string;
  userId: string;
  publicId: string;
  headline: string | null;
  bio: string | null;
  pronouns: string | null;
  location: string | null;
  avatarKey: string | null;
  websiteUrl: string | null;
  linkedinUrl: string | null;
  githubUrl: string | null;
  skills: string[];
  visibility: ProfileVisibility;
  updatedAt: Date;
};

const PROFILE_SELECT = {
  id: true,
  userId: true,
  publicId: true,
  headline: true,
  bio: true,
  pronouns: true,
  location: true,
  avatarKey: true,
  websiteUrl: true,
  linkedinUrl: true,
  githubUrl: true,
  skills: true,
  visibility: true,
  updatedAt: true,
} as const;

/**
 * The profile for a user, created if it does not exist. The database gives it a random
 * address. Two racing calls for the same user:
 * the loser's unique-violation reads the winner's row.
 */
export async function ensureProfile(db: Db, user: { id: string }): Promise<ProfileRow> {
  const existing = await db.profile.findUnique({ where: { userId: user.id }, select: PROFILE_SELECT });
  if (existing) return existing;
  try {
    return await db.profile.create({ data: { userId: user.id }, select: PROFILE_SELECT });
  } catch (error) {
    const winner = isUniqueViolation(error) ? await db.profile.findUnique({ where: { userId: user.id }, select: PROFILE_SELECT }) : null;
    if (!winner) throw error;
    return winner;
  }
}

/**
 * True for Prisma's unique-constraint error (P2002). Matched on the code rather
 * than the class: the app and the Node tests load separate generated clients,
 * so an instanceof check would miss errors from the other one.
 */
export function isUniqueViolation(error: unknown): boolean {
  return error instanceof Error && (error as { code?: unknown }).code === "P2002";
}

const STALE_MESSAGE = "This profile changed after the page loaded, for example in another tab. Copy your edits, reload the page, and apply them again.";

export type SaveResult =
  | { ok: true; profile: ProfileRow }
  | { ok: false; reason: "stale"; message: string };

/**
 * Saves the owner's profile. The input must already be parsed (profileSaveSchema
 * in the route). With expectedUpdatedAt, the save is a compare-and-swap
 * on the profile's version: a profile changed since the editor loaded (another tab,
 * or a picture change) is refused with reason "stale" and nothing is written.
 */
export async function saveProfile(
  db: Db,
  input: { userId: string; values: ProfileInput; expectedUpdatedAt?: Date },
): Promise<SaveResult> {
  const data = profileData(input.values);
  // The name is on the user and the rest on the profile, so both are saved or neither.
  const profile = await db.$transaction(async (tx) => {
    const { count } = await tx.profile.updateMany({ where: { userId: input.userId, ...(input.expectedUpdatedAt ? { updatedAt: input.expectedUpdatedAt } : {}) }, data });
    if (count !== 1) return null;
    await tx.user.update({ where: { id: input.userId }, data: { name: input.values.name } });
    return tx.profile.findUniqueOrThrow({ where: { userId: input.userId }, select: PROFILE_SELECT });
  });
  return profile ? { ok: true, profile } : { ok: false, reason: "stale", message: STALE_MESSAGE };
}

/** Whether this can be the address of a profile. The database only takes a UUID there. */
export const isPublicId = (value: string) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value);

/** Profile at an address with its owner and memberships, or null. Visibility is the caller's job. */
export async function findProfile(db: Db, publicId: string) {
  if (!isPublicId(publicId)) return null;
  return db.profile.findUnique({
    where: { publicId },
    select: {
      ...PROFILE_SELECT,
      user: {
        select: {
          id: true,
          name: true,
          role: true,
          extraRoles: true,
          status: true,
          // The ones others may see, and no others. The dashboard has the rest, for their owner.
          badges: { where: { shown: true }, select: { kind: true, level: true, shown: true } },
          cohortMemberships: {
            orderBy: { createdAt: "asc" },
            select: { role: true, tracks: PLACE_TRACKS.tracks, cohort: { select: { name: true, slug: true } } },
          },
          organizationMemberships: {
            orderBy: { createdAt: "asc" },
            select: { title: true, organization: { select: { name: true, slug: true, kind: true } } },
          },
        },
      },
    },
  });
}

export type DirectoryFilters = {
  /** Name search, case-insensitive substring. */
  q?: string;
  role?: Role;
  /** Cohort slug. */
  cohort?: string;
  /** 1-based page. */
  page?: number;
};

export const DIRECTORY_PAGE_SIZE = 24;

/** Who the directory has for a viewer. The list, its total and the count before filters all read it from here, so none of them counts somebody the viewer may not see. */
function directoryWhere(viewer: Viewer, filters: DirectoryFilters, now: Date): Prisma.ProfileWhereInput {
  return {
    AND: [
      visibleProfilesWhere(viewer, now),
      {
        user: {
          status: "ACTIVE",
          // Someone who hasn't said their name yet can't be found by it. The header asks them for it.
          // Whoever was dropped isn't here for anyone. Staff find them on the People and Cohorts pages.
          NOT: [{ name: "" }, hiddenByDrop(now)],
          ...(filters.role ? hasRole(filters.role) : {}),
          ...(filters.q ? { name: { contains: filters.q, mode: "insensitive" } } : {}),
          ...(filters.cohort
            ? { cohortMemberships: { some: { cohort: { slug: filters.cohort } } } }
            : {}),
        },
      },
    ],
  };
}

/**
 * One page of the directory for a viewer: profiles the viewer may see (the same
 * rule as canViewProfile), owners that are ACTIVE and have a name, optionally filtered by name,
 * role and cohort. Ordered by name. `everyone` is how many there are for this viewer before the filters.
 */
export async function listDirectory(db: Db, viewer: Viewer, filters: DirectoryFilters, now = new Date()) {
  const page = Math.max(1, filters.page ?? 1);
  const where = directoryWhere(viewer, filters, now);
  const filtered = Boolean(filters.q || filters.role || filters.cohort);
  const [total, unfiltered, rows] = await Promise.all([
    db.profile.count({ where }),
    filtered ? db.profile.count({ where: directoryWhere(viewer, {}, now) }) : null,
    db.profile.findMany({
      where,
      orderBy: [{ user: { name: "asc" } }, { id: "asc" }],
      skip: (page - 1) * DIRECTORY_PAGE_SIZE,
      take: DIRECTORY_PAGE_SIZE,
      select: {
        publicId: true,
        headline: true,
        location: true,
        pronouns: true,
        avatarKey: true,
        skills: true,
        visibility: true,
        user: { select: { name: true, role: true, extraRoles: true } },
      },
    }),
  ]);
  // The names come from a second query, so an account that was removed in between has none.
  type Person = (typeof rows)[number]["user"] | null;
  return { total, everyone: unfiltered ?? total, page, pageSize: DIRECTORY_PAGE_SIZE, rows: rows.flatMap(({ user, ...row }) => ((user as Person) ? [{ ...row, user: { name: user.name, roles: rolesOf(user) } }] : [])) };
}
