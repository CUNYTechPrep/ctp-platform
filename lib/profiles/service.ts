// Profile database access. Every function takes the per-request Prisma client
// (withDb / withAuth); nothing here caches a client. Read rules: visibility is
// applied with canViewProfile() or visibleProfilesWhere() (visibility.ts).

import { Prisma } from "../../generated/prisma/client";
import type { Db } from "../auth/store";
import type { Role } from "../roles";
import { pickAvailableSlug, slugFromName } from "./slug";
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

/** Local part of an email, used for a slug when the name is blank. */
function fallbackName(name: string, email: string): string {
  return name.trim() !== "" ? name : (email.split("@")[0] ?? "member");
}

async function isSlugTaken(db: Db, slug: string): Promise<boolean> {
  const found = await db.profile.findUnique({ where: { slug }, select: { id: true } });
  return found !== null;
}

// Attempts at allocating a slug and inserting the row. A second attempt is only
// needed when another user took the slug between the lookup and the insert.
const ENSURE_PROFILE_ATTEMPTS = 3;

/**
 * The profile for a user, created if it does not exist. Slug comes from the
 * name, with a numeric suffix on collision. Visibility follows defaultVisibilityFor.
 * Two racing calls for the same user: the loser's unique-violation reads the
 * winner's row. Two users racing for the same free slug: the loser's insert
 * fails, and allocation is retried (bounded) against the now-taken slug.
 */
export async function ensureProfile(
  db: Db,
  user: { id: string; name: string; email: string; role: Role },
): Promise<ProfileRow> {
  const existing = await db.profile.findUnique({ where: { userId: user.id }, select: PROFILE_SELECT });
  if (existing) return existing;

  const base = slugFromName(fallbackName(user.name, user.email));
  for (let attempt = 1; attempt <= ENSURE_PROFILE_ATTEMPTS; attempt += 1) {
    const slug = await pickAvailableSlug(base, (candidate) => isSlugTaken(db, candidate));
    try {
      return await db.profile.create({
        data: { userId: user.id, slug, visibility: defaultVisibilityFor(user.role) },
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
  const clash = await db.profile.findFirst({
    where: { slug: data.slug, NOT: { userId: input.userId } },
    select: { id: true },
  });
  if (clash) return { ok: false, reason: "slug", field: "slug", message: SLUG_TAKEN_MESSAGE };

  try {
    if (input.expectedUpdatedAt) {
      const swapped = await db.profile.updateMany({
        where: { userId: input.userId, updatedAt: input.expectedUpdatedAt },
        data,
      });
      if (swapped.count !== 1) return { ok: false, reason: "stale", message: STALE_MESSAGE };
      const profile = await db.profile.findUniqueOrThrow({ where: { userId: input.userId }, select: PROFILE_SELECT });
      return { ok: true, profile };
    }
    const profile = await db.profile.update({ where: { userId: input.userId }, data, select: PROFILE_SELECT });
    return { ok: true, profile };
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
          status: true,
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
 * rule as canViewProfile), owners that are ACTIVE, optionally filtered by name,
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
          ...(filters.role ? { role: filters.role } : {}),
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
        user: { select: { name: true, role: true } },
      },
    }),
  ]);
  return { total, page, pageSize: DIRECTORY_PAGE_SIZE, rows };
}
