// Profile database access. Every function takes the per-request Prisma client
// (withDb / withAuth); nothing here caches a client. Read rules: visibility is
// applied with canViewProfile() or visibleProfilesWhere() (visibility.ts).

import { Prisma } from "../../generated/prisma/client";
import type { Db } from "../auth/store";
import { hasRole, rolesOf, type Role } from "../roles";
import { isSlugWithoutName, pickAvailableSlug, slugFromName, slugWithoutName } from "./slug";
import type { ProfileInput } from "./validation";
import { profileData } from "./validation";
import { defaultVisibilityFor, visibleProfilesWhere, type ProfileVisibility, type Viewer } from "./visibility";

export type ProfileRow = {
  id: string;
  userId: string;
  slug: string;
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
  slug: true,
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

async function isSlugTaken(db: Db, slug: string): Promise<boolean> {
  const found = await db.profile.findUnique({ where: { slug }, select: { id: true } });
  return found !== null;
}

// Attempts at allocating a slug and inserting the row. A second attempt is only
// needed when another user took the slug between the lookup and the insert.
const ENSURE_PROFILE_ATTEMPTS = 3;

/**
 * The profile for a user, created if it does not exist. Slug comes from the
 * name, with a numeric suffix on collision, and is random until they have one. Visibility follows defaultVisibilityFor.
 * Two racing calls for the same user: the loser's unique-violation reads the
 * winner's row. Two users racing for the same free slug: the loser's insert
 * fails, and allocation is retried (bounded) against the now-taken slug.
 */
export async function ensureProfile(
  db: Db,
  user: { id: string; name: string; roles: readonly Role[] },
): Promise<ProfileRow> {
  const existing = await db.profile.findUnique({ where: { userId: user.id }, select: PROFILE_SELECT });
  if (existing) return existing;

  for (let attempt = 1; attempt <= ENSURE_PROFILE_ATTEMPTS; attempt += 1) {
    const slug = user.name.trim() ? await pickAvailableSlug(slugFromName(user.name), (candidate) => isSlugTaken(db, candidate)) : slugWithoutName();
    try {
      return await db.profile.create({
        data: { userId: user.id, slug, visibility: defaultVisibilityFor(user.roles) },
        select: PROFILE_SELECT,
      });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      const winner = await db.profile.findUnique({ where: { userId: user.id }, select: PROFILE_SELECT });
      if (winner) return winner;
      // The slug went to another user. Loop to allocate again.
    }
  }
  throw new Error("could not create a profile");
}

/**
 * True for Prisma's unique-constraint error (P2002). Matched on the code rather
 * than the class: the app and the Node tests load separate generated clients,
 * so an instanceof check would miss errors from the other one.
 */
export function isUniqueViolation(error: unknown): boolean {
  return error instanceof Error && (error as { code?: unknown }).code === "P2002";
}

const SLUG_TAKEN_MESSAGE = "That address is already taken. Try adding a word or a number.";
const STALE_MESSAGE = "This profile changed after the page loaded, for example in another tab. Copy your edits, reload the page, and apply them again.";

export type SaveResult =
  | { ok: true; profile: ProfileRow }
  | { ok: false; reason: "slug"; field: "slug"; message: string }
  | { ok: false; reason: "stale"; message: string };

/**
 * Saves the owner's profile. The input must already be parsed (profileSaveSchema
 * in the route). A slug used by another profile is refused with a message for the
 * form, not a server error. With expectedUpdatedAt, the save is a compare-and-swap
 * on the profile's version: a profile changed since the editor loaded (another tab,
 * or a picture change) is refused with reason "stale" and nothing is written.
 */
export async function saveProfile(
  db: Db,
  input: { userId: string; values: ProfileInput; expectedUpdatedAt?: Date },
): Promise<SaveResult> {
  const data = profileData(input.values);
  // Their first name also gives them an address with it, unless they typed one. Later names don't, because people may have the link.
  const hadNoName = async () => (await db.user.findUnique({ where: { id: input.userId }, select: { name: true } }))?.name.trim() === "";
  if (isSlugWithoutName(data.slug) && (await hadNoName())) data.slug = await pickAvailableSlug(slugFromName(input.values.name), (candidate) => isSlugTaken(db, candidate));
  const clash = await db.profile.findFirst({
    where: { slug: data.slug, NOT: { userId: input.userId } },
    select: { id: true },
  });
  if (clash) return { ok: false, reason: "slug", field: "slug", message: SLUG_TAKEN_MESSAGE };

  try {
    // The name is on the user and the rest on the profile, so both are saved or neither.
    const profile = await db.$transaction(async (tx) => {
      const { count } = await tx.profile.updateMany({ where: { userId: input.userId, ...(input.expectedUpdatedAt ? { updatedAt: input.expectedUpdatedAt } : {}) }, data });
      if (count !== 1) return null;
      await tx.user.update({ where: { id: input.userId }, data: { name: input.values.name } });
      return tx.profile.findUniqueOrThrow({ where: { userId: input.userId }, select: PROFILE_SELECT });
    });
    return profile ? { ok: true, profile } : { ok: false, reason: "stale", message: STALE_MESSAGE };
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, reason: "slug", field: "slug", message: SLUG_TAKEN_MESSAGE };
    throw error;
  }
}

/** Profile for a slug with its owner and memberships, or null. Visibility is the caller's job. */
export async function findProfileBySlug(db: Db, slug: string) {
  return db.profile.findUnique({
    where: { slug },
    select: {
      ...PROFILE_SELECT,
      user: {
        select: {
          id: true,
          name: true,
          role: true,
          extraRoles: true,
          status: true,
          badges: { select: { kind: true, level: true, shown: true } },
          cohortMemberships: {
            orderBy: { createdAt: "asc" },
            select: { role: true, track: true, cohort: { select: { name: true, slug: true } } },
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

/**
 * One page of the directory for a viewer: profiles the viewer may see (the same
 * rule as canViewProfile), owners that are ACTIVE and have a name, optionally filtered by name,
 * role and cohort. Ordered by name.
 */
export async function listDirectory(db: Db, viewer: Viewer, filters: DirectoryFilters) {
  const page = Math.max(1, filters.page ?? 1);
  const where: Prisma.ProfileWhereInput = {
    AND: [
      visibleProfilesWhere(viewer),
      {
        user: {
          status: "ACTIVE",
          // Someone who hasn't said their name yet can't be found by it. The header asks them for it.
          NOT: { name: "" },
          ...(filters.role ? hasRole(filters.role) : {}),
          ...(filters.q ? { name: { contains: filters.q, mode: "insensitive" } } : {}),
          ...(filters.cohort
            ? { cohortMemberships: { some: { cohort: { slug: filters.cohort } } } }
            : {}),
        },
      },
    ],
  };
  const [total, rows] = await Promise.all([
    db.profile.count({ where }),
    db.profile.findMany({
      where,
      orderBy: [{ user: { name: "asc" } }, { id: "asc" }],
      skip: (page - 1) * DIRECTORY_PAGE_SIZE,
      take: DIRECTORY_PAGE_SIZE,
      select: {
        slug: true,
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
  return { total, page, pageSize: DIRECTORY_PAGE_SIZE, rows: rows.map(({ user, ...row }) => ({ ...row, user: { name: user.name, roles: rolesOf(user) } })) };
}
